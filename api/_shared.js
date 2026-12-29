import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const ADMIN_HASH = process.env.ADMIN_PIN_HASH || '246942076e3359c83467555088158cca0cff87e60f95b6cd85a6aacabf0b5ac0';
export const RESP_SIGN_SECRET = process.env.RESP_SIGN_SECRET || 'FLOWENGINE_RESP_HMAC_2026_V3_9F4C';
export const GATEWAY_SECRET = process.env.GATEWAY_SECRET || 'FLOWLY_GW_TICKET_2026_X9A7';
export const TRIAL_DURATION_MS = 0;
export const DEFAULT_TRIAL_HOURS = 0;

export async function getTrialEnabled() {
  // Trial 24h đã tắt toàn hệ thống: buộc người dùng chưa mua Key PRO phải vượt link lấy Key VIP 30h
  return false;
}
export const VIP_DURATION_MS = 30 * 3600 * 1000;   // 30 hours free VIP

export const BANK_CONFIG = {
  bankCode: 'TPB',
  bankName: 'TPBANK',
  accountNo: '10006503497',
  accountName: 'TRAN CHI CUONG',
};

export const PLANS = {
  '1D': { code: '1D', name: 'Combo 1 Ngày Full 4 App (24 Giờ)', days: 1, hours: 24, price: 8000, origPrice: 15000 },
  '2D': { code: '2D', name: 'Combo 2 Ngày Full 4 App (48 Giờ)', days: 2, hours: 48, price: 10000, origPrice: 20000 },
  '3D': { code: '3D', name: 'Gói 3 Ngày Full 4 App (72 Giờ)', days: 3, hours: 72, price: 12000, origPrice: 25000 },
  '7D': { code: '7D', name: 'Gói 1 Tuần Full 4 App (7 Ngày)', days: 7, hours: 168, price: 24000, origPrice: 49000 },
  '30D': { code: '30D', name: 'Gói 1 Tháng Full 4 App (30 Ngày)', days: 30, hours: 720, price: 100000, origPrice: 159000 },
  '90D': { code: '90D', name: 'Gói 3 Tháng Full 4 App (90 Ngày)', days: 90, hours: 2160, price: 235000, origPrice: 349000 },
  '365D': { code: '365D', name: 'Combo 1 Năm Full 4 App (365 Ngày)', days: 365, hours: 8760, price: 399000, origPrice: 599000 },
  '1Y': { code: '1Y', name: 'Combo 1 Năm Full 4 App (365 Ngày)', days: 365, hours: 8760, price: 399000, origPrice: 599000 },
  'LIFE': { code: 'LIFE', name: 'Lifetime Bảo Hành Trọn Đời Full 4 App + Early Access Update', days: 36500, hours: 876000, price: 500000, origPrice: 799000 },
};

export const SINGLE_PLANS = {
  '3D': { code: '3D', name: 'Gói Lẻ 3 Ngày (72 Giờ • 1 App)', days: 3, hours: 72, price: 12000, origPrice: 25000 },
  '7D': { code: '7D', name: 'Gói Lẻ 1 Tuần (7 Ngày • 1 App)', days: 7, hours: 168, price: 24000, origPrice: 49000 },
  '30D': { code: '30D', name: 'Gói Lẻ 1 Tháng (30 Ngày • 1 App)', days: 30, hours: 720, price: 100000, origPrice: 159000 },
  '90D': { code: '90D', name: 'Gói Lẻ 3 Tháng (90 Ngày • 1 App)', days: 90, hours: 2160, price: 235000, origPrice: 349000 },
  '365D': { code: '365D', name: 'Gói Lẻ 12 Tháng (365 Ngày • 1 App)', days: 365, hours: 8760, price: 399000, origPrice: 599000 },
  '1Y': { code: '1Y', name: 'Gói Lẻ 12 Tháng (365 Ngày • 1 App)', days: 365, hours: 8760, price: 399000, origPrice: 599000 },
  'LIFE': { code: 'LIFE', name: 'Lifetime Bảo Hành Trọn Đời + Early Access Update (1 App)', days: 36500, hours: 876000, price: 500000, origPrice: 799000 },
};

export const APPS = {
  all: {
    id: 'all',
    name: 'Combo Toàn Bộ 4 Ứng Dụng (FlowOptimize, FlowS, FlowMax, FlowZ)',
    prefix: 'FLOWALL',
    salt: 'FLOWLY_2026_ALL_APPS_SALT_66F0',
    package: 'all',
    scheme: 'flowly',
  },
  flowoptimize: {
    id: 'flowoptimize',
    name: 'FlowOptimize',
    prefix: 'FLOWOP',
    salt: 'FLOWLY_2026_FLOWOP_SALT_91A4',
    package: 'com.example.gameoptimizer',
    scheme: 'flowoptimize',
  },
  flows: {
    id: 'flows',
    name: 'FlowS',
    prefix: 'FLOWS',
    salt: 'FLOWLY_2026_FLOWS_SALT_73C8',
    package: 'com.flows.gaming',
    scheme: 'flows',
  },
  flowmax: {
    id: 'flowmax',
    name: 'FlowMax (Unified Hardware Suite)',
    prefix: 'FLOWMAX',
    salt: 'FLOWLY_2026_FLOWEXTRA_1412_SALT_84F1',
    package: 'com.flowextra.optimizer',
    scheme: 'flowmax',
  },
  flowextra: {
    id: 'flowextra',
    name: 'FlowMax',
    prefix: 'FLOWEXTRA',
    salt: 'FLOWLY_2026_FLOWEXTRA_1412_SALT_84F1',
    package: 'com.flowextra.optimizer',
    scheme: 'flowextra',
  },
  flowultra: {
    id: 'flowultra',
    name: 'FlowMax',
    prefix: 'FLOWULTRA',
    salt: 'FLOWLY_2026_FLOWULTRA_SALT_52E9',
    package: 'com.flowextra.optimizer',
    scheme: 'flowultra',
  },
  flowz: {
    id: 'flowz',
    name: 'FlowZ',
    prefix: 'FLOWZ',
    salt: 'FLOWLY_2026_FLOWZ_VIP_SALT_98B2',
    package: 'com.nebula.hnx',
    scheme: 'flowz',
  },
  flowcore: {
    id: 'flowcore',
    name: 'FlowCore Brain AI',
    prefix: 'FLOWCORE',
    salt: 'FLOWLY_2026_FLOWCORE_BRAIN_SALT_41D7',
    package: 'com.flowcore.brain',
    scheme: 'flowcore',
  },
  flowkey: {
    id: 'flowkey',
    name: 'FlowKey PC',
    prefix: 'FLOWKEY',
    salt: 'FLOWLY_2026_FLOWKEY_PC_SALT_39E5',
    package: 'com.flowly.flowkey.pc',
    scheme: 'flowkey',
  },
  flowdrop: {
    id: 'flowdrop',
    name: 'FlowDrop',
    prefix: 'FLOWDROP',
    salt: 'FLOWLY_2026_FLOWDROP_SALT_27C4',
    package: 'vn.flowengine.flowdrop',
    scheme: 'flowdrop',
  },
  flowafk: {
    id: 'flowafk',
    name: 'FlowAFK',
    prefix: 'FLOWAFK',
    salt: 'FLOWLY_2026_FLOWAFK_SALT_63E2',
    package: 'vn.flowengine.flowafk',
    scheme: 'flowafk',
  },
  flowflo: {
    id: 'flowflo',
    name: 'FlowFlo Pro',
    prefix: 'FLOWFLO',
    salt: 'FLOWLY_2026_FLOWFLO_SALT_89A1',
    package: 'vn.flowengine.flowflo',
    scheme: 'flowflo',
  },
  flownet: {
    id: 'flownet',
    name: 'FlowNet VPN',
    prefix: 'FLOWNET',
    salt: 'FLOWLY_2026_FLOWNET_SALT_54D8',
    package: 'vn.flowengine.flownet',
    scheme: 'flownet',
  },
};

