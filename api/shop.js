import {activePlans, transfers} from './_policy.js';
import crypto from 'crypto';
import {
  APPS,
  BANK_CONFIG,
  PLANS,
  SINGLE_PLANS,
  buildVietQrUrl,
  checkRateLimit,
  completeOrderWithProKey,
  getLifetimePricingTier,
  dbGetJson,
  dbSetJson,
  dbHgetJson,
  dbHsetJson,
  dbHgetAllJson,
  dbSetNx,
  getBackendStatus,
  getClientIp,
  handlePreflight,
  makePaymentMemo,
  normalizeAppId,
  normalizeHwid,
  normalizeTextForMatch,
  parseBody,
  sendTelegram,
  signProKey,
  sanitizeKeyInput,
} from './_shared.js';

function memoMatchesTransaction(contentRaw, orderMemo) {
  const norm = normalizeTextForMatch(contentRaw);
  const compact = norm.replace(/\s+/g, '');
  const memoUpper = String(orderMemo || '').toUpperCase();
  if (!memoUpper) return false;
  return compact.includes(memoUpper);
}

const PRO_UPGRADE_CREDIT = {
  '3D': 12000,
  '7D': 24000,
  '30D': 100000,
  '90D': 235000,
};

async function findActiveProUpgradeCredit(hwid) {
  const cleanHwid = normalizeHwid(hwid);
  if (!cleanHwid || cleanHwid.length < 4) return null;
  const nowUtc = Date.now();
  const revoked = (await dbGetJson('flowly:revoked_keys', [])) || [];
  const revokedSet = new Set(Array.isArray(revoked) ? revoked : []);
  let best = null;

  const consider = (planCodeRaw, planNameRaw, expiresAtUtcRaw, isLifeRaw, keyRaw) => {
    if (keyRaw && revokedSet.has(keyRaw)) return;
    const pc = String(planCodeRaw || '').trim().toUpperCase();
    if (isLifeRaw || pc === 'LIFE') return;
    const credit = PRO_UPGRADE_CREDIT[pc] || 0;
    if (!credit) return;
    const exp = Number(expiresAtUtcRaw || 0);
    if (!exp || exp <= nowUtc) return;
    if (!best || credit > best.credit) {
      best = {
        currentPlanCode: pc,
        currentPlanName: planNameRaw || (PLANS[pc]?.name || pc),
        credit,
        expiresAtUtc: exp,
      };
    }
  };

  const issuedMap = (await dbHgetAllJson('flowly:issued_keys_map')) || {};
  for (const rec of Object.values(issuedMap)) {
    if (!rec) continue;
    if (normalizeHwid(rec.hwid) === cleanHwid) {
      consider(rec.planCode, rec.planName, rec.expiresAtUtc, rec.isLifetime, rec.key);
    }
  }

  const ordersMap = (await dbHgetAllJson('flowly:orders_map')) || {};
  for (const ord of Object.values(ordersMap)) {
    if (!ord || ord.status !== 'COMPLETED') continue;
    if (normalizeHwid(ord.hwid) === cleanHwid) {
      consider(ord.planCode, ord.planName, ord.expiresAtUtc, ord.planCode === 'LIFE', ord.key);
    }
  }

  return best;
}

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;

  try {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const action = String(req.query?.action || body.action || 'status').trim().toLowerCase();
    const backendStatus = getBackendStatus();
    const serverNowUtc = Date.now();

    if (action === 'pricing') {
      const pricing = await getLifetimePricingTier();
      return res.status(200).json({
        success: true,
        pricing,
        plans: Object.fromEntries(activePlans.map(k=>[k, PLANS[k]])),
        singlePlans: {},
        bank: BANK_CONFIG,
        serverNowUtc,
        ...backendStatus,
      });
    }

    if (action === 'status') {
      return res.status(200).json({
        success: true,
        bank: BANK_CONFIG,
        plans: Object.fromEntries(activePlans.map(k=>[k, PLANS[k]])),
        singlePlans: {},
        apps: Object.values(APPS).map((a) => ({ id: a.id, name: a.name, prefix: a.prefix })),
        ...backendStatus,
      });
    }

    if (action === 'upgrade_quote') {
      const hwid = normalizeHwid(req.query?.hwid || body.hwid || '');
      if (!hwid || hwid.length < 4) {
        return res.status(200).json({ success: true, eligible: false, credit: 0, discountedPrices: {} });
      }
      const active = await findActiveProUpgradeCredit(hwid);
      if (!active) {
        return res.status(200).json({ success: true, eligible: false, credit: 0, discountedPrices: {} });
      }
      const discountedPrices = {};
      for (const pc of activePlans) {
        const p = PLANS[pc];
        if (p && p.price > active.credit) {
          discountedPrices[pc] = Math.max(10000, p.price - active.credit);
        }
      }
      return res.status(200).json({
        success: true,
        eligible: Object.keys(discountedPrices).length > 0,
        ...active,
        discountedPrices,
      });
    }

    if (action === 'create_order') {
      const clientIp = getClientIp(req);
      const rlOrd = await checkRateLimit(`shop_ord:${clientIp}`, 12, 600);
      if (!rlOrd.allowed) {
        return res.status(429).json({ success: false, error: `Tạo đơn quá nhanh! Vui lòng thử lại sau ${rlOrd.retryAfterSec}s.` });
      }
      const rawRequestedApp = String(body.appId || body.app || 'all').trim().toLowerCase();
      const appId = normalizeAppId(rawRequestedApp);
      if (appId !== 'all') return res.status(400).json({success:false,error:'Shop hiện bán combo 4 app. Vui lòng tải lại trang để xem quyền lợi.'});
      const hwid = normalizeHwid(body.hwid);
      const planCode = String(body.planCode || body.plan || '7D').trim().toUpperCase();
      const rawPhone = String(body.phone || '').trim().slice(0, 32);
      const phone = rawPhone || 'Không cung cấp';
      const isComboAll = appId === 'all';
      const selectedPlan = isComboAll ? PLANS[planCode] : (SINGLE_PLANS[planCode] || PLANS[planCode]);

      if (!selectedPlan || !activePlans.includes(planCode)) {
        return res.status(400).json({ success: false, error: 'Gói thời hạn không hợp lệ' });
      }
      if (!hwid || hwid.length < 4) {
        return res.status(400).json({ success: false, error: 'Vui lòng nhập Mã Thiết Bị (HWID) hợp lệ' });
      }

      let finalPrice = selectedPlan.price;
      let upgradeCredit = 0;
      let upgradeFromPlan = '';
      if (body.applyUpgradeCredit !== false) {
        const activeUp = await findActiveProUpgradeCredit(hwid);
        if (activeUp && activeUp.credit > 0 && activeUp.credit < selectedPlan.price) {
          upgradeCredit = activeUp.credit;
          upgradeFromPlan = activeUp.currentPlanCode;
          finalPrice = Math.max(10000, selectedPlan.price - upgradeCredit);
        }
      }

      let num6, orderCode;
      for (let attempt=0; attempt<6; attempt++) {
        const digits = String(crypto.randomInt(100000,1000000));
        const code = 'ORD'+digits;
        if (await dbHgetJson('flowly:orders_map',code)) continue;
        if (!await dbSetNx('flowly:reserve_order:'+code, '1', 86400)) continue;
        num6=digits;
        orderCode=code;
        break;
      }
      if (!orderCode) return res.status(503).json({success:false,error:'Chưa cấp được mã đơn, vui lòng thử lại.'});
      const memo = makePaymentMemo(num6);
      const qrUrl = buildVietQrUrl(finalPrice, memo);
      const nowUtc = Date.now();

      const finalAppId = isComboAll ? 'all' : appId;
      const singleAppTitle = APPS[finalAppId]?.name || finalAppId;
      const appDisplayName = isComboAll
        ? 'Combo All-Access Full 4 App (FlowZ, FlowOptimize, FlowS, FlowMax)'
        : `${singleAppTitle} (Gói Lẻ Đơn App)`;
      const priceTagK = `${Math.round(finalPrice / 1000)}K`;
      const planTitle = isComboAll
        ? `${selectedPlan.name} (${priceTagK})`
        : `${selectedPlan.name} • ${singleAppTitle} (${priceTagK})`;

      const order = {
        orderCode,
        memo,
        appId: finalAppId,
        appName: appDisplayName,
        hwid,
        planCode,
        planName: upgradeCredit > 0 ? `${planTitle} (Bù chênh -${Math.round(upgradeCredit / 1000)}K)` : planTitle,
        price: finalPrice,
        upgradeCredit,
        upgradeFromPlan,
        phone,
        allApps: isComboAll,
        method: 'VIETQR_TPB',
        qrUrl,
        status: 'PENDING',
        key: null,
        createdAtUtc: nowUtc,
        createdAt: new Date(nowUtc).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
      };

      // 1. Atomic write to orders map
      if (!await dbHsetJson('flowly:orders_map', order.orderCode, order)) {
        return res.status(503).json({success:false,error:'Chưa lưu được đơn. Vui lòng thử lại.'});
      }
      const orders = (await dbGetJson('flowly:orders', [])) || [];
      orders.unshift(order);
      await dbSetJson('flowly:orders', orders.slice(0, 500));

      const tgTitle = `🔔 [FLOW SHOP] ĐƠN HÀNG MỚI (${planTitle})`;
      const tgAppName = isComboAll ? 'Combo Full 4 App: FlowZ + FlowOptimize + FlowS + FlowMax' : `${singleAppTitle} (Đơn App)`;
      const tgPlanName = planTitle;

      await sendTelegram(
        `<b>${tgTitle}</b>

` +
        `📦 <b>Mã đơn:</b> <code>${orderCode}</code>
` +
        `💬 <b>Nội dung CK:</b> <code>${memo}</code>
` +
        `💰 <b>Số tiền:</b> <b>${finalPrice.toLocaleString('vi-VN')}đ</b>${upgradeCredit > 0 ? ` <i>(Đã trừ ${upgradeCredit.toLocaleString('vi-VN')}đ từ gói ${upgradeFromPlan})</i>` : ''}
` +
        `💎 <b>Gói:</b> ${tgPlanName}
` +
        `📱 <b>App:</b> ${tgAppName}
` +
        `🆔 <b>HWID:</b> <code>${hwid}</code>\n` +
        `👤 <b>SĐT/Zalo:</b> <code>${phone}</code>\n\n` +
        `🏦 <i>Chờ tiền thực về 10006503497 TPBANK trước khi cấp Key!</i>`
      );

      return res.status(200).json({
        success: true,
        order,
        bank: BANK_CONFIG,
        ...backendStatus,
      });
    }

    if (action === 'check_order') {
      const rawCode = String(req.query?.orderCode || body.orderCode || '').trim().toUpperCase();
      if (!rawCode) {
        return res.status(400).json({ success: false, error: 'Thiếu orderCode' });
      }

      // Accept either ORDxxxxxx or FLOWxxxxxx (payment memo)
      let ordersMapCache = null;
      let ordersListCache = null;
      let order = await dbHgetJson('flowly:orders_map', rawCode);
      if (!order && rawCode.startsWith('FLOW')) {
        order = await dbHgetJson('flowly:orders_map', 'ORD' + rawCode.slice(4));
      }
      if (!order) {
        ordersMapCache = (await dbHgetAllJson('flowly:orders_map')) || {};
        ordersListCache = (await dbGetJson('flowly:orders', [])) || [];
        order = Object.values(ordersMapCache).find(
          (o) => o && (String(o.orderCode || '').toUpperCase() === rawCode || String(o.memo || '').toUpperCase() === rawCode)
        );
        if (!order) {
          order = ordersListCache.find(
            (o) => o && (String(o.orderCode || '').toUpperCase() === rawCode || String(o.memo || '').toUpperCase() === rawCode)
          );
        }
      }
      if (!order) {
        return res.status(404).json({ success: false, error: 'Không tìm thấy đơn hàng' });
      }

      if (order.status !== 'PENDING' && !(order.status === 'COMPLETED' && order.key)) {
        return res.status(409).json({success:false,error:'Đơn không còn chờ thanh toán'});
      }
      if (order.status === 'COMPLETED' && order.key) {
        return res.status(200).json({ success: true, paid: true, order, ...backendStatus });
      }

      // Real bank verification via SePay API ONLY if SEPAY_API_KEY is configured
      const sepayApiKey = process.env.SEPAY_API_KEY || process.env.SEPAY_WEBHOOK_SECRET || '';
      let sepayErrMsg = '';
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
              return (
                txId &&
                amountIn >= Number(order.price) &&
                memoMatchesTransaction(content, order.memo)
              );
            });

            if (matched) {
              const txId = String(matched.id);
              // Atomic claim via SETNX
              const acquired = await dbSetNx(`flowly:claim_tx:${txId}`, JSON.stringify({ orderCode: order.orderCode, claimedAtUtc: Date.now() }), 86400 * 30);
              if (acquired) {
                order = await completeOrderWithProKey(order, txId, 'SEPAY_POLL_VERIFIED');
                return res.status(200).json({
                  success: true,
                  paid: true,
                  order,
                  ...backendStatus,
                });
              }
              // Webhook may have claimed txId milliseconds earlier; wait briefly & re-read completed order
              await new Promise((r) => setTimeout(r, 300));
              let latestOrder = await dbHgetJson('flowly:orders_map', order.orderCode);
              if (!latestOrder || latestOrder.status !== 'COMPLETED' || !latestOrder.key) {
                const latestOrders = (await dbGetJson('flowly:orders', [])) || [];
                const foundLatest = latestOrders.find((o) => o && o.orderCode === order.orderCode);
                if (foundLatest && foundLatest.status === 'COMPLETED' && foundLatest.key) {
                  latestOrder = foundLatest;
                }
              }
              if (latestOrder && latestOrder.orderCode === order.orderCode && latestOrder.status === 'COMPLETED' && latestOrder.key) {
                return res.status(200).json({
                  success: true,
                  paid: true,
                  order: latestOrder,
                  ...backendStatus,
                });
              }
            }
          }
        } catch (err) {
          sepayErrMsg = err.message || '';
        }
      }

      if (sepayErrMsg) {
        return res.status(200).json({
          success: true,
          paid: false,
          order,
          sepayError: sepayErrMsg,
          message: 'Đang kiểm tra giao dịch TPBank, vui lòng đợi thêm giây lát...',
          ...backendStatus,
        });
      }

      return res.status(200).json({
        success: true,
        paid: false,
        order,
        message: sepayApiKey
          ? `Chưa thấy giao dịch ${Number(order.price).toLocaleString('vi-VN')}đ kèm nội dung "${order.memo}" về TPBank. Vui lòng chuyển khoản đúng QR rồi bấm kiểm tra lại.`
          : 'Đơn đang chờ xác nhận biến động số dư TPBank (Chưa gắn SEPAY_API_KEY trên Vercel — Admin sẽ duyệt tay ngay khi thấy tiền về).',
        ...backendStatus,
      });
    }

    if (action === 'support_message') {
      const orderCode = String(body.orderCode || '').trim().toUpperCase();
      const hwid = normalizeHwid(body.hwid);
      const phone = String(body.phone || '').trim();
      const message = String(body.message || '').trim().slice(0, 500);
      if (!message) {
        return res.status(400).json({ success: false, error: 'Vui lòng nhập nội dung cần hỗ trợ' });
      }

      await sendTelegram(
        `💬 <b>[HỖ TRỢ THANH TOÁN & KEY PRO]</b>\n\n` +
        `📦 <b>Mã đơn:</b> <code>${orderCode || 'CHƯA_CÓ'}</code>\n` +
        `🆔 <b>HWID:</b> <code>${hwid || 'N/A'}</code>\n` +
        `📞 <b>SĐT/Zalo:</b> <code>${phone || 'N/A'}</code>\n` +
        `📩 <b>Tin nhắn khách gửi:</b>\n"<i>${message}</i>"\n\n` +
        `👉 <i>Bấm để trò chuyện hỗ trợ khách ngay:</i> <a href="https://t.me/zslowcuong">@zslowcuong</a>`
      );
      return res.status(200).json({
        success: true,
        message: 'Đã gửi tin nhắn đến Admin! Admin sẽ phản hồi hỗ trợ bạn ngay qua Telegram / Zalo.'
      });
    }

    if (action === 'change_hwid') {
      const keyInput = sanitizeKeyInput(body.key || '');
      const newHwidInput = normalizeHwid(body.newHwid);
      if (!keyInput || !newHwidInput) {
        return res.status(400).json({ success: false, error: 'Vui lòng nhập Mã Key và HWID mới' });
      }
      const orders = (await dbGetJson('flowly:orders', [])) || [];
      const issuedKeys = (await dbGetJson('flowly:issued_keys', [])) || [];

      let targetOrder = orders.find((o) =>
        String(o.key || '').toUpperCase() === keyInput ||
        String(o.oldKey || '').toUpperCase() === keyInput ||
        (Array.isArray(o.oldKeys) && o.oldKeys.some((ok) => String(ok || '').toUpperCase() === keyInput))
      );
      let targetKeyRec = issuedKeys.find((k) =>
        String(k.key || '').toUpperCase() === keyInput ||
        String(k.oldKey || '').toUpperCase() === keyInput ||
        (Array.isArray(k.oldKeys) && k.oldKeys.some((ok) => String(ok || '').toUpperCase() === keyInput))
      );

      if (!targetOrder && !targetKeyRec) {
        return res.status(404).json({ success: false, error: 'Không tìm thấy thông tin Key này trên hệ thống!' });
      }

      const currentKey = String(targetKeyRec?.key || targetOrder?.key || keyInput).toUpperCase();
      const currentHwid = targetKeyRec?.hwid || targetOrder?.hwid || '';
      const planCode = targetKeyRec?.planCode || targetOrder?.planCode || 'LIFE';
      const appId = normalizeAppId(targetKeyRec?.appId || targetOrder?.appId || 'all') || 'all';
      let changeCount = Math.max(
        Number(targetOrder?.changeHwidCount || 0),
        Number(targetOrder?.hwidChanges || 0),
        Number(targetKeyRec?.changeHwidCount || 0),
        Number(targetKeyRec?.hwidChanges || 0)
      );

      const policy = transfers({appId,planCode,hwidChanges:changeCount,key:currentKey,
        allApps:targetOrder?.allApps || targetKeyRec?.allApps,
        noHwidChange:targetKeyRec?.noHwidChange || targetOrder?.noHwidChange, source:targetKeyRec?.source});
      if (currentHwid === newHwidInput) {
        return res.status(200).json({
          success: true,
          alreadyMigrated: true,
          newKey: currentKey,
          oldKey: keyInput,
          newHwid: newHwidInput,
          changeCount,
          remainingFree: policy.remainingFree,
          message: `Thiết bị ${newHwidInput} đã được gắn sẵn bản quyền PRO rồi! Mã Key hiện tại của bạn: ${currentKey}`
        });
      }

      const maxFreeChanges = policy.maxFreeChanges;
      const lastChangedUtc = Math.max(
        Number(targetOrder?.lastChangedAtUtc || 0),
        Number(targetKeyRec?.lastChangedAtUtc || 0)
      );
      const cooldownMs = 30 * 86400 * 1000;
      if (lastChangedUtc > 0 && (Date.now() - lastChangedUtc) < cooldownMs) {
        const waitDays = Math.max(1, Math.ceil((cooldownMs - (Date.now() - lastChangedUtc)) / 86400000));
        return res.status(429).json({
          success: false,
          cooldown: true,
          waitDays,
          message: `Key này vừa mới chuyển thiết bị gần đây! Để chống dùng chung nhiều máy, mỗi lần tự đổi máy cách nhau tối thiểu 30 ngày (còn ${waitDays} ngày nữa, hoặc nhắn Admin Telegram @zslowcuong nếu máy hỏng đột xuất).`
        });
      }

      if (changeCount >= maxFreeChanges) {
        return res.status(400).json({
          success: false,
          needFee: true,
          changeCount,
          maxFreeChanges,
          fee: 5000,
          message: maxFreeChanges === 0
            ? 'Gói ngắn hạn (1–3 ngày) gắn cố định trên 1 thiết bị, không hỗ trợ tự chuyển máy. Hãy nâng cấp gói Tháng / Vĩnh Viễn để được tặng lượt đổi máy miễn phí!'
            : `Bạn đã sử dụng hết ${maxFreeChanges} lần đổi thiết bị miễn phí (${changeCount}/${maxFreeChanges}). Phí đổi máy từ lượt tiếp theo là 5.000đ/lượt. Vui lòng liên hệ Admin Telegram @zslowcuong để được hỗ trợ chuyển máy nhanh chóng!`
        });
      }

      // Free transfer (strictly unbind old device + revoke old key to prevent multi-device key sharing)
      changeCount += 1;
      const nonce4 = crypto.randomBytes(2).toString('hex').toUpperCase();
      const newKey = signProKey(appId, newHwidInput, planCode, nonce4);

      if (currentKey && currentKey !== newKey) {
        const revList = (await dbGetJson('flowly:revoked_keys', [])) || [];
        if (!revList.includes(currentKey)) {
          revList.push(currentKey);
          await dbSetJson('flowly:revoked_keys', revList);
        }
      }

      if (targetOrder) {
        targetOrder.oldHwid = currentHwid;
        targetOrder.oldKey = currentKey;
        if (!Array.isArray(targetOrder.transferredFromHwids)) targetOrder.transferredFromHwids = [];
        if (currentHwid && !targetOrder.transferredFromHwids.includes(currentHwid)) targetOrder.transferredFromHwids.push(currentHwid);
        targetOrder.hwids = [newHwidInput];
        targetOrder.widevineHash = '';
        targetOrder.widevineHashes = [];
        if (!Array.isArray(targetOrder.oldKeys)) targetOrder.oldKeys = [];
        if (currentKey && !targetOrder.oldKeys.includes(currentKey)) targetOrder.oldKeys.push(currentKey);
        if (keyInput && !targetOrder.oldKeys.includes(keyInput)) targetOrder.oldKeys.push(keyInput);
        targetOrder.hwid = newHwidInput;
        targetOrder.key = newKey;
        targetOrder.changeHwidCount = changeCount;
        targetOrder.hwidChanges = changeCount;
        targetOrder.lastChangedAtUtc = Date.now();
        await dbSetJson('flowly:orders', orders);
        if (targetOrder.orderCode) await dbHsetJson('flowly:orders_map', targetOrder.orderCode, targetOrder);
      }
      if (targetKeyRec) {
        targetKeyRec.oldHwid = currentHwid;
        targetKeyRec.oldKey = currentKey;
        if (!Array.isArray(targetKeyRec.transferredFromHwids)) targetKeyRec.transferredFromHwids = [];
        if (currentHwid && !targetKeyRec.transferredFromHwids.includes(currentHwid)) targetKeyRec.transferredFromHwids.push(currentHwid);
        targetKeyRec.hwids = [newHwidInput];
        targetKeyRec.widevineHash = '';
        targetKeyRec.widevineHashes = [];
        if (!Array.isArray(targetKeyRec.oldKeys)) targetKeyRec.oldKeys = [];
        if (currentKey && !targetKeyRec.oldKeys.includes(currentKey)) targetKeyRec.oldKeys.push(currentKey);
        if (keyInput && !targetKeyRec.oldKeys.includes(keyInput)) targetKeyRec.oldKeys.push(keyInput);
        targetKeyRec.hwid = newHwidInput;
        targetKeyRec.key = newKey;
        targetKeyRec.changeHwidCount = changeCount;
        targetKeyRec.hwidChanges = changeCount;
        targetKeyRec.lastChangedAtUtc = Date.now();
        await dbSetJson('flowly:issued_keys', issuedKeys);
        await dbHsetJson('flowly:keys_map', newKey, targetKeyRec);
        if (currentKey) await dbHsetJson('flowly:keys_map', currentKey, targetKeyRec);
      }

      await sendTelegram(
        `🔄 <b>[ĐỔI THIẾT BỊ MIỄN PHÍ (${changeCount}/${maxFreeChanges})]</b>\n\n` +
        `📦 <b>Gói:</b> ${planCode}\n` +
        `📱 <b>HWID cũ:</b> <code>${currentHwid}</code>\n` +
        `📲 <b>HWID mới:</b> <code>${newHwidInput}</code>\n` +
        `🔑 <b>Key mới:</b> <code>${newKey}</code>\n` +
        `🎁 <b>Số lần đổi miễn phí còn lại:</b> ${Math.max(0, maxFreeChanges - changeCount)} lần`
      );

      return res.status(200).json({
        success: true,
        newKey,
        oldKey: keyInput,
        newHwid: newHwidInput,
        changeCount,
        maxFreeChanges,
        remainingFree: Math.max(0, maxFreeChanges - changeCount),
        message: `Đổi thiết bị thành công! Key mới của bạn: ${newKey}. Bạn còn ${Math.max(0, maxFreeChanges - changeCount)} lần đổi máy miễn phí.`
      });
    }

    if (action === 'notify_paid') {
      const orderCode = String(body.orderCode || '').trim().toUpperCase();
      const appName = String(body.appName || 'Flowly').trim();
      const phone = String(body.phone || '').trim();
      const hwid = normalizeHwid(body.hwid);
      const plan = String(body.plan || '').trim();
      const price = Number(body.price || 0);

      await sendTelegram(
        `📢 <b>[KHÁCH BÁO ĐÃ CHUYỂN KHOẢN]</b>\n\n` +
        `📱 <b>App:</b> ${appName}\n` +
        `📦 <b>Mã đơn / CK:</b> <code>${orderCode}</code>\n` +
        `💎 <b>Gói:</b> ${plan} (<b>${price.toLocaleString('vi-VN')}đ</b>)\n` +
        `🆔 <b>HWID:</b> <code>${hwid}</code>\n` +
        `📞 <b>SĐT/Zalo:</b> <code>${phone}</code>\n\n` +
        `👉 <i>Admin kiểm tra TPBank và bấm Duyệt Đơn trên Dashboard!</i>`
      );
      return res.status(200).json({ success: true });
    }

    if (action === 'lookup') {
      const q = String(req.query?.q || body.q || '').trim().toUpperCase();
      if (!q || q.length < 4) {
        return res.status(400).json({ success: false, error: 'Nhập Mã Đơn, Nội dung CK, HWID hoặc SĐT (>= 4 ký tự)' });
      }
      const ordersMap = (await dbHgetAllJson('flowly:orders_map')) || {};
      const ordersList = (await dbGetJson('flowly:orders', [])) || [];
      const mergedMap = new Map();
      for (const o of ordersList) {
        if (o && o.orderCode) mergedMap.set(o.orderCode, o);
      }
      for (const o of Object.values(ordersMap)) {
        if (!o || !o.orderCode) continue;
        const prev = mergedMap.get(o.orderCode);
        if (!prev || (o.status === 'COMPLETED' && o.key)) {
          mergedMap.set(o.orderCode, o);
        }
      }
      const matches = Array.from(mergedMap.values())
        .filter((o) =>
          String(o.orderCode || '').toUpperCase() === q ||
          String(o.memo || '').toUpperCase() === q ||
          String(o.key || '').toUpperCase() === q ||
          String(o.oldKey || '').toUpperCase() === q ||
          (Array.isArray(o.oldKeys) && o.oldKeys.some((ok) => String(ok).toUpperCase() === q)) ||
          String(o.hwid || '').toUpperCase() === q ||
          String(o.oldHwid || '').toUpperCase() === q ||
          (Array.isArray(o.hwids) && o.hwids.some((h) => String(h).toUpperCase() === q)) ||
          String(o.phone || '').toUpperCase() === q
        )
        .sort((a, b) => {
          const aDone = a.status === 'COMPLETED' && a.key ? 1 : 0;
          const bDone = b.status === 'COMPLETED' && b.key ? 1 : 0;
          if (aDone !== bDone) return bDone - aDone;
          return Number(b.createdAtUtc || 0) - Number(a.createdAtUtc || 0);
        })
        .slice(0, 15);
      return res.status(200).json({ success: true, orders: matches, ...backendStatus });
    }

    return res.status(400).json({ success: false, error: 'UNKNOWN_ACTION' });
  } catch (e) {
    return res.status(500).json({ success: false, error: e.message });
  }
}

