import crypto from 'node:crypto';
import {
  RESP_SIGN_SECRET,
  checkRateLimit,
  dbGetJson,
  dbHgetJson,
  dbHsetJson,
  getClientIp,
  handlePreflight,
  parseBody,
  sendTelegram,
} from './_shared.js';

const AUTH_SECRET = `${RESP_SIGN_SECRET}:AUTH`;

const REWARD_MILESTONES = {
  1: {
    milestone: 1,
    planCode: 'PASS7D',
    planName: 'Thẻ FlowAI Pro 7 Ngày (Quà Mời Bạn)',
    days: 7,
    isLifetime: false,
    isComboAll: false,
  },
  2: {
    milestone: 2,
    planCode: 'LIFETIME',
    planName: 'FlowAI Master Trọn Đời (Quà Mời Bạn)',
    days: 36500,
    isLifetime: true,
    isComboAll: false,
  },
  3: {
    milestone: 3,
    planCode: 'ALL_IN_ONE',
    planName: 'Combo Web VIP Vĩnh Viễn (FlowAI + FlowFruit VIP — Quà Mời Bạn)',
    days: 36500,
    isLifetime: true,
    isComboAll: true,
    isAllInOne: true,
  },
};

function normalizeUsername(raw) {
  const cleaned = String(raw || '').trim().toLowerCase().replace(/\s+/g, '');
  if (!/^[a-z0-9_]{4,24}$/.test(cleaned)) return '';
  return cleaned;
}

function hashIp(ip) {
  return crypto
    .createHash('sha256')
    .update(`${String(ip || 'unknown')}|${RESP_SIGN_SECRET}`)
    .digest('hex')
    .slice(0, 20);
}

function hashPassword(password, saltHex) {
  return crypto.scryptSync(String(password), saltHex, 32).toString('hex');
}