export function normalizeAppId(raw) {
  const s = String(raw || 'all').trim().toLowerCase();
  if (s === 'all' || s === 'flowall' || s === 'combo' || s === 'all_apps' || s === 'combo_all' || s === 'combo5' || s === 'ecosystem') return 'all';
  if (s === 'flowop' || s === 'flowoptimize' || s === 'com.example.gameoptimizer') return 'flowoptimize';
  if (s === 'flows' || s === 'com.flows.gaming') return 'flows';
  if (s === 'flowmax' || s === 'flowextra' || s === 'flowultra' || s === 'com.flowextra.optimizer' || s === 'com.flows.flowultra') return 'flowmax';
  if (s === 'flowz' || s === 'com.flows.flowz' || s === 'com.nebula.hnx') return 'flowz';
  if (s === 'flowcore' || s === 'com.flowcore.brain' || s === 'com.flowengine.core') return 'flowcore';
  if (s === 'flowkey' || s === 'flowkeypc' || s === 'keymapper' || s === 'com.flowly.flowkey.pc') return 'flowkey';
  if (s === 'flowdrop' || s === 'vn.flowengine.flowdrop') return 'flowdrop';
  if (s === 'flowafk' || s === 'vn.flowengine.flowafk') return 'flowafk';
  if (s === 'flowflo' || s === 'flowflopro' || s === 'vn.flowengine.flowflo') return 'flowflo';
  if (s === 'flownet' || s === 'flownetvpn' || s === 'vn.flowengine.flownet') return 'flownet';
  return 'all';
}

export function sanitizeKeyInput(raw) {
  return String(raw || '').replace(/[\s\u200B-\u200D\uFEFF]+/g, '').toUpperCase();
}

export function normalizeHwid(raw) {
  return String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
}

export function sha256Hex(input) {
  return crypto.createHash('sha256').update(String(input)).digest('hex').toUpperCase();
}

export function hmacSha256Hex(secret, input) {
  return crypto.createHmac('sha256', String(secret)).update(String(input)).digest('hex').toUpperCase();
}

export function getClientIp(req) {
  const fwd = String(req?.headers?.['x-forwarded-for'] || req?.headers?.['x-real-ip'] || '').split(',')[0].trim();
  return fwd || String(req?.socket?.remoteAddress || 'unknown').slice(0, 64);
}

export function getClientCountry(req) {
  const c = String(req?.headers?.['x-vercel-ip-country'] || req?.headers?.['cf-ipcountry'] || '').trim().toUpperCase();
  return /^[A-Z]{2}$/.test(c) ? c : '';
}

export function getClientIpPrefix(ip) {
  const s = String(ip || '').trim();
  if (!s || s === 'unknown') return '';
  if (s.includes('.')) {
    const p = s.split('.');
    return p.length >= 2 ? `${p[0]}.${p[1]}` : s;
  }
  if (s.includes(':')) {
    return s.split(':').slice(0, 3).join(':');
  }
  return s.slice(0, 16);
}

export async function shortenViaLink4m(destUrl) {
  const token = String(process.env.LINK4M_API_TOKEN || '6ae77b1c1473a714b32b2a3a').trim();
  if (!token || !destUrl) return '';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7000);
  try {
    const apiUrl = `https://link4m.co/api-shorten/v2?api=${encodeURIComponent(token)}&url=${encodeURIComponent(destUrl)}`;
    const r = await fetch(apiUrl, { signal: controller.signal });
    const data = await r.json().catch(() => null);
    if (data && data.status === 'success' && data.shortenedUrl && /^https?:\/\//i.test(data.shortenedUrl)) {
      return String(data.shortenedUrl).trim();
    }
  } catch {
    // ignore
  } finally {
    clearTimeout(timer);
  }
  return '';
}

export function loadReleaseManifest() {
  try {
    const p = path.join(process.cwd(), 'release.json');
    if (fs.existsSync(p)) {
      return JSON.parse(fs.readFileSync(p, 'utf8'));
    }
  } catch {
    // ignore
  }
  return {};
}

export function signVerifyVipResponse({
  key = '',
  hwid = '',
  plan = '',
  expiresAtUtc = 0,
  isLifetime = false,
  serverNowUtc = 0,
  clientNonce = '',
}) {
  const msg = `VIP_V1|${String(key).toUpperCase()}|${String(hwid).toUpperCase()}|${String(plan).toUpperCase()}|${Number(expiresAtUtc || 0)}|${isLifetime ? 1 : 0}|${Number(serverNowUtc || 0)}|${String(clientNonce || '')}`;
  return hmacSha256Hex(RESP_SIGN_SECRET, msg).slice(0, 32);
}

export async function checkRateLimit(bucketKey, maxHits, windowSec) {
  const nowSec = Math.floor(Date.now() / 1000);
  const slotKey = `flowly:rl:${bucketKey}`;
  try {
    const rec = await dbGetJsonEx(slotKey, null);
    if (rec && rec.resetAt > nowSec) {
      if (Number(rec.count || 0) >= maxHits) {
        return { allowed: false, retryAfterSec: Math.max(1, rec.resetAt - nowSec) };
      }
      await dbSetJsonEx(slotKey, { count: Number(rec.count || 0) + 1, resetAt: rec.resetAt }, Math.max(1, rec.resetAt - nowSec));
      return { allowed: true };
    }
    await dbSetJsonEx(slotKey, { count: 1, resetAt: nowSec + windowSec }, windowSec);
    return { allowed: true };
  } catch {
    return { allowed: true };
  }
}

