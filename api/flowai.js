import crypto from 'node:crypto';
import {
  BANK_CONFIG,
  RESP_SIGN_SECRET,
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

const AUTH_SECRET = `${RESP_SIGN_SECRET}:AUTH`;

function hashIp(ip) {
  return crypto
    .createHash('sha256')
    .update(`${String(ip || 'unknown')}|${RESP_SIGN_SECRET}`)
    .digest('hex')
    .slice(0, 20);
}

function verifyAuthUsername(req, body) {
  const authHeader = String(req.headers.authorization || '').trim();
  const token = /^Bearer\s+/i.test(authHeader)
    ? authHeader.replace(/^Bearer\s+/i, '').trim()
    : String(body?.token || req.query?.token || '').trim();
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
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
    const u = String(parsed.u).trim().toLowerCase();
    return /^[a-z0-9_]{4,24}$/.test(u) ? u : null;
  } catch {
    return null;
  }
}

const FAI_PLANS = {
  SINGLE: {
    code: 'SINGLE',
    name: 'Vé Khám & Tối Ưu FlowAI Chuyên Sâu (24 Giờ)',
    days: 1,
    price: 19000,
    badge: 'TRẢI NGHIỆM NHANH',
    desc: 'Bơm tự động Phác Đồ ADB 0°C theo đúng hãng máy + Tải thẳng FlowFlo & FlowNet không vượt cổng trong 24h.',
  },
  PASS30D: {
    code: 'PASS30D',
    name: 'Thẻ FlowAI Pro Không Giới Hạn (30 Ngày)',
    days: 30,
    price: 49000,
    badge: 'TIẾT KIỆM 45%',
    desc: 'Không giới hạn số lần cắm máy khám & tối ưu A.I trong 30 ngày mỗi khi game update mùa mới + Tải thẳng APK không vượt cổng.',
  },
  LIFETIME: {
    code: 'LIFETIME',
    name: 'FlowAI Master Trọn Đời (Vĩnh Viễn)',
    days: 36500,
    price: 89000,
    badge: 'BÁN CHẠY NHẤT',
    desc: 'Sử dụng FlowAI WebADB trọn đời cho mọi thiết bị Android của bạn + Cập nhật phác đồ mới miễn phí vĩnh viễn.',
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
  if (!refCode) return { commission: 0, blockedSelf: false };
  // Anti-self-referral check: block same account or same IP hash as registrant
  const refUser = await dbHgetJson('flowai:users_map', refCode.toLowerCase());
  const buyerUser = String(order.accountUser || '').trim().toUpperCase();
  if (
    (buyerUser && buyerUser === refCode) ||
    (refUser && order.buyerIpHash && refUser.regIpHash && refUser.regIpHash === order.buyerIpHash)
  ) {
    return { commission: 0, blockedSelf: true };
  }

  const price = Number(order.price || 0);
  const commission = Math.round(price * 0.25);
  const existing = (await dbHgetJson('flowai:ref_stats', refCode)) || {
    refCode,
    orders: 0,
    uniqueOrders: 0,
    uniqueBuyerHashes: [],
    revenue: 0,
    commission: 0,
    lastOrderAtUtc: 0,
  };

  const hashes = Array.isArray(existing.uniqueBuyerHashes) ? [...existing.uniqueBuyerHashes] : [];
  let uniqueOrders = Number(existing.uniqueOrders ?? existing.orders ?? 0);
  if (order.buyerIpHash) {
    if (!hashes.includes(order.buyerIpHash)) {
      uniqueOrders += 1;
      hashes.push(order.buyerIpHash);
      if (hashes.length > 500) hashes.shift();
    }
  } else {
    uniqueOrders += 1;
  }

  const totalCommission = Number(existing.commission || 0) + commission;
  const updated = {
    refCode,
    orders: Number(existing.orders || 0) + 1,
    uniqueOrders,
    uniqueBuyerHashes: hashes,
    revenue: Number(existing.revenue || 0) + price,
    commission: totalCommission,
    eligibleForCashout: totalCommission >= 100000 && uniqueOrders >= 3,
    lastOrderAtUtc: Date.now(),
  };
  await dbHsetJson('flowai:ref_stats', refCode, updated);
  return { commission, blockedSelf: false };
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
  const { commission, blockedSelf } = await recordAffiliateCommission(refCode, order);
  const resolvedPlanName = order.upgradeFromKey && order.planName ? order.planName : plan.name;

  const completedOrder = {
    ...order,
    status: 'COMPLETED',
    key,
    txId,
    verifiedBy: source,
    completedAtUtc: nowUtc,
    expiresAtUtc,
    refCode: blockedSelf ? '' : refCode,
    commission,
  };

  const keyRecord = {
    key,
    planCode: plan.code,
    planName: resolvedPlanName,
    isLifetime: plan.code === 'LIFETIME',
    isComboAll: false,
    upgradeFromKey: order.upgradeFromKey || '',
    orderCode: order.orderCode,
    txId,
    deviceModel: order.deviceModel || '',
    contact: order.contact || '',
    refCode: completedOrder.refCode,
    accountUser: order.accountUser || '',
    createdAtUtc: nowUtc,
    expiresAtUtc,
  };

  await dbHsetJson('flowai:orders_map', order.orderCode, completedOrder);
  await dbHsetJson('flowai:keys_map', key, keyRecord);

  // Auto-bind newly issued key to buyer's logged-in account
  if (order.accountUser) {
    try {
      const user = await dbHgetJson('flowai:users_map', String(order.accountUser).toLowerCase());
      if (user) {
        const keys = Array.isArray(user.keys) ? [...user.keys] : [];
        if (!keys.includes(key)) {
          keys.push(key);
          user.keys = keys;
          await dbHsetJson('flowai:users_map', user.username, user);
        }
      }
    } catch {}
  }

  try {
    const refLine = completedOrder.refCode
      ? `\n🤝 <b>Giới thiệu:</b> <code>${completedOrder.refCode}</code> (Hoa hồng 25%: <b>+${commission.toLocaleString('vi-VN')}đ</b>)`
      : (blockedSelf ? `\n🛡️ <b>Chống tự mua:</b> Đã chặn tự tính đơn cho mã <code>${refCode}</code>` : '');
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

      // Optional difference-only upgrade to LIFETIME from an active temporary FAIVIP key
      const upgradeFromKeyRaw = String(body.upgradeFromKey || '').trim().toUpperCase();
      let finalPrice = plan.price;
      let finalPlanName = plan.name;
      let upgradeFromKey = '';
      let upgradeCredit = 0;
      if (upgradeFromKeyRaw) {
        if (plan.code !== 'LIFETIME') {
          return res.status(400).json({ success: false, error: 'Nâng cấp bù chênh chỉ áp dụng lên gói Vĩnh Viễn (LIFETIME).' });
        }
        const prevRec = await dbHgetJson('flowai:keys_map', upgradeFromKeyRaw);
        if (!prevRec) {
          return res.status(400).json({ success: false, error: 'Không tìm thấy mã Key cũ để nâng cấp bù chênh.' });
        }
        if (prevRec.isLifetime || prevRec.planCode === 'LIFETIME') {
          return res.status(400).json({ success: false, error: 'Mã Key này đã là gói Vĩnh Viễn.' });
        }
        if (prevRec.expiresAtUtc && Date.now() >= Number(prevRec.expiresAtUtc)) {
          return res.status(400).json({ success: false, error: 'Mã Key cũ đã hết hạn, vui lòng mua gói mới.' });
        }
        const CREDIT_MAP = { SINGLE: 19000, PASS7D: 35000, PASS30D: 49000 };
        upgradeCredit = CREDIT_MAP[String(prevRec.planCode || '').toUpperCase()] || 0;
        if (!upgradeCredit) {
          return res.status(400).json({ success: false, error: 'Gói Key hiện tại không hỗ trợ nâng cấp bù chênh.' });
        }
        finalPrice = Math.max(10000, plan.price - upgradeCredit);
        finalPlanName = 'Nâng cấp FlowAI Master Vĩnh Viễn (Bù chênh)';
        upgradeFromKey = prevRec.key;
      }

      const contact = String(body.contact || '').trim().slice(0, 48);
      const deviceModel = String(body.deviceModel || '').replace(/[<>]/g, '').trim().slice(0, 64);
      const verifiedUser = verifyAuthUsername(req, body) || '';
      let refCode = normalizeRefCode(body.refCode || body.ref || req.query?.ref || '');
      // Block self-referral immediately at order creation
      if (verifiedUser && refCode === verifiedUser.toUpperCase()) {
        refCode = '';
      }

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
      const qrUrl = buildVietQrUrl(finalPrice, memo);
      const order = {
        orderCode,
        memo,
        planCode: plan.code,
        planName: finalPlanName,
        days: plan.days,
        price: finalPrice,
        upgradeFromKey,
        upgradeCredit,
        contact,
        deviceModel,
        refCode,
        accountUser: verifiedUser,
        buyerIpHash: hashIp(clientIp),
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
        return res.status(400).json({ success: false, error: 'Thiếu mã đơn hàng hoặc mã chuyển khoản (VD: FAI000000).' });
      }
      // Accept either FAI000000 (transfer memo) or FAIORD000000 (orderCode)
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
          isComboAll: Boolean(rec.isComboAll || rec.planCode === 'COMBO_ALL' || rec.planCode === 'ALL_IN_ONE'),
          isAllInOne: Boolean(rec.isAllInOne || rec.planCode === 'ALL_IN_ONE'),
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
      const raw = (await dbHgetJson('flowai:ref_stats', refCode)) || {
        refCode,
        orders: 0,
        uniqueOrders: 0,
        revenue: 0,
        commission: 0,
        lastOrderAtUtc: 0,
      };
      const uniqueOrders = Number(raw.uniqueOrders !== undefined ? raw.uniqueOrders : (raw.orders || 0));
      const commission = Number(raw.commission || 0);
      return res.status(200).json({
        success: true,
        commissionRate: 25,
        stat: {
          refCode: raw.refCode || refCode,
          orders: Number(raw.orders || 0),
          uniqueOrders,
          revenue: Number(raw.revenue || 0),
          commission,
          eligibleForCashout: Boolean(commission >= 100000 && uniqueOrders >= 3),
          lastOrderAtUtc: Number(raw.lastOrderAtUtc || 0),
        },
      });
    }

    return res.status(400).json({ success: false, error: 'Unsupported action' });
  } catch (err) {
    return res.status(500).json({ success: false, error: err?.message || 'Internal Server Error' });
  }
}
