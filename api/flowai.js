import crypto from 'node:crypto';
import {
  BANK_CONFIG,
  buildVietQrUrl,
  checkRateLimit,
  dbGetJson,
  dbHgetAllJson,
  dbHgetJson,
  dbHsetJson,
  dbSetNx,
  getClientIp,
  handlePreflight,
  normalizeTextForMatch,
  parseBody,
  sendTelegram,
} from './_shared.js';

const FAI_PLANS = {
  SINGLE: {
    code: 'SINGLE',
    name: 'Vé Khám & Tối Ưu FlowAI Chuyên Sâu (24 Giờ)',
    days: 1,
    price: 19000,
    badge: 'PHỔ BIẾN NHẤT',
    desc: 'Mở khóa bơm tự động Phác Đồ ADB 0°C theo đúng hãng máy + Tải thẳng FlowFlo & FlowNet không vượt link trong 24h',
  },
  PASS7D: {
    code: 'PASS7D',
    name: 'Thẻ FlowAI Pro Không Giới Hạn (7 Ngày)',
    days: 7,
    price: 35000,
    badge: 'TIẾT KIỆM',
    desc: 'Không giới hạn số lần cắm máy chẩn đoán & tối ưu A.I từ xa + Tải thẳng APK không vượt link 7 ngày',
  },
  LIFETIME: {
    code: 'LIFETIME',
    name: 'FlowAI Master Trọn Đời (Vĩnh Viễn)',
    days: 36500,
    price: 89000,
    badge: 'VIP TRỌN ĐỜI',
    desc: 'Sử dụng FlowAI WebADB trọn đời cho mọi thiết bị Android của bạn + Hỗ trợ phác đồ mới sớm nhất',
  },
  COMBO_ALL: {
    code: 'COMBO_ALL',
    name: 'FlowEngine Combo All-in-One Trọn Đời',
    days: 36500,
    price: 129000,
    badge: 'SIÊU HỜI • ALL-IN-ONE',
    desc: 'Mở khóa FlowAI WebADB Trọn Đời + Tải thẳng 0s trọn bộ 6 App (FlowOp, FlowZ, FlowS, FlowMax, FlowFlo, FlowNet) không vượt link vĩnh viễn!',
  },
};

function memoMatches(contentRaw, memo) {
  const compact = normalizeTextForMatch(contentRaw).replace(/\s+/g, '');
  const target = String(memo || '').trim().toUpperCase();
  return Boolean(target && compact.includes(target));
}

function normalizeRefCode(raw) {
  const cleaned = String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '');
  if (cleaned.length < 3 || cleaned.length > 24) return '';
  return cleaned;
}

async function recordAffiliateCommission(refCode, order) {
  if (!refCode) return 0;
  const price = Number(order.price || 0);
  const commission = Math.round(price * 0.25);
  const existing = (await dbHgetJson('flowai:ref_stats', refCode)) || {
    refCode,
    orders: 0,
    revenue: 0,
    commission: 0,
    lastOrderAtUtc: 0,
  };
  const updated = {
    refCode,
    orders: Number(existing.orders || 0) + 1,
    revenue: Number(existing.revenue || 0) + price,
    commission: Number(existing.commission || 0) + commission,
    lastOrderAtUtc: Date.now(),
  };
  await dbHsetJson('flowai:ref_stats', refCode, updated);
  return commission;
}

function generateAiKey() {
  const seg = () => crypto.randomBytes(2).toString('hex').toUpperCase();
  return `FAIVIP-${seg()}-${seg()}-${seg()}`;
}