export function createGatewayTicket(appId, hwid, nowMs = Date.now()) {
  const cleanApp = normalizeAppId(appId);
  const cleanHwid = normalizeHwid(hwid);
  const issuedSec = Math.floor(nowMs / 1000);
  const nonce8 = crypto.randomBytes(4).toString('hex').toUpperCase();
  const payload = `GW|${cleanApp}|${cleanHwid}|${issuedSec}|${nonce8}`;
  const sig12 = hmacSha256Hex(GATEWAY_SECRET, payload).slice(0, 12);
  return `${issuedSec.toString(36).toUpperCase()}_${nonce8}_${sig12}`;
}

export function verifyGatewayTicket(ticketStr, appId, hwid, nowMs = Date.now(), minWaitSec = 7, maxAgeSec = 1800) {
  const raw = String(ticketStr || '').trim().toUpperCase();
  const parts = raw.split('_');
  if (parts.length !== 3) {
    return { valid: false, reason: 'Thiếu hoặc sai mã vé xác thực (hãy vượt link từ getkey.html)!' };
  }
  const [issued36, nonce8, sig12] = parts;
  if (!/^[A-Z0-9]{4,12}$/.test(issued36) || !/^[A-F0-9]{8}$/.test(nonce8) || !/^[A-F0-9]{12}$/.test(sig12)) {
    return { valid: false, reason: 'Mã vé xác thực không hợp lệ!' };
  }
  const issuedSec = parseInt(issued36, 36);
  const cleanApp = normalizeAppId(appId);
  const cleanHwid = normalizeHwid(hwid);
  const payload = `GW|${cleanApp}|${cleanHwid}|${issuedSec}|${nonce8}`;
  const expectedSig = hmacSha256Hex(GATEWAY_SECRET, payload).slice(0, 12);
  if (sig12.length !== expectedSig.length || !crypto.timingSafeEqual(Buffer.from(sig12, 'utf8'), Buffer.from(expectedSig, 'utf8'))) {
    return { valid: false, reason: 'Chữ ký vé vượt link không hợp lệ hoặc không khớp App / HWID!' };
  }
  const nowSec = Math.floor(nowMs / 1000);
  const elapsed = nowSec - issuedSec;
  if (elapsed < minWaitSec) {
    return {
      valid: false,
      waitRemainingSec: Math.max(1, minWaitSec - elapsed),
      reason: `Vui lòng hoàn thành xác minh TikTok đủ ${minWaitSec} giây trước khi nhận Key!`
    };
  }
  if (elapsed > maxAgeSec) {
    return { valid: false, reason: 'Phiên lấy Key đã hết hạn (>30 phút), vui lòng quay lại lấy link mới!' };
  }
  return { valid: true, nonce: nonce8, issuedSec };
}

export function signCheckinResponse({
  appId,
  hwid,
  serverNowUtc,
  clientNonce = '',
  trialEnabled = false,
  trialStartUtc = 0,
  trialEndUtc = 0,
  activeKeyRevoked = false,
  syncedKey = '',
  syncedExpiry = 0,
  blocked = false,
}) {
  const msg = `RESP_V1|${appId}|${hwid}|${serverNowUtc}|${clientNonce}|${trialEnabled ? 1 : 0}|${trialStartUtc}|${trialEndUtc}|${activeKeyRevoked ? 1 : 0}|${syncedKey}|${syncedExpiry}|${blocked ? 1 : 0}`;
  return hmacSha256Hex(RESP_SIGN_SECRET, msg).slice(0, 32);
}

export function signActivateResponse({
  appId,
  hwid,
  serverNowUtc,
  clientNonce = '',
  tier = '',
  key = '',
  plan = '',
  expiryUtcMs = 0,
  isAllApps = false,
}) {
  const msg = `ACT_V1|${appId}|${hwid}|${serverNowUtc}|${clientNonce}|${tier}|${key}|${plan}|${expiryUtcMs}|${isAllApps ? 1 : 0}`;
  return hmacSha256Hex(RESP_SIGN_SECRET, msg).slice(0, 32);
}

export function signProKey(appId, hwid, planCode, nonce4) {
  const app = APPS[appId];
  const cleanHwid = normalizeHwid(hwid);
  const sig8 = sha256Hex(`${app.prefix}:PRO:${cleanHwid}:${planCode}:${nonce4}:${app.salt}`).slice(0, 8);
  return `${app.prefix}-PRO-${cleanHwid}-${planCode}-${nonce4}-${sig8}`;
}

export function signVipKey(appId, hwid, expirySec) {
  const app = APPS[appId];
  const cleanHwid = normalizeHwid(hwid);
  const expiryHex = Number(expirySec).toString(16).toUpperCase();
  const sig8 = sha256Hex(`${app.prefix}:VIP:${cleanHwid}:${expirySec}:${app.salt}`).slice(0, 8);
  return `${app.prefix}-VIP-${cleanHwid}-${expiryHex}-${sig8}`;
}

