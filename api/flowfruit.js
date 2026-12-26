import crypto from 'node:crypto';
import {
  BANK_CONFIG,
  buildVietQrUrl,
  checkRateLimit,
  createGatewayTicket,
  dbGetJson,
  dbGetJsonEx,
  dbSetJson,
  dbSetJsonEx,
  dbHgetJson,
  dbHsetJson,
  dbSetNx,
  getClientCountry,
  getClientIp,
  getClientIpPrefix,
  handlePreflight,
  isAdminAuthorized,
  normalizeTextForMatch,
  parseBody,
  sendTelegram,
  shortenViaLink4m,
  verifyGatewayTicket,
} from './_shared.js';

function isFlowFruitAdmin(req, body = {}) {
  if (isAdminAuthorized(req, body)) return true;
  const customPass = String(process.env.FLOWFRUIT_ADMIN_PASSWORD || '').trim();
  if (!customPass) return false;
  const rawPin = String(req.headers['x-admin-pin'] || body.pin || req.query?.pin || '').trim();
  const a = Buffer.from(rawPin, 'utf8');
  const b = Buffer.from(customPass, 'utf8');
  return a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

const FF_PLANS = {
  WEEK: { code: 'WEEK', name: 'FlowFruit VIP Tuần (7 Ngày)', days: 7, price: 19000 },
  MONTH: { code: 'MONTH', name: 'FlowFruit VIP Tháng (30 Ngày)', days: 30, price: 49000 },
  LIFETIME: { code: 'LIFETIME', name: 'FlowFruit VIP Vĩnh Viễn (Trọn Đời)', days: 36500, price: 99000 },
};

function memoMatches(contentRaw, memo) {
  const compact = normalizeTextForMatch(contentRaw).replace(/\s+/g, '');
  const target = String(memo || '').trim().toUpperCase();
  return Boolean(target && compact.includes(target));
}

function generateVipKey() {
  const seg = () => crypto.randomBytes(2).toString('hex').toUpperCase();
  return `FFVIP-${seg()}-${seg()}-${seg()}`;
}

function getHubHmacSecret() {
  return String(process.env.SEPAY_API_KEY || process.env.FLOWFRUIT_ADMIN_PASSWORD || 'flowfruit_zenohub_24h_secret_2026').trim();
}

function generateSigned24hHubKey(expiresAtUtc) {
  const exp36 = Math.floor(expiresAtUtc / 1000).toString(36).toUpperCase();
  const nonce = crypto.randomBytes(2).toString('hex').toUpperCase();
  const sig = crypto.createHmac('sha256', getHubHmacSecret())
    .update(`${exp36}:${nonce}`)
    .digest('hex')
    .slice(0, 6)
    .toUpperCase();
  return `ZH24-${exp36}-${nonce}-${sig}`;
}

function verifySigned24hHubKeyFormat(rawKey) {
  const m = String(rawKey || '').trim().toUpperCase().match(/^ZH24-([A-Z0-9]+)-([A-F0-9]{4})-([A-F0-9]{6})$/);
  if (!m) return null;
  const [, exp36, nonce, sig] = m;
  const expected = crypto.createHmac('sha256', getHubHmacSecret())
    .update(`${exp36}:${nonce}`)
    .digest('hex')
    .slice(0, 6)
    .toUpperCase();
  if (sig !== expected) return null;
  const expSec = parseInt(exp36, 36);
  if (!Number.isFinite(expSec) || expSec <= 0) return null;
  return expSec * 1000;
}

const DEFAULT_HUB_SCRIPTS = [
  {
    id: 'bf-realkid-xmas',
    game: 'Blox Fruits',
    placeIds: [2753915549, 4442272183, 7449423635],
    titleVi: 'RealKid Hub — Event Giáng Sinh & Auto Lv.3000',
    titleEn: 'RealKid Hub — Christmas Event & Auto Lv.3000',
    badge: 'XMAS 26/12',
    loaderUrl: 'https://raw.githubusercontent.com/realkidhub/realkid/refs/heads/main/main.lua',
  },
  {
    id: 'bf-yin-hub',
    game: 'Blox Fruits',
    placeIds: [2753915549, 4442272183, 7449423635],
    titleVi: 'YIN HUB — Auto Farm, Raid, Leviathan & Đảo Tiền Sử',
    titleEn: 'YIN HUB — Auto Farm, Raid, Leviathan & Prehistoric',
    badge: 'NO KEY',
    loaderUrl: 'https://cdn.luaprotect.dev/u/650e68/nbRQ5w751LxOVVqr',
  },
  {
    id: 'bf-realkid-kaitun',
    game: 'Blox Fruits',
    placeIds: [2753915549, 4442272183, 7449423635],
    titleVi: 'RealKid Kaitun Full (CDK, Skull Guitar, Race V4)',
    titleEn: 'RealKid Full Kaitun (CDK, Skull Guitar, Race V4)',
    badge: 'KAITUN',
    loaderUrl: 'https://raw.githubusercontent.com/realkidhub/realkid/refs/heads/main/kaitun.lua',
  },
  {
    id: 'bf-realkid-levi',
    game: 'Blox Fruits',
    placeIds: [2753915549, 4442272183, 7449423635],
    titleVi: 'RealKid Kaitun Leviathan & Sea Event Sea 3',
    titleEn: 'RealKid Leviathan & Sea Event Hunter',
    badge: 'LEVIATHAN',
    loaderUrl: 'https://raw.githubusercontent.com/realkidhub/realkid/refs/heads/main/kaitunlevi.lua',
  },
  {
    id: 'fisch-speedhub',
    game: 'Fisch',
    placeIds: [16732694052],
    titleVi: 'Speed Hub X — Fisch Auto Cast, Reel & Sell All',
    titleEn: 'Speed Hub X — Fisch Auto Cast, Reel & Sell All',
    badge: 'FISCH HOT',
    loaderUrl: 'https://raw.githubusercontent.com/AhmadV99/Speed-Hub-X/main/Speed%20Hub%20X.lua',
  },
  {
    id: 'deadrails-speedhub',
    game: 'Dead Rails',
    placeIds: [116495829188952, 70876832253163],
    titleVi: 'Speed Hub X — Dead Rails Auto Bonds, Win & ESP',
    titleEn: 'Speed Hub X — Dead Rails Auto Bonds, Win & ESP',
    badge: 'DEAD RAILS',
    loaderUrl: 'https://raw.githubusercontent.com/AhmadV99/Speed-Hub-X/main/Speed%20Hub%20X.lua',
  },
  {
    id: 'bluelock-alchemy',
    game: 'Blue Lock Rivals',
    placeIds: [18668065416],
    titleVi: 'Speed Hub X — Blue Lock Rivals Auto Goal & Stamina',
    titleEn: 'Speed Hub X — Blue Lock Rivals Auto Goal & Stamina',
    badge: 'BLUE LOCK',
    loaderUrl: 'https://raw.githubusercontent.com/AhmadV99/Speed-Hub-X/main/Speed%20Hub%20X.lua',
  },
  {
    id: 'tsb-phantasm',
    game: 'The Strongest Battlegrounds',
    placeIds: [10449761463],
    titleVi: 'Speed Hub X — TSB Auto Block, Combo & No Dash Cooldown',
    titleEn: 'Speed Hub X — TSB Auto Block, Combo & Fast Dash',
    badge: 'TSB PVP',
    loaderUrl: 'https://raw.githubusercontent.com/AhmadV99/Speed-Hub-X/main/Speed%20Hub%20X.lua',
  },
  {
    id: 'sae-realkid',
    game: 'Steal An Egg',
    placeIds: [],
    titleVi: 'RealKid Main — Steal An Egg Full Auto Farm',
    titleEn: 'RealKid Main — Steal An Egg Full Auto Farm',
    badge: 'STEAL EGG',
    loaderUrl: 'https://raw.githubusercontent.com/realkidhub/realkid/refs/heads/main/main.lua',
  },
];

async function completeFlowFruitOrder(order, txId, source) {
  const nowUtc = Date.now();
  const plan = FF_PLANS[order.planCode] || FF_PLANS.WEEK;
  const expiresAtUtc = nowUtc + plan.days * 86400 * 1000;
  const key = generateVipKey();

  const completedOrder = {
    ...order,
    status: 'COMPLETED',
    key,
    txId,
    verifiedBy: source,
    completedAtUtc: nowUtc,
    expiresAtUtc,
  };

  const keyRecord = {
    key,
    planCode: plan.code,
    planName: plan.name,
    isLifetime: plan.code === 'LIFETIME',
    orderCode: order.orderCode,
    txId,
    contact: order.contact || '',
    createdAtUtc: nowUtc,
    expiresAtUtc,
  };

  await dbHsetJson('flowfruit:orders_map', order.orderCode, completedOrder);
  await dbHsetJson('flowfruit:keys_map', key, keyRecord);

  try {
    await sendTelegram(
      `✅ <b>[FLOWFRUIT VIP — ĐÃ THANH TOÁN TỰ ĐỘNG]</b>\n\n` +
      `📦 <b>Mã đơn:</b> <code>${order.orderCode}</code>\n` +
      `💎 <b>Gói:</b> ${plan.name}\n` +
      `💰 <b>Số tiền:</b> <b>${Number(order.price).toLocaleString('vi-VN')}đ</b>\n` +
      `🔑 <b>VIP Key đã cấp:</b> <code>${key}</code>\n` +
      `🧾 <b>Mã GD SePay:</b> <code>${txId}</code>`
    );
  } catch {}

  return { order: completedOrder, keyRecord };
}

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;

  try {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const action = String(req.query?.action || body.action || 'plans').trim().toLowerCase();
    const sepayApiKey = process.env.SEPAY_API_KEY || process.env.SEPAY_WEBHOOK_SECRET || '';

    if (action === 'plans') {
      return res.status(200).json({
        success: true,
        bank: BANK_CONFIG,
        plans: FF_PLANS,
        sepayConfigured: Boolean(sepayApiKey),
      });
    }

    if (action === 'catalog') {
      const [executors, scripts, updatedAt] = await Promise.all([
        dbGetJson('flowfruit:catalog_executors', null),
        dbGetJson('flowfruit:catalog_scripts', null),
        dbGetJson('flowfruit:catalog_updated_at', null),
      ]);
      res.setHeader('Cache-Control', 'no-store, max-age=0');
      return res.status(200).json({
        success: true,
        executors: Array.isArray(executors) ? executors : null,
        scripts: Array.isArray(scripts) ? scripts : null,
        updatedAt: updatedAt || null,
      });
    }

    if (action === 'image') {
      const imgId = String(req.query?.id || '').replace(/[^a-zA-Z0-9_-]/g, '');
      if (!imgId) return res.status(400).send('Missing image id');
      const rec = await dbGetJson(`flowfruit:img:${imgId}`, null);
      if (!rec || !rec.b64 || !rec.mime) return res.status(404).send('Image not found');
      const buf = Buffer.from(rec.b64, 'base64');
      res.setHeader('Content-Type', rec.mime);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      return res.status(200).send(buf);
    }

    if (action === 'admin_login') {
      const clientIp = getClientIp(req);
      const rl = await checkRateLimit(`ff_admin:${clientIp}`, 15, 300);
      if (!rl.allowed) {
        return res.status(429).json({ success: false, error: `Thử sai quá nhiều lần, đợi ${rl.retryAfterSec}s.` });
      }
      if (!isFlowFruitAdmin(req, body)) {
        return res.status(401).json({ success: false, error: 'Sai mật khẩu Admin.' });
      }
      return res.status(200).json({ success: true, authorized: true });
    }

    if (action === 'admin_save_catalog') {
      if (!isFlowFruitAdmin(req, body)) {
        return res.status(401).json({ success: false, error: 'Chưa đăng nhập Admin.' });
      }
      const nowIso = new Date().toISOString();
      if (Array.isArray(body.executors)) {
        await dbSetJson('flowfruit:catalog_executors', body.executors);
      }
      if (Array.isArray(body.scripts)) {
        await dbSetJson('flowfruit:catalog_scripts', body.scripts);
      }
      await dbSetJson('flowfruit:catalog_updated_at', nowIso);
      return res.status(200).json({
        success: true,
        updatedAt: nowIso,
        executorsCount: Array.isArray(body.executors) ? body.executors.length : undefined,
        scriptsCount: Array.isArray(body.scripts) ? body.scripts.length : undefined,
      });
    }

    if (action === 'admin_upload_image') {
      if (!isFlowFruitAdmin(req, body)) {
        return res.status(401).json({ success: false, error: 'Chưa đăng nhập Admin.' });
      }
      const dataUrl = String(body.dataUrl || '').trim();
      const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,([A-Za-z0-9+/=]+)$/);
      if (!match) {
        return res.status(400).json({ success: false, error: 'Định dạng ảnh không hợp lệ (chỉ nhận PNG/JPG/WebP).' });
      }
      const mime = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
      const b64 = match[2];
      if (b64.length > 1200000) {
        return res.status(413).json({ success: false, error: 'Ảnh sau nén quá lớn (>900KB), vui lòng chọn ảnh nhẹ hơn.' });
      }
      const imgId = 'img_' + Date.now().toString(36) + '_' + crypto.randomBytes(4).toString('hex');
      await dbSetJson(`flowfruit:img:${imgId}`, { mime, b64, createdAtUtc: Date.now() });
      const proto = req.headers['x-forwarded-proto'] || 'https';
      const host = req.headers['x-forwarded-host'] || req.headers.host || 'bio-seven-nu.vercel.app';
      const url = `${proto}://${host}/api/flowfruit?action=image&id=${imgId}`;
      return res.status(200).json({ success: true, id: imgId, url });
    }

    if (action === 'admin_shorten_link') {
      if (!isFlowFruitAdmin(req, body)) {
        return res.status(401).json({ success: false, error: 'Chưa đăng nhập Admin.' });
      }
      const targetUrl = String(body.url || '').trim();
      if (!/^https?:\/\//i.test(targetUrl)) {
        return res.status(400).json({ success: false, error: 'URL đích phải bắt đầu bằng https://' });
      }
      const token = String(process.env.LINK4M_API_TOKEN || '').trim();
      if (!token) {
        return res.status(503).json({ success: false, error: 'Chưa cấu hình biến LINK4M_API_TOKEN trên Vercel.' });
      }
      const apiUrl = `https://link4m.co/api-shorten/v2?api=${encodeURIComponent(token)}&url=${encodeURIComponent(targetUrl)}`;
      const r = await fetch(apiUrl);
      const data = await r.json();
      if (data?.status === 'success' && data?.shortenedUrl) {
        return res.status(200).json({ success: true, shortenedUrl: data.shortenedUrl });
      }
      return res.status(400).json({ success: false, error: data?.message || 'Link4M không rút gọn được link này.' });
    }

    if (action === 'create_order') {
      const clientIp = getClientIp(req);
      const rl = await checkRateLimit(`ff_ord:${clientIp}`, 12, 600);
      if (!rl.allowed) {
        return res.status(429).json({
          success: false,
          error: `Tạo đơn quá nhanh, vui lòng thử lại sau ${rl.retryAfterSec}s.`,
        });
      }

      const planCode = String(body.planCode || body.plan || 'WEEK').trim().toUpperCase();
      const plan = FF_PLANS[planCode];
      if (!plan) {
        return res.status(400).json({ success: false, error: 'Gói VIP không hợp lệ.' });
      }

      const contact = String(body.contact || '').trim().slice(0, 48);
      let num6 = '';
      let orderCode = '';
      for (let i = 0; i < 6; i++) {
        const digits = String(crypto.randomInt(100000, 1000000));
        const code = 'FFORD' + digits;
        if (await dbHgetJson('flowfruit:orders_map', code)) continue;
        if (!(await dbSetNx(`flowfruit:reserve:${code}`, '1', 86400))) continue;
        num6 = digits;
        orderCode = code;
        break;
      }
      if (!orderCode) {
        return res.status(503).json({ success: false, error: 'Hệ thống đang bận, vui lòng thử lại.' });
      }

      const memo = `FFR${num6}`;
      const qrUrl = buildVietQrUrl(plan.price, memo);
      const order = {
        orderCode,
        memo,
        planCode: plan.code,
        planName: plan.name,
        days: plan.days,
        price: plan.price,
        contact,
        qrUrl,
        bank: BANK_CONFIG,
        status: 'PENDING',
        createdAtUtc: Date.now(),
      };

      await dbHsetJson('flowfruit:orders_map', orderCode, order);

      return res.status(200).json({
        success: true,
        order,
        sepayConfigured: Boolean(sepayApiKey),
      });
    }

    if (action === 'check_order') {
      const orderCode = String(req.query?.orderCode || body.orderCode || '').trim().toUpperCase();
      if (!orderCode) {
        return res.status(400).json({ success: false, error: 'Thiếu mã đơn hàng.' });
      }

      const order = await dbHgetJson('flowfruit:orders_map', orderCode);
      if (!order) {
        return res.status(404).json({ success: false, error: 'Không tìm thấy đơn hàng.' });
      }

      if (order.status === 'COMPLETED' && order.key) {
        return res.status(200).json({
          success: true,
          paid: true,
          order,
          key: order.key,
          expiresAtUtc: order.expiresAtUtc,
        });
      }

      if (sepayApiKey) {
        try {
          const sepayUrl = `https://my.sepay.vn/userapi/transactions/list?account_number=${encodeURIComponent(BANK_CONFIG.accountNo)}&limit=30`;
          const spRes = await fetch(sepayUrl, {
            headers: {
              Authorization: `Bearer ${sepayApiKey}`,
              'Content-Type': 'application/json',
            },
          });
          if (spRes.ok) {
            const spData = await spRes.json();
            const txs = Array.isArray(spData?.transactions) ? spData.transactions : [];
            const matched = txs.find((tx) => {
              const txId = String(tx.id || '');
              const amountIn = Number(tx.amount_in || 0);
              const content = tx.transaction_content || '';
              return txId && amountIn >= Number(order.price) && memoMatches(content, order.memo);
            });

            if (matched) {
              const txId = String(matched.id);
              const acquired = await dbSetNx(
                `flowfruit:claim_tx:${txId}`,
                JSON.stringify({ orderCode: order.orderCode, claimedAtUtc: Date.now() }),
                86400 * 30
              );
              if (acquired) {
                const { order: doneOrder } = await completeFlowFruitOrder(order, txId, 'SEPAY_POLL_VERIFIED');
                return res.status(200).json({
                  success: true,
                  paid: true,
                  order: doneOrder,
                  key: doneOrder.key,
                  expiresAtUtc: doneOrder.expiresAtUtc,
                });
              }
              await new Promise((r) => setTimeout(r, 300));
              const latest = await dbHgetJson('flowfruit:orders_map', orderCode);
              if (latest && latest.status === 'COMPLETED' && latest.key) {
                return res.status(200).json({
                  success: true,
                  paid: true,
                  order: latest,
                  key: latest.key,
                  expiresAtUtc: latest.expiresAtUtc,
                });
              }
            }
          }
        } catch (err) {
          return res.status(200).json({
            success: true,
            paid: false,
            order,
            message: 'Đang kết nối TPBank kiểm tra giao dịch, vui lòng đợi thêm giây lát...',
          });
        }
      }

      return res.status(200).json({
        success: true,
        paid: false,
        order,
        message: `Chưa thấy giao dịch ${Number(order.price).toLocaleString('vi-VN')}đ kèm nội dung "${order.memo}" về TPBank.`,
      });
    }

    if (action === 'verify_key') {
      const rawKey = String(req.query?.key || body.key || '').trim().toUpperCase();
      if (!rawKey) {
        return res.status(400).json({ success: false, valid: false, error: 'Vui lòng nhập mã VIP Key.' });
      }

      const rec = await dbHgetJson('flowfruit:keys_map', rawKey);
      if (rec) {
        const nowUtc = Date.now();
        if (rec.expiresAtUtc && nowUtc > Number(rec.expiresAtUtc)) {
          return res.status(200).json({ success: true, valid: false, expired: true, error: 'Mã VIP Key đã hết hạn.' });
        }

        return res.status(200).json({
          success: true,
          valid: true,
          key: rec.key,
          planCode: rec.planCode,
          planName: rec.planName,
          isLifetime: Boolean(rec.isLifetime),
          expiresAtUtc: rec.expiresAtUtc,
        });
      }

      // Cross-unlock #2: FlowAI Combo Web VIP (149K) keys also unlock FlowFruit VIP Keyless forever
      const aiRec = await dbHgetJson('flowai:keys_map', rawKey);
      if (aiRec && (aiRec.isAllInOne || aiRec.planCode === 'ALL_IN_ONE')) {
        const nowUtc = Date.now();
        if (aiRec.expiresAtUtc && nowUtc > Number(aiRec.expiresAtUtc)) {
          return res.status(200).json({ success: true, valid: false, expired: true, error: 'Mã Combo Web VIP đã hết hạn.' });
        }
        return res.status(200).json({
          success: true,
          valid: true,
          key: aiRec.key,
          planCode: 'ALL_IN_ONE',
          planName: 'Combo Web VIP Vĩnh Viễn (FlowAI + FlowFruit VIP)',
          isLifetime: true,
          expiresAtUtc: aiRec.expiresAtUtc,
        });
      }

      // Cross-unlock #3: FlowEngine PRO Lifetime 500K (FLOWALL-PRO-...) All-in-One perk
      if (rawKey.startsWith('FLOWALL-PRO-')) {
        const revoked = (await dbGetJson('flowly:revoked_keys', [])) || [];
        if (Array.isArray(revoked) && revoked.includes(rawKey)) {
          return res.status(200).json({ success: true, valid: false, error: 'Key PRO này đã bị thu hồi.' });
        }
        const proMap = await dbHgetJson('flowly:issued_keys_map', rawKey);
        if (proMap && proMap.isLifetime) {
          const nowUtc = Date.now();
          return res.status(200).json({
            success: true,
            valid: true,
            key: rawKey,
            planCode: 'FLOWALL_LIFE',
            planName: 'Đặc quyền Lifetime 500K All-in-One',
            isLifetime: true,
            expiresAtUtc: proMap.expiresAtUtc || (nowUtc + 36500 * 86400 * 1000),
          });
        }
      }

      return res.status(200).json({ success: true, valid: false, error: 'Mã VIP Key không tồn tại.' });
    }

    // ==================== ZENOHUB / FLOWHUB 24H KEY & VIP KEYLESS ENDPOINTS ====================
    if (action === 'hub_gate_url') {
      const clientIp = getClientIp(req);
      const clientCountry = getClientCountry(req);
      const clientIpPrefix = getClientIpPrefix(clientIp);
      const rl = await checkRateLimit(`ff_hub_init:${clientIp}`, 30, 3600);
      if (!rl.allowed) {
        return res.status(429).json({
          success: false,
          error: `Thao tác quá nhanh, vui lòng thử lại sau ${Math.ceil(rl.retryAfterSec / 60)} phút.`,
        });
      }
      const nowUtc = Date.now();
      const ticket = createGatewayTicket('flowfruit_hub', clientIpPrefix || 'ANY', nowUtc);
      const nonce = ticket.split('_')[1] || '';
      if (nonce) {
        await dbSetJsonEx(`flowfruit:hub_gw:${nonce}`, {
          issuedAtUtc: nowUtc,
          ipPrefix: clientIpPrefix,
          country: clientCountry,
        }, 1800);
      }
      const destUrl = `https://zslowcuong.github.io/bio/flowfruit/hubkey.html?tk=${encodeURIComponent(ticket)}`;
      const shortUrl = await shortenViaLink4m(destUrl);
      if (!shortUrl) {
        return res.status(503).json({
          success: false,
          error: 'Cổng rút gọn Link4m đang bận, vui lòng bấm lại sau 3 giây!',
        });
      }
      return res.status(200).json({
        success: true,
        vnUrl: shortUrl,
        globalUrl: shortUrl,
      });
    }

    if (action === 'issue_hub_key') {
      const clientIp = getClientIp(req);
      const clientCountry = getClientCountry(req);
      const rawTk = String(req.query?.tk || body.tk || '').trim();
      if (!rawTk) {
        return res.status(403).json({
          success: false,
          error: 'MISSING_GATE_TICKET',
          message: '🔒 Thiếu vé vượt cổng Link4m! Vui lòng lấy Key từ trang FlowFruit (không hỗ trợ vào thẳng link).',
        });
      }
      const nowUtc = Date.now();
      const tkParts = rawTk.toUpperCase().split('_');
      const nonce = tkParts.length === 3 ? tkParts[1] : '';
      const issuedRec = nonce ? await dbGetJsonEx(`flowfruit:hub_gw:${nonce}`, null) : null;
      if (!issuedRec) {
        return res.status(403).json({
          success: false,
          error: 'INVALID_OR_EXPIRED_TICKET',
          message: '🔒 Vé vượt cổng không tồn tại hoặc đã hết hạn (>30 phút). Hãy quay lại FlowFruit lấy link mới!',
        });
      }
      const tkCheck = verifyGatewayTicket(rawTk, 'flowfruit_hub', issuedRec.ipPrefix || 'ANY', nowUtc, 12, 1800);
      if (!tkCheck.valid) {
        return res.status(403).json({
          success: false,
          error: 'GATEWAY_WAIT_OR_INVALID',
          waitRemainingSec: tkCheck.waitRemainingSec || 0,
          message: tkCheck.reason || 'Vui lòng hoàn thành đủ thời gian vượt cổng Link4m!',
        });
      }
      if (issuedRec.country && clientCountry && issuedRec.country !== clientCountry) {
        return res.status(403).json({
          success: false,
          error: 'BYPASS_BOT_BLOCKED',
          message: '🛡️ Phát hiện vượt link qua máy chủ/bot nước ngoài! Vui lòng tự vượt link trực tiếp trên trình duyệt máy bạn.',
        });
      }
      const singleUseOk = await dbSetNx(`flowfruit:hub_gw_used:${nonce}`, '1', 3600);
      if (!singleUseOk) {
        return res.status(403).json({
          success: false,
          error: 'TICKET_ALREADY_USED',
          message: '🔒 Vé vượt cổng này đã được sử dụng! Quay lại FlowFruit lấy link mới nếu cần thêm Key.',
        });
      }
      const rl = await checkRateLimit(`ff_hub24:${clientIp}`, 6, 86400);
      if (!rl.allowed) {
        return res.status(429).json({
          success: false,
          error: `Bạn đã lấy đủ lượt Key 24h hôm nay, vui lòng thử lại sau ${Math.ceil(rl.retryAfterSec / 60)} phút.`,
        });
      }
      const expiresAtUtc = nowUtc + 24 * 3600 * 1000;
      const key = generateSigned24hHubKey(expiresAtUtc);
      const rec = {
        key,
        tier: 'FREE_24H',
        ipHash: crypto.createHash('sha256').update(clientIp).digest('hex').slice(0, 16),
        hwid: '',
        createdAtUtc: nowUtc,
        expiresAtUtc,
      };
      await dbHsetJson('flowfruit:hub24h_map', key, rec);
      return res.status(200).json({
        success: true,
        key,
        tier: 'FREE_24H',
        hours: 24,
        expiresAtUtc,
      });
    }

    if (action === 'verify_hub_key') {
      const rawKey = String(req.query?.key || body.key || '').trim().toUpperCase();
      const hwid = String(req.query?.hwid || body.hwid || '').trim().slice(0, 64);
      if (!rawKey) {
        return res.status(200).json({ success: true, valid: false, error: 'Missing key / Vui lòng nhập mã Key.' });
      }
      const nowUtc = Date.now();

      // 1. VIP Keyless (FFVIP-...)
      const vipRec = await dbHgetJson('flowfruit:keys_map', rawKey);
      if (vipRec) {
        if (vipRec.expiresAtUtc && nowUtc > Number(vipRec.expiresAtUtc)) {
          return res.status(200).json({ success: true, valid: false, expired: true, error: 'VIP Key expired / Mã VIP đã hết hạn.' });
        }
        return res.status(200).json({
          success: true,
          valid: true,
          tier: 'VIP',
          key: vipRec.key,
          planName: vipRec.planName || 'FlowFruit VIP Keyless',
          isLifetime: Boolean(vipRec.isLifetime),
          expiresAtUtc: vipRec.expiresAtUtc,
          scripts: DEFAULT_HUB_SCRIPTS,
        });
      }

      // 2. FlowAI All-in-One Combo or FlowEngine PRO Lifetime 500K
      const aiRec = await dbHgetJson('flowai:keys_map', rawKey);
      if (aiRec && (aiRec.isAllInOne || aiRec.planCode === 'ALL_IN_ONE')) {
        if (!aiRec.expiresAtUtc || nowUtc <= Number(aiRec.expiresAtUtc)) {
          return res.status(200).json({
            success: true,
            valid: true,
            tier: 'VIP',
            key: rawKey,
            planName: 'Combo Web VIP Vĩnh Viễn',
            isLifetime: true,
            expiresAtUtc: aiRec.expiresAtUtc,
            scripts: DEFAULT_HUB_SCRIPTS,
          });
        }
      }
      if (rawKey.startsWith('FLOWALL-PRO-')) {
        const revoked = (await dbGetJson('flowly:revoked_keys', [])) || [];
        const proMap = await dbHgetJson('flowly:issued_keys_map', rawKey);
        if (!revoked.includes(rawKey) && proMap && proMap.isLifetime) {
          return res.status(200).json({
            success: true,
            valid: true,
            tier: 'VIP',
            key: rawKey,
            planName: 'FlowEngine Lifetime All-in-One',
            isLifetime: true,
            expiresAtUtc: proMap.expiresAtUtc || (nowUtc + 36500 * 86400 * 1000),
            scripts: DEFAULT_HUB_SCRIPTS,
          });
        }
      }

      // 3. Free 24h ZenoHub Key (ZH24-...) with 1-device HWID bind
      const signedExpUtc = verifySigned24hHubKeyFormat(rawKey);
      const dbHub = await dbHgetJson('flowfruit:hub24h_map', rawKey);
      const expUtc = dbHub?.expiresAtUtc ? Number(dbHub.expiresAtUtc) : signedExpUtc;
      if (expUtc) {
        if (nowUtc > expUtc) {
          return res.status(200).json({
            success: true,
            valid: false,
            expired: true,
            error: 'Key 24h đã hết hạn — vui lòng lấy Key 24h mới trên FlowFruit!',
          });
        }
        if (dbHub && hwid) {
          if (dbHub.hwid && dbHub.hwid !== hwid) {
            return res.status(200).json({
              success: true,
              valid: false,
              error: 'Key 24h này đã gắn với thiết bị khác — vui lòng tự lấy Key miễn phí riêng của bạn!',
            });
          }
          if (!dbHub.hwid) {
            dbHub.hwid = hwid;
            await dbHsetJson('flowfruit:hub24h_map', rawKey, dbHub);
          }
        }
        return res.status(200).json({
          success: true,
          valid: true,
          tier: 'FREE_24H',
          key: rawKey,
          planName: 'ZenoHub Free 24h Key',
          isLifetime: false,
          expiresAtUtc: expUtc,
          scripts: DEFAULT_HUB_SCRIPTS,
        });
      }

      return res.status(200).json({
        success: true,
        valid: false,
        error: 'Invalid Key / Mã Key không đúng (Hãy lấy mã ZH24-... hoặc nhập FFVIP-...).',
      });
    }

    return res.status(400).json({ success: false, error: 'Unsupported action' });
  } catch (err) {
    return res.status(500).json({ success: false, error: err?.message || 'Internal Server Error' });
  }
}
