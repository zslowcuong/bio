import crypto from 'node:crypto';
import {
  BANK_CONFIG,
  buildVietQrUrl,
  checkRateLimit,
  dbGetJson,
  dbSetJson,
  dbHgetJson,
  dbHsetJson,
  dbSetNx,
  getClientIp,
  handlePreflight,
  isAdminAuthorized,
  normalizeTextForMatch,
  parseBody,
  sendTelegram,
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

    return res.status(400).json({ success: false, error: 'Unsupported action' });
  } catch (err) {
    return res.status(500).json({ success: false, error: err?.message || 'Internal Server Error' });
  }
}