export function verifySignedKeyFormat(keyStr, expectedAppId, expectedHwid, options = {}) {
  const key = sanitizeKeyInput(keyStr);
  const app = APPS[expectedAppId];
  if (!app || !key) return { valid: false, reason: 'Thiếu thông tin ứng dụng hoặc mã key' };

  const cleanHwid = normalizeHwid(expectedHwid);
  const ignoreHwidMismatch = Boolean(options && options.ignoreHwidMismatch);

  // 1) Universal ALL-APPS Combo Key (FLOWALL-PRO-<HWID>-<PLAN>-<NONCE4>-<SIG8>)
  const allApp = APPS.all;
  if (allApp && key.startsWith(`${allApp.prefix}-PRO-`)) {
    const parts = key.slice(`${allApp.prefix}-PRO-`.length).split('-');
    if (parts.length === 4) {
      const [keyHwid, planCode, nonce4, sig8] = parts;
      const expectedSig = sha256Hex(`${allApp.prefix}:PRO:${keyHwid}:${planCode}:${nonce4}:${allApp.salt}`).slice(0, 8);
      if (sig8 !== expectedSig) {
        return { valid: false, reason: 'Chữ ký Key Combo không hợp lệ hoặc đã bị chỉnh sửa' };
      }

      const hwidMatched = !cleanHwid || !keyHwid || cleanHwid === keyHwid;
      if (!hwidMatched && !ignoreHwidMismatch) {
        return {
          valid: false,
          reason: `Key này chỉ được kích hoạt trên 1 thiết bị (${keyHwid}), không khớp với máy hiện tại (${cleanHwid})!`
        };
      }

      // Tất cả các gói (7D, 30D, LIFE, hoặc random ND) của mã Combo FLOWALL đều mở khóa trọn bộ 4 app (bao gồm FlowZ VIP)
      let plan = PLANS[planCode];
      if (!plan) {
        const dm = /^(\d{1,3})D$/.exec(planCode);
        if (dm) {
          const days = Math.max(1, Math.min(365, Number(dm[1])));
          plan = { code: planCode, days, hours: days * 24 };
        } else {
          plan = { hours: 168 };
        }
      }
      const isLifetime = planCode === 'LIFE';
      const expiryUtcMs = isLifetime ? 4102444800000 : Date.now() + plan.hours * 3600 * 1000;

      return {
        valid: true,
        hwidMatched,
        tier: 'PRO_SHOP',
        expiryUtcMs,
        plan: planCode,
        key,
        isLifetime,
        isAllApps: true, // Trọn bộ 4 app!
        keyOriginHwid: keyHwid
      };
    }
  }

  // 2) Check Single-App VIP format: <PREFIX>-VIP-<HWID>-<EXPIRY_HEX>-<SIG8>
  const allowedVipApps = expectedAppId === 'flowmax' ? [app, APPS.flowextra, APPS.flowultra].filter(Boolean) : [app];
  for (const targetVipApp of allowedVipApps) {
    const vipPrefix = `${targetVipApp.prefix}-VIP-`;
    if (key.startsWith(vipPrefix)) {
      const rest = key.slice(vipPrefix.length);
      const parts = rest.split('-');
      if (parts.length !== 3) return { valid: false, reason: 'Sai định dạng Key VIP' };
      const [keyHwid, expiryHex, sig8] = parts;
      if (keyHwid !== cleanHwid) {
        return { valid: false, reason: `Key VIP này khóa cứng cho thiết bị ${keyHwid}, không thể dùng trên máy ${cleanHwid}` };
      }
      const expirySec = parseInt(expiryHex, 16);
      if (!Number.isFinite(expirySec) || expirySec <= 0) return { valid: false, reason: 'Thời hạn Key VIP không hợp lệ' };
      const expectedSig = sha256Hex(`${targetVipApp.prefix}:VIP:${keyHwid}:${expirySec}:${targetVipApp.salt}`).slice(0, 8);
      if (sig8 !== expectedSig) return { valid: false, reason: 'Chữ ký Key VIP không hợp lệ' };
      const expiryUtcMs = expirySec * 1000;
      if (Date.now() > expiryUtcMs) return { valid: false, reason: 'Key VIP đã hết hạn 30 giờ, vui lòng vượt link lấy key mới' };
      return { valid: true, hwidMatched: true, tier: 'VIP_FREE', expiryUtcMs, plan: 'VIP30H', key, isAllApps: false, isLifetime: false };
    }
  }

  // 3) Check Single-App PRO format: <PREFIX>-PRO-<HWID>-<PLAN>-<NONCE4>-<SIG8> (KHÔNG dùng chung app khác)
  const allowedApps = expectedAppId === 'flowmax' ? [app, APPS.flowextra, APPS.flowultra].filter(Boolean) : [app];
  for (const targetApp of allowedApps) {
    const proPrefix = `${targetApp.prefix}-PRO-`;
    if (key.startsWith(proPrefix)) {
      const rest = key.slice(proPrefix.length);
      const parts = rest.split('-');
      if (parts.length !== 4) return { valid: false, reason: 'Sai định dạng Key PRO' };
      const [keyHwid, planCode, nonce4, sig8] = parts;
      const plan = SINGLE_PLANS[planCode] || PLANS[planCode];
      if (!plan) return { valid: false, reason: 'Gói Key PRO không hợp lệ' };
      const expectedSig = sha256Hex(`${targetApp.prefix}:PRO:${keyHwid}:${planCode}:${nonce4}:${targetApp.salt}`).slice(0, 8);
      if (sig8 !== expectedSig) return { valid: false, reason: 'Chữ ký Key PRO không hợp lệ' };
      const hwidMatched = !cleanHwid || !keyHwid || cleanHwid === keyHwid;
      if (!hwidMatched && !ignoreHwidMismatch) {
        return { valid: false, reason: `Key PRO này gắn với thiết bị ${keyHwid}, không khớp máy ${cleanHwid}` };
      }
      const isLifetime = planCode === 'LIFE';
      const expiryUtcMs = isLifetime ? 4102444800000 : Date.now() + plan.hours * 3600 * 1000;
      return { valid: true, hwidMatched, tier: 'PRO_SHOP', expiryUtcMs, plan: planCode, key, isLifetime, isAllApps: false, keyOriginHwid: keyHwid };
    }
  }

  for (const [otherId, otherApp] of Object.entries(APPS)) {
    if (otherId !== expectedAppId && !(expectedAppId === 'flowmax' && (otherId === 'flowextra' || otherId === 'flowultra'))) {
      if (key.startsWith(`${otherApp.prefix}-VIP-`)) {
        return {
          valid: false,
          reason: `Key VIP này thuộc ứng dụng ${otherApp.name}, không thể dùng cho ${app.name}. Vui lòng vượt link lấy Key VIP riêng cho ${app.name}!`,
        };
      }
      if (key.startsWith(`${otherApp.prefix}-PRO-`)) {
        return {
          valid: false,
          reason: `Key này thuộc ứng dụng ${otherApp.name}, không thể dùng cho ${app.name}`,
        };
      }
    }
  }

  return { valid: false, reason: 'Mã Key không đúng định dạng' };
}

export function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Admin-Pin');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

export function handlePreflight(req, res) {
  setCors(res);
  if (req.method === 'OPTIONS') {
    res.status(200).end();
    return true;
  }
  return false;
}

export async function parseBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body); } catch { return {}; }
  }
  return {};
}

function getKvCredentials() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
  return url && token ? { url: url.replace(/\/+$/, ''), token } : null;
}

function getMemoryStore() {
  if (!globalThis.__FLOWLY_MEM_DB__) {
    globalThis.__FLOWLY_MEM_DB__ = {
      trials: {},
      orders: [],
      issuedKeys: [],
      revokedKeys: [],
      claimedTxIds: {},
      eventKeys: null,
      globalResets: null,
      kv: {},
    };
  }
  return globalThis.__FLOWLY_MEM_DB__;
}