function verifyPassword(password, saltHex, expectedHashHex) {
  const actual = Buffer.from(hashPassword(password, saltHex), 'hex');
  const expected = Buffer.from(String(expectedHashHex || ''), 'hex');
  if (!actual.length || actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

function signToken(username) {
  const payload = Buffer.from(
    JSON.stringify({ u: username, exp: Date.now() + 30 * 86400 * 1000 }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token) {
  const raw = String(token || '').trim();
  const dot = raw.indexOf('.');
  if (dot <= 0) return null;
  const payload = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  if (!payload || !sig) return null;
  const expected = crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(payload)
    .digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (!a.length || a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed || !parsed.u || Number(parsed.exp || 0) <= Date.now()) return null;
    return normalizeUsername(parsed.u) || null;
  } catch {
    return null;
  }
}

function extractAuthUser(req, body) {
  const authHeader = String(req.headers.authorization || '').trim();
  if (/^Bearer\s+/i.test(authHeader)) {
    return verifyToken(authHeader.replace(/^Bearer\s+/i, '').trim());
  }
  return verifyToken(body?.token || req.query?.token || '');
}

function generateAiKey() {
  const seg = () => crypto.randomBytes(2).toString('hex').toUpperCase();
  return `FAIVIP-${seg()}-${seg()}-${seg()}`;
}

async function resolveValidKeyRecord(rawKey) {
  const k = String(rawKey || '').trim().toUpperCase();
  if (!k) return null;

  const rec = await dbHgetJson('flowai:keys_map', k);
  if (rec) {
    const nowUtc = Date.now();
    return {
      key: rec.key || k,
      planCode: rec.planCode || 'SINGLE',
      planName: rec.planName || 'FlowAI VIP',
      isLifetime: Boolean(rec.isLifetime),
      isComboAll: Boolean(rec.isComboAll || rec.planCode === 'COMBO_ALL'),
      expiresAtUtc: rec.expiresAtUtc ? Number(rec.expiresAtUtc) : 0,
      expired: Boolean(rec.expiresAtUtc && nowUtc > Number(rec.expiresAtUtc)),
    };
  }

  if (k.startsWith('FLOWALL-PRO-')) {
    const revoked = (await dbGetJson('flowly:revoked_keys', [])) || [];
    if (Array.isArray(revoked) && revoked.includes(k)) return null;
    const proMap = await dbHgetJson('flowly:issued_keys_map', k);
    if (proMap) {
      const nowUtc = Date.now();
      const exp = proMap.expiresAtUtc ? Number(proMap.expiresAtUtc) : 0;
      return {
        key: k,
        planCode: 'FLOWALL_PRO',
        planName: 'Đặc quyền Combo FLOWALL-PRO',
        isLifetime: Boolean(proMap.isLifetime),
        isComboAll: true,
        expiresAtUtc: exp,
        expired: Boolean(exp && !proMap.isLifetime && nowUtc > exp),
      };
    }
  }

  return null;
}

async function hydrateUserProfile(user) {
  const refCode = String(user.refCode || user.username.toUpperCase()).toUpperCase();
  const refStat = (await dbHgetJson('flowai:ref_stats', refCode)) || {
    refCode,
    orders: 0,
    uniqueOrders: 0,
    revenue: 0,
    commission: 0,
  };
  const qualifiedOrders = Number(
    refStat.uniqueOrders !== undefined ? refStat.uniqueOrders : (refStat.orders || 0)
  );

  const rawKeys = Array.isArray(user.keys) ? user.keys : [];
  const hydratedKeys = [];
  const seen = new Set();
  for (const rk of rawKeys) {
    const k = String(rk || '').trim().toUpperCase();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    const info = await resolveValidKeyRecord(k);
    if (info) hydratedKeys.push(info);
  }

  return {
    username: user.username,
    refCode,
    keys: hydratedKeys,
    claimedMilestones: Array.isArray(user.claimedMilestones) ? user.claimedMilestones : [],
    qualifiedOrders,
    createdAtUtc: user.createdAtUtc || Date.now(),
  };
}

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;

  try {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const action = String(req.query?.action || body.action || 'me').trim().toLowerCase();
    const clientIp = getClientIp(req);

    if (action === 'register') {
      if (req.method !== 'POST') {
        return res.status(405).json({ success: false, error: 'Method Not Allowed' });
      }
      const rl = await checkRateLimit(`auth_reg:${clientIp}`, 8, 3600);
      if (!rl.allowed) {
        return res.status(429).json({
          success: false,
          error: `Đăng ký quá nhanh, vui lòng thử lại sau ${rl.retryAfterSec}s.`,
        });
      }

      const username = normalizeUsername(body.username);
      const password = String(body.password || '');
      if (!username) {
        return res.status(400).json({
          success: false,
          error: 'Username / SĐT phải gồm 4–24 ký tự chữ không dấu, số hoặc dấu _.',
        });
      }
      if (password.length < 6 || password.length > 64) {
        return res.status(400).json({
          success: false,
          error: 'Mật khẩu phải từ 6 đến 64 ký tự.',
        });
      }

      const existing = await dbHgetJson('flowai:users_map', username);
      if (existing) {
        return res.status(409).json({
          success: false,
          error: 'Tên tài khoản / SĐT này đã tồn tại. Hãy chuyển sang tab Đăng nhập!',
        });
      }

      const salt = crypto.randomBytes(16).toString('hex');
      const passHash = hashPassword(password, salt);
      const keys = [];
      const existingKeyRaw = String(body.existingKey || '').trim().toUpperCase();
      if (existingKeyRaw) {
        const keyInfo = await resolveValidKeyRecord(existingKeyRaw);
        if (keyInfo) keys.push(keyInfo.key);
      }

      const user = {
        username,
        salt,
        passHash,
        refCode: username.toUpperCase(),
        regIpHash: hashIp(clientIp),
        keys,
        claimedMilestones: [],
        createdAtUtc: Date.now(),
      };

      await dbHsetJson('flowai:users_map', username, user);
      return res.status(200).json({
        success: true,
        token: signToken(username),
        user: await hydrateUserProfile(user),
      });
    }

    if (action === 'login') {
      if (req.method !== 'POST') {
        return res.status(405).json({ success: false, error: 'Method Not Allowed' });
      }
      const rl = await checkRateLimit(`auth_log:${clientIp}`, 20, 900);
      if (!rl.allowed) {
        return res.status(429).json({
          success: false,
          error: `Thử đăng nhập quá nhiều lần, vui lòng đợi ${rl.retryAfterSec}s.`,
        });
      }

      const username = normalizeUsername(body.username);
      const password = String(body.password || '');
      if (!username || !password) {
        return res.status(401).json({ success: false, error: 'Sai tên tài khoản hoặc mật khẩu.' });
      }

      const user = await dbHgetJson('flowai:users_map', username);
      if (!user || !user.salt || !verifyPassword(password, user.salt, user.passHash)) {
        return res.status(401).json({ success: false, error: 'Sai tên tài khoản hoặc mật khẩu.' });
      }

      return res.status(200).json({
        success: true,
        token: signToken(username),
        user: await hydrateUserProfile(user),
      });
    }

    if (action === 'me') {
      const authUser = extractAuthUser(req, body);
      if (!authUser) {
        return res.status(401).json({ success: false, error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' });
      }
      const user = await dbHgetJson('flowai:users_map', authUser);
      if (!user) {
        return res.status(401).json({ success: false, error: 'Tài khoản không tồn tại.' });
      }
      return res.status(200).json({
        success: true,
        user: await hydrateUserProfile(user),
      });
    }

    if (action === 'bind_key') {
      if (req.method !== 'POST') {
        return res.status(405).json({ success: false, error: 'Method Not Allowed' });
      }
      const authUser = extractAuthUser(req, body);
      if (!authUser) {
        return res.status(401).json({ success: false, error: 'Vui lòng đăng nhập lại.' });
      }
      const user = await dbHgetJson('flowai:users_map', authUser);
      if (!user) {
        return res.status(401).json({ success: false, error: 'Tài khoản không tồn tại.' });
      }

      const rawInput = String(body.input || body.key || body.memo || '').trim().toUpperCase();
      if (!rawInput) {
        return res.status(400).json({ success: false, error: 'Vui lòng nhập mã Key hoặc mã CK (VD: FAI482101).' });
      }

      let resolvedKey = rawInput;
      const memoMatch = rawInput.replace(/[^A-Z0-9]/g, '').match(/^FAI(?:ORD)?(\d{6})$/);
      if (memoMatch) {
        const ord = await dbHgetJson('flowai:orders_map', `FAIORD${memoMatch[1]}`);
        if (!ord || ord.status !== 'COMPLETED' || !ord.key) {
          return res.status(404).json({
            success: false,
            error: 'Không tìm thấy đơn đã thanh toán ứng với mã CK này.',
          });
        }
        resolvedKey = String(ord.key).trim().toUpperCase();
      }

      const info = await resolveValidKeyRecord(resolvedKey);
      if (!info) {
        return res.status(404).json({
          success: false,
          error: 'Mã Key không tồn tại hoặc không hợp lệ.',
        });
      }

      const keys = Array.isArray(user.keys) ? [...user.keys] : [];
      if (!keys.includes(info.key)) {
        keys.push(info.key);
        user.keys = keys;
        await dbHsetJson('flowai:users_map', authUser, user);
      }

      return res.status(200).json({
        success: true,
        boundKey: info.key,
        user: await hydrateUserProfile(user),
      });
    }

    if (action === 'claim_reward') {
      if (req.method !== 'POST') {
        return res.status(405).json({ success: false, error: 'Method Not Allowed' });
      }
      const authUser = extractAuthUser(req, body);
      if (!authUser) {
        return res.status(401).json({ success: false, error: 'Vui lòng đăng nhập lại.' });
      }
      const user = await dbHgetJson('flowai:users_map', authUser);
      if (!user) {
        return res.status(401).json({ success: false, error: 'Tài khoản không tồn tại.' });
      }

      const milestone = Number(body.milestone);
      const reward = REWARD_MILESTONES[milestone];
      if (!reward) {
        return res.status(400).json({ success: false, error: 'Mốc thưởng không hợp lệ (chỉ 1, 2 hoặc 3).' });
      }

      const claimed = Array.isArray(user.claimedMilestones) ? [...user.claimedMilestones] : [];
      if (claimed.includes(milestone)) {
        return res.status(400).json({ success: false, error: 'Bạn đã nhận phần thưởng mốc này rồi.' });
      }

      const refCode = String(user.refCode || authUser.toUpperCase()).toUpperCase();
      const refStat = (await dbHgetJson('flowai:ref_stats', refCode)) || { orders: 0, uniqueOrders: 0 };
      const qualifiedOrders = Number(
        refStat.uniqueOrders !== undefined ? refStat.uniqueOrders : (refStat.orders || 0)
      );
      if (qualifiedOrders < milestone) {
        return res.status(400).json({
          success: false,
          error: `Chưa đủ điều kiện: cần ${milestone} bạn mua thành công (hiện tại: ${qualifiedOrders}).`,
        });
      }

      const nowUtc = Date.now();
      const key = generateAiKey();
      const expiresAtUtc = nowUtc + reward.days * 86400 * 1000;
      const keyRecord = {
        key,
        planCode: reward.planCode,
        planName: reward.planName,
        isLifetime: reward.isLifetime,
        isComboAll: reward.isComboAll,
        isAllInOne: Boolean(reward.isAllInOne),
        orderCode: `REWARD_M${milestone}_${refCode}`,
        txId: 'REFERRAL_REWARD',
        deviceModel: 'Account Reward',
        contact: user.username,
        createdAtUtc: nowUtc,
        expiresAtUtc,
      };
      await dbHsetJson('flowai:keys_map', key, keyRecord);
      if (reward.isAllInOne) {
        await dbHsetJson('flowfruit:keys_map', key, {
          key,
          planCode: 'ALL_IN_ONE',
          planName: reward.planName,
          isLifetime: true,
          isAllInOne: true,
          orderCode: `REWARD_M${milestone}_${refCode}`,
          txId: 'REFERRAL_REWARD',
          contact: user.username,
          createdAtUtc: nowUtc,
          expiresAtUtc,
        });
      }

      const keys = Array.isArray(user.keys) ? [...user.keys] : [];
      keys.push(key);
      claimed.push(milestone);
      user.keys = keys;
      user.claimedMilestones = claimed;
      await dbHsetJson('flowai:users_map', authUser, user);

      try {
        await sendTelegram(
          `🎁 <b>[ĐỔI THƯỞNG MỜI BẠN — 0Đ CHI PHÍ]</b>\n\n` +
          `👤 <b>Tài khoản:</b> <code>${user.username}</code>\n` +
          `🏆 <b>Mốc đạt được:</b> ${milestone} bạn mua thành công (${qualifiedOrders} đơn hợp lệ)\n` +
          `💎 <b>Phần thưởng:</b> ${reward.planName}\n` +
          `🔑 <b>Key đã cấp:</b> <code>${key}</code>`
        );
      } catch {}

      return res.status(200).json({
        success: true,
        key,
        planName: reward.planName,
        user: await hydrateUserProfile(user),
      });
    }

    return res.status(400).json({ success: false, error: 'Unsupported action' });
  } catch (err) {
    return res.status(500).json({ success: false, error: err?.message || 'Internal Server Error' });
  }
}