async function completeFlowAiOrder(order, txId, source) {
  const nowUtc = Date.now();
  const plan = FAI_PLANS[order.planCode] || FAI_PLANS.SINGLE;
  const expiresAtUtc = nowUtc + plan.days * 86400 * 1000;
  const key = generateAiKey();
  const refCode = normalizeRefCode(order.refCode || '');
  const commission = await recordAffiliateCommission(refCode, order);

  const completedOrder = {
    ...order,
    status: 'COMPLETED',
    key,
    txId,
    verifiedBy: source,
    completedAtUtc: nowUtc,
    expiresAtUtc,
    refCode,
    commission,
  };

  const keyRecord = {
    key,
    planCode: plan.code,
    planName: plan.name,
    isLifetime: plan.code === 'LIFETIME' || plan.code === 'COMBO_ALL',
    isComboAll: plan.code === 'COMBO_ALL',
    orderCode: order.orderCode,
    txId,
    deviceModel: order.deviceModel || '',
    contact: order.contact || '',
    refCode,
    createdAtUtc: nowUtc,
    expiresAtUtc,
  };

  await dbHsetJson('flowai:orders_map', order.orderCode, completedOrder);
  await dbHsetJson('flowai:keys_map', key, keyRecord);

  try {
    const refLine = refCode
      ? `\n🤝 <b>CTV giới thiệu:</b> <code>${refCode}</code> (Hoa hồng 25%: <b>+${commission.toLocaleString('vi-VN')}đ</b>)`
      : '';
    await sendTelegram(
      `🤖 <b>[FLOWAI WEBADB — ĐƠN ĐÃ THANH TOÁN TỰ ĐỘNG]</b>\n\n` +
      `📦 <b>Mã đơn:</b> <code>${order.orderCode}</code>\n` +
      `💎 <b>Gói:</b> ${plan.name}\n` +
      `📱 <b>Thiết bị quét:</b> <code>${order.deviceModel || 'Web Browser'}</code>\n` +
      `💰 <b>Số tiền:</b> <b>${Number(order.price).toLocaleString('vi-VN')}đ</b>\n` +
      `🔑 <b>Mã FlowAI đã cấp:</b> <code>${key}</code>\n` +
      `🧾 <b>Mã GD SePay:</b> <code>${txId}</code>${refLine}`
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
        plans: FAI_PLANS,
        sepayConfigured: Boolean(sepayApiKey),
      });
    }

    if (action === 'create_order') {
      const clientIp = getClientIp(req);
      const rl = await checkRateLimit(`fai_ord:${clientIp}`, 12, 600);
      if (!rl.allowed) {
        return res.status(429).json({
          success: false,
          error: `Tạo đơn quá nhanh, vui lòng thử lại sau ${rl.retryAfterSec}s.`,
        });
      }

      const planCode = String(body.planCode || body.plan || 'SINGLE').trim().toUpperCase();
      const plan = FAI_PLANS[planCode];
      if (!plan) {
        return res.status(400).json({ success: false, error: 'Gói FlowAI không hợp lệ.' });
      }

      const contact = String(body.contact || '').trim().slice(0, 48);
      const deviceModel = String(body.deviceModel || '').replace(/[<>]/g, '').trim().slice(0, 64);
      const refCode = normalizeRefCode(body.refCode || body.ref || req.query?.ref || '');

      let num6 = '';
      let orderCode = '';
      for (let i = 0; i < 6; i++) {
        const digits = String(crypto.randomInt(100000, 1000000));
        const code = 'FAIORD' + digits;
        if (await dbHgetJson('flowai:orders_map', code)) continue;
        if (!(await dbSetNx(`flowai:reserve:${code}`, '1', 86400))) continue;
        num6 = digits;
        orderCode = code;
        break;
      }
      if (!orderCode) {
        return res.status(503).json({ success: false, error: 'Hệ thống đang bận, vui lòng thử lại.' });
      }

      const memo = `FAI${num6}`;
      const qrUrl = buildVietQrUrl(plan.price, memo);
      const order = {
        orderCode,
        memo,
        planCode: plan.code,
        planName: plan.name,
        days: plan.days,
        price: plan.price,
        contact,
        deviceModel,
        refCode,
        qrUrl,
        bank: BANK_CONFIG,
        status: 'PENDING',
        createdAtUtc: Date.now(),
      };

      await dbHsetJson('flowai:orders_map', orderCode, order);
      return res.status(200).json({
        success: true,
        order,
        sepayConfigured: Boolean(sepayApiKey),
      });
    }

    if (action === 'check_order') {
      let rawCode = String(req.query?.orderCode || req.query?.memo || body.orderCode || body.memo || '').trim().toUpperCase();
      if (!rawCode) {
        return res.status(400).json({ success: false, error: 'Thiếu mã đơn hàng hoặc mã chuyển khoản (VD: FAI482101).' });
      }
      // Accept either FAI482101 (transfer memo) or FAIORD482101 (orderCode)
      let orderCode = rawCode;
      if (/^FAI\d{6}$/.test(rawCode)) {
        orderCode = 'FAIORD' + rawCode.slice(3);
      }

      const order = await dbHgetJson('flowai:orders_map', orderCode);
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
                `flowai:claim_tx:${txId}`,
                JSON.stringify({ orderCode: order.orderCode, claimedAtUtc: Date.now() }),
                86400 * 30
              );
              if (acquired) {
                const { order: doneOrder } = await completeFlowAiOrder(order, txId, 'SEPAY_POLL_VERIFIED');
                return res.status(200).json({
                  success: true,
                  paid: true,
                  order: doneOrder,
                  key: doneOrder.key,
                  expiresAtUtc: doneOrder.expiresAtUtc,
                });
              }
              await new Promise((r) => setTimeout(r, 300));
              const latest = await dbHgetJson('flowai:orders_map', orderCode);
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
        } catch {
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
        return res.status(400).json({ success: false, valid: false, error: 'Vui lòng nhập mã Key.' });
      }

      // 1. Check FlowAI native keys (FAIVIP-...)
      const rec = await dbHgetJson('flowai:keys_map', rawKey);
      if (rec) {
        const nowUtc = Date.now();
        if (rec.expiresAtUtc && nowUtc > Number(rec.expiresAtUtc)) {
          return res.status(200).json({ success: true, valid: false, expired: true, error: 'Mã FlowAI của bạn đã hết hạn.' });
        }
        return res.status(200).json({
          success: true,
          valid: true,
          key: rec.key,
          planCode: rec.planCode,
          planName: rec.planName,
          isLifetime: Boolean(rec.isLifetime),
          isComboAll: Boolean(rec.isComboAll || rec.planCode === 'COMBO_ALL'),
          expiresAtUtc: rec.expiresAtUtc,
        });
      }

      // 2. Bonus Cross-Perk: Khách đã mua Key PRO Combo 4 App (FLOWALL-PRO-...) cũng được mở khóa FlowAI!
      if (rawKey.startsWith('FLOWALL-PRO-')) {
        const revoked = (await dbGetJson('flowly:revoked_keys', [])) || [];
        if (Array.isArray(revoked) && revoked.includes(rawKey)) {
          return res.status(200).json({ success: true, valid: false, error: 'Key PRO này đã bị thu hồi.' });
        }
        const proMap = await dbHgetJson('flowly:issued_keys_map', rawKey);
        if (proMap) {
          const nowUtc = Date.now();
          if (proMap.expiresAtUtc && !proMap.isLifetime && nowUtc > Number(proMap.expiresAtUtc)) {
            return res.status(200).json({ success: true, valid: false, expired: true, error: 'Key FLOWALL-PRO đã hết hạn.' });
          }
          return res.status(200).json({
            success: true,
            valid: true,
            key: rawKey,
            planCode: 'FLOWALL_PRO',
            planName: 'Đặc quyền Combo FLOWALL-PRO',
            isLifetime: Boolean(proMap.isLifetime),
            expiresAtUtc: proMap.expiresAtUtc || (nowUtc + 30 * 86400 * 1000),
          });
        }
      }

      return res.status(200).json({ success: true, valid: false, error: 'Mã Key không hợp lệ hoặc không tồn tại.' });
    }

    if (action === 'recent_proof') {
      const all = (await dbHgetAllJson('flowai:orders_map')) || {};
      const items = Object.values(all)
        .filter((o) => o && o.status === 'COMPLETED' && o.completedAtUtc)
        .sort((a, b) => Number(b.completedAtUtc) - Number(a.completedAtUtc))
        .slice(0, 8)
        .map((o) => ({
          maskedCode: String(o.memo || 'FAI000000').replace(/^([A-Z]{3})\d{3}(\d{3})$/, '$1***$2'),
          planName: o.planName || 'FlowAI VIP',
          price: Number(o.price || 0),
          completedAtUtc: Number(o.completedAtUtc),
          verifiedBy: o.verifiedBy || 'SEPAY',
        }));
      return res.status(200).json({ success: true, items });
    }

    if (action === 'ref_stats') {
      const refCode = normalizeRefCode(req.query?.ref || body.ref || '');
      if (!refCode) {
        return res.status(400).json({ success: false, error: 'Mã CTV không hợp lệ (3–24 ký tự chữ/số).' });
      }
      const stat = (await dbHgetJson('flowai:ref_stats', refCode)) || {
        refCode,
        orders: 0,
        revenue: 0,
        commission: 0,
        lastOrderAtUtc: 0,
      };
      return res.status(200).json({ success: true, commissionRate: 25, stat });
    }

    return res.status(400).json({ success: false, error: 'Unsupported action' });
  } catch (err) {
    return res.status(500).json({ success: false, error: err?.message || 'Internal Server Error' });
  }
}