export function getBackendStatus() {
  const kv = getKvCredentials();
  return {
    dbMode: kv ? 'UPSTASH_KV' : 'MEMORY_FALLBACK',
    kvConfigured: Boolean(kv),
    sepayConfigured: Boolean(process.env.SEPAY_API_KEY),
    sepayWebhookConfigured: Boolean(process.env.SEPAY_WEBHOOK_SECRET),
  };
}

async function kvCommand(cmdArray) {
  const kv = getKvCredentials();
  if (!kv) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const r = await fetch(kv.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${kv.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(cmdArray),
      signal: controller.signal,
    });
    if (!r.ok) throw new Error(`KV HTTP ${r.status}`);
    const data = await r.json();
    return data?.result ?? null;
  } finally {
    clearTimeout(timer);
  }
}

export async function dbHsetJson(hashKey, field, val) {
  const kv = getKvCredentials();
  if (kv) {
    try {
      await kvCommand(['HSET', hashKey, String(field), JSON.stringify(val)]);
      return true;
    } catch {
      return false;
    }
  }
  const mem = getMemoryStore();
  if (!mem[hashKey]) mem[hashKey] = {};
  mem[hashKey][field] = val;
  return true;
}

export async function dbHgetJson(hashKey, field, defaultVal = null) {
  const kv = getKvCredentials();
  if (kv) {
    try {
      const raw = await kvCommand(['HGET', hashKey, String(field)]);
      if (raw == null) return defaultVal;
      return typeof raw === 'string' ? JSON.parse(raw) : raw;
    } catch {
      return defaultVal;
    }
  }
  const mem = getMemoryStore();
  return mem[hashKey]?.[field] ?? defaultVal;
}

export async function dbHgetAllJson(hashKey) {
  const kv = getKvCredentials();
  if (kv) {
    try {
      const raw = await kvCommand(['HGETALL', hashKey]);
      if (!raw) return {};
      const result = {};
      if (Array.isArray(raw)) {
        for (let i = 0; i < raw.length; i += 2) {
          const k = raw[i];
          const v = raw[i + 1];
          try {
            result[k] = typeof v === 'string' ? JSON.parse(v) : v;
          } catch {
            result[k] = v;
          }
        }
      } else if (typeof raw === 'object') {
        for (const [k, v] of Object.entries(raw)) {
          try {
            result[k] = typeof v === 'string' ? JSON.parse(v) : v;
          } catch {
            result[k] = v;
          }
        }
      }
      return result;
    } catch {
      return {};
    }
  }
  const mem = getMemoryStore();
  return mem[hashKey] || {};
}

export async function dbSetNx(key, val, exSec = 86400) {
  const kv = getKvCredentials();
  if (kv) {
    try {
      const res = await kvCommand(['SET', key, typeof val === 'string' ? val : JSON.stringify(val), 'EX', String(exSec), 'NX']);
      return res === 'OK' || res === 1 || res === true;
    } catch {
      return false;
    }
  }
  const mem = getMemoryStore();
  if (!mem.nxLocks) mem.nxLocks = {};
  if (mem.nxLocks[key] && mem.nxLocks[key].exp > Date.now()) return false;
  mem.nxLocks[key] = { val, exp: Date.now() + exSec * 1000 };
  return true;
}

export async function dbSetJsonEx(key, val, exSec = 60) {
  const kv = getKvCredentials();
  if (kv) {
    try {
      await kvCommand(['SET', key, JSON.stringify(val), 'EX', String(exSec)]);
      return true;
    } catch {
      return false;
    }
  }
  const mem = getMemoryStore();
  if (!mem.ttlCache) mem.ttlCache = {};
  mem.ttlCache[key] = { val, exp: Date.now() + exSec * 1000 };
  return false;
}

export async function dbGetJsonEx(key, defaultVal = null) {
  const kv = getKvCredentials();
  if (kv) {
    return await dbGetJson(key, defaultVal);
  }
  const mem = getMemoryStore();
  if (!mem.ttlCache || !mem.ttlCache[key]) return defaultVal;
  if (mem.ttlCache[key].exp <= Date.now()) {
    delete mem.ttlCache[key];
    return defaultVal;
  }
  return mem.ttlCache[key].val;
}

export async function dbGetJson(key, defaultVal = null) {
  const kv = getKvCredentials();
  if (kv) {
    try {
      const raw = await kvCommand(['GET', key]);
      if (raw == null) return defaultVal;
      return typeof raw === 'string' ? JSON.parse(raw) : raw;
    } catch {
      return defaultVal;
    }
  }
  const mem = getMemoryStore();
  if (key.startsWith('flowly:trial:') || key.startsWith('flowly:wdv:')) return mem.trials[key] ?? defaultVal;
  if (key === 'flowly:orders') return mem.orders;
  if (key === 'flowly:issued_keys') return mem.issuedKeys;
  if (key === 'flowly:revoked_keys') return mem.revokedKeys;
  if (key === 'flowly:claimed_tx') return mem.claimedTxIds;
  if (key === 'flowly:event_keys') return mem.eventKeys ?? defaultVal;
  if (key === 'flowly:global_resets') return mem.globalResets ?? defaultVal;
  if (!mem.kv) mem.kv = {};
  return key in mem.kv ? mem.kv[key] : defaultVal;
}

export async function dbSetJson(key, val) {
  const kv = getKvCredentials();
  if (kv) {
    await kvCommand(['SET', key, JSON.stringify(val)]);
    return true;
  }
  const mem = getMemoryStore();
  if (key.startsWith('flowly:trial:') || key.startsWith('flowly:wdv:')) mem.trials[key] = val;
  else if (key === 'flowly:orders') mem.orders = val;
  else if (key === 'flowly:issued_keys') mem.issuedKeys = val;
  else if (key === 'flowly:revoked_keys') mem.revokedKeys = val;
  else if (key === 'flowly:claimed_tx') mem.claimedTxIds = val;
  else if (key === 'flowly:event_keys') mem.eventKeys = val;
  else if (key === 'flowly:global_resets') mem.globalResets = val;
  else {
    if (!mem.kv) mem.kv = {};
    mem.kv[key] = val;
  }
  return false;
}

export function loadStaticConfig() {
  try {
    const p = path.join(process.cwd(), 'config.json');
    if (fs.existsSync(p)) {
      return JSON.parse(fs.readFileSync(p, 'utf8'));
    }
  } catch {
    // ignore
  }
  return {};
}

