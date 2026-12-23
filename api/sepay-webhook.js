import crypto from 'node:crypto';
import {
  completeOrderWithProKey,
  completeHwidChangeRequest,
  dbGetJson,
  dbSetJson,
  dbHgetAllJson,
  dbHgetJson,
  dbHsetJson,
  dbSetNx,
  handlePreflight,
  normalizeTextForMatch,
  parseBody,
  sendTelegram,
  BANK_CONFIG,
} from './_shared.js';

function safeSecretEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (!bufA.length || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method Not Allowed' });
  }

  try {
    const webhookSecret = process.env.SEPAY_WEBHOOK_SECRET || process.env.SEPAY_API_KEY || '';
    if (webhookSecret) {
      const auth = String(req.headers.authorization || req.headers['x-api-key'] || req.query?.token || '').trim();
      const cleanAuth = auth.replace(/^(Apikey|Bearer)\s+/i, '').trim();
      if (!safeSecretEqual(cleanAuth, webhookSecret) && !safeSecretEqual(auth, webhookSecret)) {
        return res.status(401).json({ success: false, error: 'Unauthorized Webhook' });
      }
    }

    const tx = await parseBody(req);
    const txId = String(tx.id || tx.referenceCode || tx.transaction_id || '');
    const transferType = String(tx.transferType || tx.type || 'in').toLowerCase();
    const amountIn = Number(tx.transferAmount || tx.amount_in || tx.amount || 0);
    const content = String(tx.content || tx.description || tx.transaction_content || '');
    const accNo = String(tx.accountNumber || tx.account_number || '').trim();

    // Verify incoming transfer
    if (!txId || (transferType && transferType !== 'in') || amountIn <= 0) {
      return res.status(200).json({ success: true, ignored: true, reason: 'Not an incoming transfer' });
    }

    // Check account number if present in webhook payload
    if (accNo && accNo !== BANK_CONFIG.accountNo) {
      return res.status(200).json({ success: true, ignored: true, reason: 'Account number mismatch' });
    }

    const claimKey = `flowly:claim_tx:${txId}`;
    const alreadyClaimed = await dbGetJson(claimKey, null);
    if (alreadyClaimed) {
      return res.status(200).json({ success: true, duplicate: true, reason: 'Transaction already claimed' });
    }

    const compactContent = normalizeTextForMatch(content).replace(/\s+/g, '');

    // 1. Query Atomic Orders Map First (New PRO orders)
    const ordersMap = (await dbHgetAllJson('flowly:orders_map')) || {};
    let target = Object.values(ordersMap).find((o) => {
      if (!o || o.status === 'COMPLETED') return false;
      const memoUpper = String(o.memo || '').toUpperCase();
      return memoUpper && compactContent.includes(memoUpper) && amountIn >= Number(o.price);
    });

    if (!target) {
      const orders = (await dbGetJson('flowly:orders', [])) || [];
      target = orders.find((o) => {
        if (!o || o.status === 'COMPLETED') return false;
        const memoUpper = String(o.memo || '').toUpperCase();
        return memoUpper && compactContent.includes(memoUpper) && amountIn >= Number(o.price);
      });
    }

    if (target) {
      const acquired = await dbSetNx(claimKey, JSON.stringify({ txId, type: 'ORDER', orderCode: target.orderCode, amountIn, time: Date.now() }), 86400 * 30);
      if (!acquired) {
        return res.status(200).json({ success: true, duplicate: true, reason: 'Transaction already claimed' });
      }
      const completed = await completeOrderWithProKey(target, txId, 'SEPAY_WEBHOOK_VERIFIED');
      return res.status(200).json({
        success: true,
        matched: true,
        type: 'ORDER',
        autoApproved: true,
        orderCode: completed.orderCode,
        key: completed.key,
        hwid: completed.hwid,
      });
    }

    // 2. Check Paid HWID Migration Requests (flowly:hwid_change_requests - 5.000đ)
    const changeReqs = (await dbGetJson('flowly:hwid_change_requests', [])) || [];
    const targetChange = changeReqs.find((r) => {
      if (!r || r.status === 'COMPLETED') return false;
      const memoUpper = String(r.memo || '').toUpperCase();
      return memoUpper && compactContent.includes(memoUpper) && amountIn >= Number(r.price || 5000);
    });

    if (targetChange) {
      const acquired = await dbSetNx(claimKey, JSON.stringify({ txId, type: 'HWID_CHANGE', orderCode: targetChange.orderCode, amountIn, time: Date.now() }), 86400 * 30);
      if (!acquired) {
        return res.status(200).json({ success: true, duplicate: true, reason: 'Transaction already claimed' });
      }
      const completedChange = await completeHwidChangeRequest(targetChange, txId, 'SEPAY_WEBHOOK_VERIFIED');
      return res.status(200).json({
        success: true,
        matched: true,
        type: 'HWID_CHANGE',
        autoApproved: !completedChange.error,
        orderCode: completedChange.orderCode,
        newKey: completedChange.newKey || null,
        newHwid: completedChange.newHwid || null,
        error: completedChange.error || undefined,
      });
    }

    // 3. Check FlowAI WebADB Orders (flowai:orders_map - memo FAIxxxxxx)
    const aiOrdersMap = (await dbHgetAllJson('flowai:orders_map')) || {};
    const targetAi = Object.values(aiOrdersMap).find((o) => {
      if (!o || o.status === 'COMPLETED') return false;
      const memoUpper = String(o.memo || '').toUpperCase();
      return memoUpper && compactContent.includes(memoUpper) && amountIn >= Number(o.price || 19000);
    });
    if (targetAi) {
      const acquired = await dbSetNx(`flowai:claim_tx:${txId}`, JSON.stringify({ orderCode: targetAi.orderCode, claimedAtUtc: Date.now() }), 86400 * 30);
      if (acquired) {
        const nowUtc = Date.now();
        const seg = () => crypto.randomBytes(2).toString('hex').toUpperCase();
        const key = `FAIVIP-${seg()}-${seg()}-${seg()}`;
        const expiresAtUtc = nowUtc + Number(targetAi.days || 1) * 86400 * 1000;
        const refCode = String(targetAi.refCode || '').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '');
        const validRef = refCode.length >= 3 && refCode.length <= 24;
        const buyerUser = String(targetAi.accountUser || '').trim().toUpperCase();
        let commission = 0;
        let blockedSelf = false;
        if (validRef) {
          const refUser = await dbHgetJson('flowai:users_map', refCode.toLowerCase());
          if (
            (buyerUser && buyerUser === refCode) ||
            (refUser && targetAi.buyerIpHash && refUser.regIpHash && refUser.regIpHash === targetAi.buyerIpHash)
          ) {
            blockedSelf = true;
          } else {
            const price = Number(targetAi.price || 0);
            commission = Math.round(price * 0.25);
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
            if (targetAi.buyerIpHash) {
              if (!hashes.includes(targetAi.buyerIpHash)) {
                uniqueOrders += 1;
                hashes.push(targetAi.buyerIpHash);
                if (hashes.length > 500) hashes.shift();
              }
            } else {
              uniqueOrders += 1;
            }
            const totalCommission = Number(existing.commission || 0) + commission;
            await dbHsetJson('flowai:ref_stats', refCode, {
              refCode,
              orders: Number(existing.orders || 0) + 1,
              uniqueOrders,
              uniqueBuyerHashes: hashes,
              revenue: Number(existing.revenue || 0) + price,
              commission: totalCommission,
              eligibleForCashout: totalCommission >= 100000 && uniqueOrders >= 3,
              lastOrderAtUtc: nowUtc,
            });
          }
        }
        const effectiveRef = validRef && !blockedSelf ? refCode : '';
        const doneAi = {
          ...targetAi,
          status: 'COMPLETED',
          key,
          txId,
          verifiedBy: 'SEPAY_WEBHOOK',
          completedAtUtc: nowUtc,
          expiresAtUtc,
          refCode: effectiveRef,
          commission,
        };
        await dbHsetJson('flowai:orders_map', targetAi.orderCode, doneAi);
        await dbHsetJson('flowai:keys_map', key, {
          key,
          planCode: targetAi.planCode,
          planName: targetAi.planName,
          isLifetime: ['LIFETIME', 'COMBO_ALL', 'ALL_IN_ONE'].includes(targetAi.planCode),
          isComboAll: ['COMBO_ALL', 'ALL_IN_ONE'].includes(targetAi.planCode),
          isAllInOne: targetAi.planCode === 'ALL_IN_ONE',
          orderCode: targetAi.orderCode,
          txId,
          deviceModel: targetAi.deviceModel || '',
          contact: targetAi.contact || '',
          refCode: effectiveRef,
          accountUser: targetAi.accountUser || '',
          createdAtUtc: nowUtc,
          expiresAtUtc,
        });
        // All-in-One 199K also unlocks FlowFruit VIP Keyless Lifetime with the exact same key
        if (targetAi.planCode === 'ALL_IN_ONE') {
          await dbHsetJson('flowfruit:keys_map', key, {
            key,
            planCode: 'ALL_IN_ONE',
            planName: 'All-in-One Vĩnh Viễn (FlowAI + 6 App + FlowFruit VIP)',
            isLifetime: true,
            isAllInOne: true,
            orderCode: targetAi.orderCode,
            txId,
            contact: targetAi.contact || '',
            createdAtUtc: nowUtc,
            expiresAtUtc,
          });
        }
        // Auto-bind newly issued key to buyer's logged-in account
        if (targetAi.accountUser) {
          try {
            const user = await dbHgetJson('flowai:users_map', String(targetAi.accountUser).toLowerCase());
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
          const refLine = effectiveRef
            ? `\n🤝 <b>Giới thiệu:</b> <code>${effectiveRef}</code> (Hoa hồng 25%: <b>+${commission.toLocaleString('vi-VN')}đ</b>)`
            : (blockedSelf ? `\n🛡️ <b>Chống tự mua:</b> Đã chặn tự tính đơn cho mã <code>${refCode}</code>` : '');
          await sendTelegram(
            `🤖 <b>[FLOWAI WEBADB — WEBHOOK DUYỆT TỨC THÌ]</b>\n\n` +
            `📦 <b>Mã đơn:</b> <code>${targetAi.orderCode}</code>\n` +
            `💎 <b>Gói:</b> ${targetAi.planName}\n` +
            `💰 <b>Số tiền:</b> <b>${Number(targetAi.price).toLocaleString('vi-VN')}đ</b>\n` +
            `🔑 <b>Mã FlowAI:</b> <code>${key}</code>${refLine}`
          );
        } catch {}
        return res.status(200).json({ success: true, matched: true, type: 'FLOWAI_ORDER', autoApproved: true, orderCode: targetAi.orderCode, key });
      }
    }

    // 4. Check FlowFruit VIP Orders (flowfruit:orders_map - memo FFRxxxxxx)
    const ffOrdersMap = (await dbHgetAllJson('flowfruit:orders_map')) || {};
    const targetFf = Object.values(ffOrdersMap).find((o) => {
      if (!o || o.status === 'COMPLETED') return false;
      const memoUpper = String(o.memo || '').toUpperCase();
      return memoUpper && compactContent.includes(memoUpper) && amountIn >= Number(o.price || 15000);
    });
    if (targetFf) {
      const acquiredFf = await dbSetNx(`flowfruit:claim_tx:${txId}`, JSON.stringify({ orderCode: targetFf.orderCode, claimedAtUtc: Date.now() }), 86400 * 30);
      if (acquiredFf) {
        const nowUtc = Date.now();
        const seg = () => crypto.randomBytes(2).toString('hex').toUpperCase();
        const ffKey = `FFVIP-${seg()}-${seg()}-${seg()}`;
        const days = targetFf.planCode === 'LIFETIME' ? 36500 : (targetFf.planCode === 'MONTH' ? 30 : 7);
        const expiresAtUtc = nowUtc + days * 86400 * 1000;
        const doneFf = {
          ...targetFf,
          status: 'COMPLETED',
          key: ffKey,
          txId,
          verifiedBy: 'SEPAY_WEBHOOK',
          completedAtUtc: nowUtc,
          expiresAtUtc,
        };
        await dbHsetJson('flowfruit:orders_map', targetFf.orderCode, doneFf);
        await dbHsetJson('flowfruit:keys_map', ffKey, {
          key: ffKey,
          planCode: targetFf.planCode,
          planName: targetFf.planName,
          isLifetime: targetFf.planCode === 'LIFETIME',
          orderCode: targetFf.orderCode,
          txId,
          contact: targetFf.contact || '',
          createdAtUtc: nowUtc,
          expiresAtUtc,
        });
        try {
          await sendTelegram(
            `✅ <b>[FLOWFRUIT VIP — WEBHOOK DUYỆT TỨC THÌ]</b>\n\n` +
            `📦 <b>Mã đơn:</b> <code>${targetFf.orderCode}</code>\n` +
            `💎 <b>Gói:</b> ${targetFf.planName}\n` +
            `💰 <b>Số tiền:</b> <b>${Number(targetFf.price).toLocaleString('vi-VN')}đ</b>\n` +
            `🔑 <b>VIP Key:</b> <code>${ffKey}</code>\n` +
            `🧾 <b>Mã GD SePay:</b> <code>${txId}</code>`
          );
        } catch {}
        return res.status(200).json({ success: true, matched: true, type: 'FLOWFRUIT_ORDER', autoApproved: true, orderCode: targetFf.orderCode, key: ffKey });
      }
    }

    // Do NOT claim txId when unmatched so retries or delayed order creation still work
    return res.status(200).json({ success: true, matched: false, reason: 'No matching pending order or HWID migration request found' });
  } catch (e) {
    return res.status(500).json({ success: false, error: e.message });
  }
}