export async function getEventKeysMap() {
  const staticCfg = loadStaticConfig();
  const staticEvents = staticCfg.event_keys || {};
  const kvEvents = await dbGetJson('flowly:event_keys', null);
  const merged = {};
  for (const appId of Object.keys(APPS)) {
    const src = (kvEvents && kvEvents[appId]) ? kvEvents[appId] : (staticEvents[appId] || { active: false });
    merged[appId] = { ...src };
  }
  return merged;
}

export async function getGlobalResetsMap() {
  const staticCfg = loadStaticConfig();
  const staticResets = staticCfg.global_resets || {};
  const kvResets = await dbGetJson('flowly:global_resets', null);
  const nowUtc = Date.now();
  const merged = {};
  for (const appId of Object.keys(APPS)) {
    const src = (kvResets && kvResets[appId]) ? kvResets[appId] : (staticResets[appId] || { active: false });
    const winExp = Number(src.window_expires_at_utc || 0);
    const active = Boolean(src.active && src.resetId && (!winExp || nowUtc < winExp));
    merged[appId] = {
      active,
      resetId: String(src.resetId || ''),
      duration_hours: Math.max(1, Number(src.duration_hours || 72)),
      title: String(src.title || ''),
      notice: String(src.notice || ''),
      triggered_at_utc: Number(src.triggered_at_utc || 0),
      window_expires_at_utc: winExp,
    };
  }
  return merged;
}

export async function getRevokedKeysList() {
  const staticCfg = loadStaticConfig();
  const staticRevoked = Array.isArray(staticCfg.revoked_keys) ? staticCfg.revoked_keys : [];
  const kvRevoked = await dbGetJson('flowly:revoked_keys', []);
  return Array.from(new Set([...staticRevoked, ...(Array.isArray(kvRevoked) ? kvRevoked : [])].map((k) => String(k).trim().toUpperCase()).filter(Boolean)));
}

export async function sendTelegram(text) {
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID || '';
  if (!botToken || !chatId) {
    return { ok: false, error: 'TELEGRAM_ENV_NOT_CONFIGURED' };
  }
  try {
    const r = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML' }),
    });
    return await r.json();
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

export function isAdminAuthorized(req, body = {}) {
  const rawPin = String(req.headers['x-admin-pin'] || body.pin || req.query?.pin || '').trim();
  if (!rawPin || rawPin.length === 64) return false;
  const candidateHash = sha256Hex(rawPin).toLowerCase();
  const targetHash = ADMIN_HASH.toLowerCase();
  if (candidateHash.length !== targetHash.length) return false;
  return crypto.timingSafeEqual(Buffer.from(candidateHash, 'utf8'), Buffer.from(targetHash, 'utf8'));
}

export function makePaymentMemo(num6) {
  return `FLOW${String(num6)}`;
}

export function buildVietQrUrl(price, memo) {
  return `https://img.vietqr.io/image/${BANK_CONFIG.bankCode}-${BANK_CONFIG.accountNo}-compact2.png?amount=${Number(price)}&addInfo=${encodeURIComponent(memo)}&accountName=${encodeURIComponent(BANK_CONFIG.accountName)}`;
}

export function normalizeTextForMatch(str) {
  return String(str || '').toUpperCase().replace(/[^A-Z0-9]/g, ' ');
}

export async function completeOrderWithProKey(order, txId = null, source = 'SEPAY_AUTO') {
  // SETNX atomic deduplication lock for transaction ID
  if (txId) {
    const lockKey = `flowly:claim_tx:${txId}`;
    const acquired = await dbSetNx(lockKey, order.orderCode || '1', 86400 * 7);
    if (!acquired) {
      // Transaction already claimed by another request, retrieve existing order
      const existingMapOrder = await dbHgetJson('flowly:orders_map', order.orderCode);
      if (existingMapOrder && existingMapOrder.status === 'COMPLETED' && existingMapOrder.key) {
        return existingMapOrder;
      }
    }
  }

  // Check atomic hash map first
  const existingMapOrder = await dbHgetJson('flowly:orders_map', order.orderCode);
  if (existingMapOrder && existingMapOrder.status === 'COMPLETED' && existingMapOrder.key) {
    return existingMapOrder;
  }

  const orders = (await dbGetJson('flowly:orders', [])) || [];
  const issuedKeys = (await dbGetJson('flowly:issued_keys', [])) || [];
  const targetIdx = orders.findIndex((o) => o.orderCode === order.orderCode);
  const existing = targetIdx >= 0 ? orders[targetIdx] : (existingMapOrder || order);

  if (existing.status === 'COMPLETED' && existing.key) {
    return existing;
  }

  const nonce4 = crypto.randomBytes(2).toString('hex').toUpperCase();
  const issueAppId = normalizeAppId(existing.appId || 'all') || 'all';
  const isComboAll = issueAppId === 'all';
  const proKey = signProKey(issueAppId, existing.hwid, existing.planCode, nonce4);
  const nowUtc = Date.now();
  const plan = isComboAll ? PLANS[existing.planCode] : (SINGLE_PLANS[existing.planCode] || PLANS[existing.planCode]);
  const expiryUtcMs = existing.planCode === 'LIFE' ? 4102444800000 : nowUtc + (plan ? plan.hours * 3600 * 1000 : 7 * 86400000);

  const completed = {
    ...existing,
    appId: issueAppId,
    allApps: isComboAll,
    status: 'COMPLETED',
    key: proKey,
    txId: txId || existing.txId || null,
    verifiedSource: source,
    completedAtUtc: nowUtc,
    expiryUtcMs,
  };

  // 1. Atomic write to orders map
  await dbHsetJson('flowly:orders_map', completed.orderCode, completed);

  // 2. Backward compatibility: update orders list
  if (targetIdx >= 0) orders[targetIdx] = completed;
  else orders.unshift(completed);
  await dbSetJson('flowly:orders', orders.slice(0, 500));

  const keyRecord = {
    key: proKey,
    appId: completed.appId,
    allApps: isComboAll,
    hwid: completed.hwid,
    planCode: completed.planCode,
    planName: completed.planName,
    phone: completed.phone || '',
    price: completed.price,
    orderCode: completed.orderCode,
    source,
    createdAtUtc: nowUtc,
    expiryUtcMs,
    revoked: false,
  };

  // 3. Atomic write to keys map
  await dbHsetJson('flowly:keys_map', proKey, keyRecord);

  // 4. Backward compatibility: update issued_keys list
  issuedKeys.unshift(keyRecord);
  await dbSetJson('flowly:issued_keys', issuedKeys.slice(0, 800));

  await sendTelegram(
    `✅ <b>[FLOW SHOP] ĐÃ XÁC NHẬN THANH TOÁN & CẤP KEY PRO!</b>

` +
    `📱 <b>App:</b> ${APPS[completed.appId]?.name || completed.appId}
` +
    `📦 <b>Mã đơn:</b> <code>${completed.orderCode}</code>
` +
    `💳 <b>Nội dung CK:</b> <code>${completed.memo}</code>
` +
    `💰 <b>Số tiền:</b> <b>${Number(completed.price).toLocaleString('vi-VN')}đ</b>
` +
    `💎 <b>Gói:</b> ${completed.planName || completed.planCode}
` +
    `🆔 <b>HWID:</b> <code>${completed.hwid}</code>
` +
    `🔑 <b>Key PRO:</b> <code>${proKey}</code>
` +
    `⚡ <b>Nguồn xác thực:</b> ${source}`
  );

  return completed;
}

export async function completeHwidChangeRequest(changeReq, txId = null, source = 'SEPAY_WEBHOOK_VERIFIED') {
  const nowUtc = Date.now();
  const changeReqs = (await dbGetJson('flowly:hwid_change_requests', [])) || [];
  const reqIdx = changeReqs.findIndex((r) => r && r.orderCode === changeReq.orderCode);
  const existingReq = reqIdx >= 0 ? changeReqs[reqIdx] : changeReq;

  if (existingReq.status === 'COMPLETED' && existingReq.newKey) {
    return existingReq;
  }

  const targetKeyUpper = sanitizeKeyInput(existingReq.key || '');
  const oldHwidNorm = normalizeHwid(existingReq.oldHwid || '');
  const newHwid = normalizeHwid(existingReq.newHwid || '');
  const issuedKeys = (await dbGetJson('flowly:issued_keys', [])) || [];

  let targetIdx = issuedKeys.findIndex((k) => {
    if (!k) return false;
    const kKey = String(k.key || '').toUpperCase();
    const kOld = String(k.oldKey || '').toUpperCase();
    const kOlds = Array.isArray(k.oldKeys) ? k.oldKeys.map((x) => String(x || '').toUpperCase()) : [];
    const kHwids = Array.isArray(k.hwids) ? k.hwids.map((x) => normalizeHwid(x)) : [];
    return (
      (targetKeyUpper && (kKey === targetKeyUpper || kOld === targetKeyUpper || kOlds.includes(targetKeyUpper))) ||
      (existingReq.orderCodeRef && k.orderCode === existingReq.orderCodeRef)
    );
  });

  if (targetIdx < 0) {
    return { ...existingReq, error: 'ISSUED_KEY_NOT_FOUND' };
  }

  const record = issuedKeys[targetIdx];
  const prevKey = String(record.key || targetKeyUpper).toUpperCase();
  const prevHwid = normalizeHwid(record.hwid || oldHwidNorm);
  const appId = normalizeAppId(record.appId || (prevKey.startsWith('FLOWALL-') ? 'all' : 'all')) || 'all';
  const planCode = String(record.planCode || record.plan || 'LIFE').toUpperCase();
  const nonce4 = crypto.randomBytes(2).toString('hex').toUpperCase();
  const newKey = signProKey(appId, newHwid, planCode, nonce4);

  record.oldKey = prevKey;
  record.key = newKey;
  record.oldHwid = prevHwid;
  record.hwid = newHwid;
  if (!Array.isArray(record.oldKeys)) record.oldKeys = [];
  if (prevKey && !record.oldKeys.includes(prevKey)) record.oldKeys.push(prevKey);
  if (targetKeyUpper && !record.oldKeys.includes(targetKeyUpper)) record.oldKeys.push(targetKeyUpper);
  if (!Array.isArray(record.hwids)) record.hwids = [prevHwid].filter(Boolean);
  if (prevHwid && !record.hwids.includes(prevHwid)) record.hwids.push(prevHwid);
  if (newHwid && !record.hwids.includes(newHwid)) record.hwids.push(newHwid);

  const nextChanges = Math.max(Number(record.hwidChanges || 0), Number(record.changeHwidCount || 0)) + 1;
  record.hwidChanges = nextChanges;
  record.changeHwidCount = nextChanges;
  record.lastChangedAtUtc = nowUtc;
  record.hwidHistory = [
    ...(Array.isArray(record.hwidHistory) ? record.hwidHistory : []),
    {
      oldHwid: prevHwid,
      newHwid,
      oldKey: prevKey,
      newKey,
      orderCode: existingReq.orderCode,
      txId: txId || existingReq.txId || null,
      fee: Number(existingReq.price || 5000),
      source,
      changedAtUtc: nowUtc,
      reason: 'PAID_HWID_MIGRATION',
    },
  ];
  issuedKeys[targetIdx] = record;
  await dbSetJson('flowly:issued_keys', issuedKeys.slice(0, 800));
  await dbHsetJson('flowly:keys_map', newKey, record);
  if (prevKey) await dbHsetJson('flowly:keys_map', prevKey, record);

  // Sync matching order in flowly:orders and flowly:orders_map
  const orders = (await dbGetJson('flowly:orders', [])) || [];
  const orderIdx = orders.findIndex((o) => {
    if (!o) return false;
    const oKey = String(o.key || '').toUpperCase();
    const oOld = String(o.oldKey || '').toUpperCase();
    const oOlds = Array.isArray(o.oldKeys) ? o.oldKeys.map((x) => String(x || '').toUpperCase()) : [];
    return (
      (record.orderCode && o.orderCode === record.orderCode) ||
      (prevKey && (oKey === prevKey || oOld === prevKey || oOlds.includes(prevKey))) ||
      (targetKeyUpper && (oKey === targetKeyUpper || oOld === targetKeyUpper || oOlds.includes(targetKeyUpper)))
    );
  });
  if (orderIdx >= 0) {
    const ord = orders[orderIdx];
    ord.oldKey = prevKey;
    ord.key = newKey;
    ord.oldHwid = prevHwid;
    ord.hwid = newHwid;
    if (!Array.isArray(ord.oldKeys)) ord.oldKeys = [];
    if (prevKey && !ord.oldKeys.includes(prevKey)) ord.oldKeys.push(prevKey);
    if (!Array.isArray(ord.hwids)) ord.hwids = [prevHwid].filter(Boolean);
    if (prevHwid && !ord.hwids.includes(prevHwid)) ord.hwids.push(prevHwid);
    if (newHwid && !ord.hwids.includes(newHwid)) ord.hwids.push(newHwid);
    ord.hwidChanges = nextChanges;
    ord.changeHwidCount = nextChanges;
    ord.lastChangedAtUtc = nowUtc;
    orders[orderIdx] = ord;
    await dbSetJson('flowly:orders', orders.slice(0, 500));
    if (ord.orderCode) await dbHsetJson('flowly:orders_map', ord.orderCode, ord);
  }

  const completedReq = {
    ...existingReq,
    status: 'COMPLETED',
    oldHwid: prevHwid,
    newHwid,
    oldKey: prevKey,
    newKey,
    txId: txId || existingReq.txId || null,
    verifiedSource: source,
    completedAtUtc: nowUtc,
  };
  if (reqIdx >= 0) changeReqs[reqIdx] = completedReq;
  else changeReqs.unshift(completedReq);
  await dbSetJson('flowly:hwid_change_requests', changeReqs.slice(0, 300));

  await sendTelegram(
    `✅ <b>[ĐỔI HWID CÓ PHÍ THÀNH CÔNG!]</b>\n\n` +
    `📦 <b>Mã đơn đổi:</b> <code>${completedReq.orderCode}</code>\n` +
    `💬 <b>Nội dung CK:</b> <code>${completedReq.memo}</code>\n` +
    `💰 <b>Phí đã nhận:</b> <b>${Number(completedReq.price || 5000).toLocaleString('vi-VN')}đ</b>\n` +
    `📟 <b>HWID cũ:</b> <code>${prevHwid}</code> ➔ 🆕 <b>Mới:</b> <code>${newHwid}</code>\n` +
    `🔑 <b>Key PRO mới:</b> <code>${newKey}</code>\n` +
    `⚡ <b>Nguồn xác thực:</b> ${source}`
  );

  return completedReq;
}


export async function getLifetimePricingTier() {
  const issuedKeys = (await dbGetJson('flowly:issued_keys', [])) || [];
  const lifeCount = Array.isArray(issuedKeys)
    ? issuedKeys.filter(k => (k.planCode === 'LIFE' || k.plan === 'LIFE' || (k.key && k.key.includes('-LIFE-')))).length
    : 0;

  return {
    lifeCount,
    tierNumber: 3,
    currentPrice: 500000,
    nextTierPrice: 500000,
    slotsLeft: 0,
    totalSlotsInTier: 15,
    soldInTier: 15,
    originalPrice: 799000,
    tierBadge: 'LIFETIME • 500K BẢO HÀNH TRỌN ĐỜI FULL 4 APP',
    tierHint: 'Bảng giá chính thức: 3 Ngày 12.000đ • 1 Tuần 24.000đ • 1 Tháng 100.000đ • 3 Tháng 235.000đ • Lifetime Full 4 App + Early Access Update 500.000đ!',
  };
}

export const getYearlyPricingTier = getLifetimePricingTier;

// =========================================================================
// 🎉 SỰ KIỆN TRI ÂN 2.000 FOLLOWER: 60 KEY PRO NGẪU NHIÊN (1 TUẦN – 2 THÁNG)
// =========================================================================
export const EVENT_2K_KEY = 'flowly:event_2k_pool';
export const EVENT_2K_ENDED = true;

export function isEvent2kActive(pool) {
  if (!pool || !pool.active) return false;
  if (EVENT_2K_ENDED && !pool.reopenedAfterEnd) return false;
  return true;
}
const EVENT_2K_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function formatEvent2kDuration(days) {
  const d = Math.max(1, Number(days || 7));
  if (d === 7) return '1 Tuần (7 Ngày)';
  if (d === 14) return '2 Tuần (14 Ngày)';
  if (d === 21) return '3 Tuần (21 Ngày)';
  if (d === 30) return '1 Tháng (30 Ngày)';
  if (d === 45) return '1.5 Tháng (45 Ngày)';
  if (d === 60) return '2 Tháng (60 Ngày)';
  return `${d} Ngày`;
}

function randomEvent2kSegment(len = 4) {
  let out = '';
  for (let i = 0; i < len; i++) {
    out += EVENT_2K_ALPHABET[crypto.randomInt(0, EVENT_2K_ALPHABET.length)];
  }
  return out;
}

export function generateEvent2kPool(total = 60, active = true) {
  const count = Math.max(1, Math.min(200, Number(total || 60)));
  const nowUtc = Date.now();
  const baseDurations = [];

  if (count === 60) {
    // 18 slots: 7..13d, 16 slots: 14..21d, 12 slots: 22..35d, 9 slots: 36..50d, 5 slots: 51..60d (2 guaranteed 60d jackpot)
    for (let i = 0; i < 18; i++) baseDurations.push(crypto.randomInt(7, 14));
    for (let i = 0; i < 16; i++) baseDurations.push(crypto.randomInt(14, 22));
    for (let i = 0; i < 12; i++) baseDurations.push(crypto.randomInt(22, 36));
    for (let i = 0; i < 9; i++) baseDurations.push(crypto.randomInt(36, 51));
    baseDurations.push(60, 60);
    for (let i = 0; i < 3; i++) baseDurations.push(crypto.randomInt(51, 61));
  } else {
    for (let i = 0; i < count; i++) {
      baseDurations.push(i === 0 ? 60 : crypto.randomInt(7, 61));
    }
  }

  for (let i = baseDurations.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = baseDurations[i];
    baseDurations[i] = baseDurations[j];
    baseDurations[j] = tmp;
  }

  const seen = new Set();
  const keys = [];
  for (let i = 0; i < count; i++) {
    let code = '';
    do {
      code = `FLOW2K-${randomEvent2kSegment(4)}-${randomEvent2kSegment(4)}`;
    } while (seen.has(code));
    seen.add(code);
    keys.push({
      slot: i + 1,
      code,
      durationDays: baseDurations[i],
      claimed: false,
      boundHwid: '',
      boundWidevineHash: '',
      claimedAtUtc: 0,
      expiryUtcMs: 0,
      revoked: false,
      claimChannel: '',
    });
  }

  return {
    eventId: 'EVENT_2000_FOLLOWER',
    title: '🎉 Sự Kiện Tri Ân 2.000 Follower • Tặng 60 Key PRO (1 Tuần – 2 Tháng)',
    active: Boolean(active),
    total: count,
    minDays: 7,
    maxDays: 60,
    createdAtUtc: nowUtc,
    updatedAtUtc: nowUtc,
    keys,
  };
}

export async function getOrInitEvent2kPool() {
  const existing = await dbGetJson(EVENT_2K_KEY, null);
  if (existing && Array.isArray(existing.keys) && existing.keys.length > 0) {
    return existing;
  }
  const fresh = generateEvent2kPool(60, !EVENT_2K_ENDED);
  await dbSetJson(EVENT_2K_KEY, fresh);
  return fresh;
}
