import {transfers} from './_policy.js';
import crypto from 'node:crypto';
import {
  APPS,
  BANK_CONFIG,
  EVENT_2K_KEY,
  TRIAL_DURATION_MS,
  getTrialEnabled,
  buildVietQrUrl,
  checkRateLimit,
  completeHwidChangeRequest,
  createGatewayTicket,
  dbGetJson,
  dbGetJsonEx,
  dbSetJson,
  dbSetJsonEx,
  dbHgetJson,
  dbHsetJson,
  dbSetNx,
  formatEvent2kDuration,
  getBackendStatus,
  getClientCountry,
  getClientIp,
  getClientIpPrefix,
  getEventKeysMap,
  getGlobalResetsMap,
  getOrInitEvent2kPool,
  isEvent2kActive,
  getRevokedKeysList,
  handlePreflight,
  loadReleaseManifest,
  loadStaticConfig,
  normalizeAppId,
  normalizeHwid,
  normalizeTextForMatch,
  parseBody,
  sanitizeKeyInput,
  sendTelegram,
  sha256Hex,
  shortenViaLink4m,
  signActivateResponse,
  signCheckinResponse,
  signProKey,
  signVerifyVipResponse,
  signVipKey,
  verifyGatewayTicket,
  verifySignedKeyFormat,
} from './_shared.js';

// Verified cross-package SSAID companion HWIDs on the same physical device (e.g. Order FLOW156984: FlowS OPPO_5D0B32A1 <-> FlowZ OPPO_63B8B6B3)
const KNOWN_SAME_DEVICE_GROUPS = [
  ['OPPO_5D0B32A1', 'OPPO_63B8B6B3'],
];

async function loadAndNormalizeIssuedKeys() {
  const issuedKeys = (await dbGetJson('flowly:issued_keys', [])) || [];
  let changed = false;
  for (const k of issuedKeys) {
    if (!k) continue;
    for (const grp of KNOWN_SAME_DEVICE_GROUPS) {
      const hasAny = grp.some(
        (id) =>
          normalizeHwid(k.hwid) === id ||
          (Array.isArray(k.hwids) && k.hwids.some((h) => normalizeHwid(h) === id))
      );
      if (hasAny) {
        if (!Array.isArray(k.hwids)) {
          k.hwids = [k.hwid].filter(Boolean);
          changed = true;
        }
        for (const id of grp) {
          if (!k.hwids.some((h) => normalizeHwid(h) === id)) {
            k.hwids.push(id);
            changed = true;
          }
        }
      }
    }
  }
  if (changed) {
    await dbSetJson('flowly:issued_keys', issuedKeys.slice(0, 800));
  }
  return issuedKeys;
}

export default async function handler(req, res) {
  if (handlePreflight(req, res)) return;
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');

  try {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const action = String(req.query?.action || body.action || 'checkin').trim().toLowerCase();
    const serverNowUtc = Date.now();
    const status = getBackendStatus();
    const clientIp = getClientIp(req);
    const clientCountry = getClientCountry(req);
    const clientIpPrefix = getClientIpPrefix(clientIp);
    const clientNonce = String(req.query?.clientNonce || body.clientNonce || '').trim().slice(0, 64);

    if (action === 'init_gateway') {
      const rawAppParam = String(req.query?.appId || req.query?.app || body.appId || body.app || '').trim();
      const targetAppId = normalizeAppId(rawAppParam.toLowerCase());
      const validSingleApps = ['flowoptimize', 'flows', 'flowmax', 'flowz', 'flowdrop', 'flowafk', 'flowflo', 'flownet', 'flowcore', 'flowkey'];
      if (!rawAppParam || !targetAppId || !validSingleApps.includes(targetAppId)) {
        return res.status(400).json({
          success: false,
          error: 'INVALID_APP_ID',
          reason: 'Ứng dụng không hợp lệ (Key 30h chỉ cấp cho từng app riêng)!',
          serverNowUtc,
        });
      }
      const targetHwid = normalizeHwid(req.query?.hwid || body.hwid);
      if (!targetHwid || targetHwid.length < 4) {
        return res.status(400).json({
          success: false,
          error: 'MISSING_HWID',
          reason: 'Thiếu mã thiết bị (HWID)!',
          serverNowUtc,
        });
      }
      const rl = await checkRateLimit(`gw_init:${clientIp}`, 35, 3600);
      if (!rl.allowed) {
        return res.status(429).json({
          success: false,
          error: 'RATE_LIMITED',
          reason: `Thao tác quá nhanh! Vui lòng thử lại sau ${rl.retryAfterSec}s.`,
          serverNowUtc,
        });
      }
      const ticket = createGatewayTicket(targetAppId, targetHwid, serverNowUtc);
      const tkNonce = ticket.split('_')[1] || '';
      if (tkNonce) {
        await dbSetJsonEx(`flowly:gw_issued:${tkNonce}`, {
          appId: targetAppId,
          hwid: targetHwid,
          ipPrefix: clientIpPrefix,
          country: clientCountry,
          issuedAtUtc: serverNowUtc,
        }, 1800);
      }
      const packedVal = `${targetAppId}.${targetHwid}.${ticket}`;
      const destUrl = `https://zslowcuong.github.io/bio/showkey.html?p=${encodeURIComponent(packedVal)}`;
      const shortUrl = await shortenViaLink4m(destUrl);
      if (!shortUrl) {
        return res.status(503).json({
          success: false,
          error: 'GATEWAY_SHORTENER_BUSY',
          reason: 'Cổng rút gọn bảo mật đang bận, vui lòng bấm lại sau 3 giây!',
          serverNowUtc,
        });
      }
      // Security: NEVER expose raw ticket or showkey destination URL to getkey.html client!
      return res.status(200).json({
        success: true,
        appId: targetAppId,
        hwid: targetHwid,
        gatewayUrl: shortUrl,
        minWaitSec: 14,
        serverNowUtc,
      });
    }

    if (action === 'mint_vip') {
      const rawAppParam = String(req.query?.appId || req.query?.app || body.appId || body.app || '').trim();
      if (!rawAppParam) {
        return res.status(400).json({
          success: false,
          error: 'MISSING_APP_ID',
          message: 'Thiếu mã ứng dụng (FlowZ / FlowOptimize / FlowMax / FlowS / FlowCore / FlowKey PC)!',
          serverNowUtc,
        });
      }
      const normalizedRawApp = rawAppParam.toLowerCase();
      const targetAppId = normalizeAppId(normalizedRawApp);
      const validSingleApps = ['flowoptimize', 'flows', 'flowmax', 'flowz', 'flowdrop', 'flowafk', 'flowflo', 'flownet', 'flowcore', 'flowkey'];
      if (!targetAppId || !validSingleApps.includes(targetAppId)) {
        return res.status(400).json({
          success: false,
          error: 'INVALID_APP_ID',
          message: `Ứng dụng "${rawAppParam}" không hợp lệ để cấp Key VIP 30H đơn app!`,
          serverNowUtc,
        });
      }
      const targetHwid = normalizeHwid(req.query?.hwid || body.hwid);
      if (!targetHwid || targetHwid.length < 4) {
        return res.status(400).json({
          success: false,
          error: 'MISSING_HWID',
          message: 'Thiếu mã thiết bị (HWID)!',
          serverNowUtc,
        });
      }

      const rawTicket = String(req.query?.tk || req.query?.ticket || body.tk || body.ticket || '').trim();
      if (!rawTicket) {
        return res.status(403).json({
          success: false,
          error: 'MISSING_GATEWAY_TICKET',
          message: 'Thiếu mã vé vượt link hợp lệ! Vui lòng lấy Key từ getkey.html.',
          serverNowUtc,
        });
      }

      // Same-ticket reload protection (180s window)
      const tkHash = sha256Hex(`${targetAppId}|${targetHwid}|${rawTicket}`).slice(0, 24);
      const tkCacheKey = `flowly:gw_mint:${tkHash}`;
      const existingMint = await dbGetJsonEx(tkCacheKey, null);
      if (existingMint && existingMint.key && Number(existingMint.expiresAtUtc || 0) > serverNowUtc) {
        return res.status(200).json({
          ...existingMint,
          cached: true,
          serverNowUtc,
          ...status,
        });
      }

      const tkCheck = verifyGatewayTicket(rawTicket, targetAppId, targetHwid, serverNowUtc, 14, 1800);
      if (!tkCheck.valid) {
        return res.status(403).json({
          success: false,
          error: 'INVALID_GATEWAY_TICKET',
          waitRemainingSec: tkCheck.waitRemainingSec || 0,
          message: tkCheck.reason,
          serverNowUtc,
        });
      }

      // Server-side Redis proof: reject offline-forged tickets even if GATEWAY_SECRET were ever known
      const issuedMeta = await dbGetJsonEx(`flowly:gw_issued:${tkCheck.nonce}`, null);
      if (!issuedMeta || issuedMeta.appId !== targetAppId || issuedMeta.hwid !== targetHwid) {
        return res.status(403).json({
          success: false,
          error: 'UNREGISTERED_GATEWAY_TICKET',
          message: '🔒 Vé vượt cổng không tồn tại trên máy chủ hoặc đã hết hạn! Vui lòng lấy vé mới từ getkey.html.',
          serverNowUtc,
        });
      }

      // Anti external Link4m bypass bot (blocks foreign server/bot IPs resolving Link4m for another user)
      if (issuedMeta.country && clientCountry && issuedMeta.country !== clientCountry) {
        return res.status(403).json({
          success: false,
          error: 'BYPASS_BOT_BLOCKED',
          message: '🛡️ Phát hiện vượt link qua công cụ/bot trung gian! Vui lòng tự vượt link trực tiếp trên trình duyệt điện thoại của bạn.',
          serverNowUtc,
        });
      }

      const singleUseOk = await dbSetNx(`flowly:gw_used:${tkCheck.nonce}`, '1', 3600);
      if (!singleUseOk) {
        return res.status(403).json({
          success: false,
          error: 'TICKET_ALREADY_USED',
          message: 'Vé vượt link này đã được sử dụng! Vui lòng quay lại getkey.html để lấy vé mới.',
          serverNowUtc,
        });
      }

      const [rlIp, rlHw] = await Promise.all([
        checkRateLimit(`mint_ip:${clientIp}`, 30, 86400),
        checkRateLimit(`mint_hw:${targetAppId}:${targetHwid}`, 4, 86400),
      ]);
      if (!rlIp.allowed) {
        return res.status(429).json({
          success: false,
          error: 'RATE_LIMITED',
          message: `Bạn đã vượt quá giới hạn tạo Key VIP hôm nay. Thử lại sau ${rlIp.retryAfterSec}s.`,
          serverNowUtc,
        });
      }
      if (!rlHw.allowed) {
        return res.status(429).json({
          success: false,
          error: 'RATE_LIMITED_HWID',
          message: `Thiết bị ${targetHwid} đã nhận đủ số Key VIP trong 24h cho app này.`,
          serverNowUtc,
        });
      }

      const targetApp = APPS[targetAppId];
      const expiryMs = serverNowUtc + 30 * 3600 * 1000;
      const expirySec = Math.floor(expiryMs / 1000);
      const expiryHex = expirySec.toString(16).toUpperCase();
      const sigInput = `${targetApp.prefix}:VIP:${targetHwid}:${expirySec}:${targetApp.salt}`;
      const hashHex = sha256Hex(sigInput).toUpperCase();
      const sig8 = hashHex.slice(0, 8);
      const vipKey = `${targetApp.prefix}-VIP-${targetHwid}-${expiryHex}-${sig8}`;

      // Record server-minted VIP key in Redis so offline-forged -VIP- keys are rejected in activate_key!
      const vipMintKey = `flowly:vip_minted:${sha256Hex(vipKey).slice(0, 24)}`;
      await dbSetJsonEx(vipMintKey, {
        key: vipKey,
        appId: targetAppId,
        hwid: targetHwid,
        expiryUtcMs: expiryMs,
        mintedAtUtc: serverNowUtc,
      }, 36 * 3600);

      const mintPayload = {
        success: true,
        key: vipKey,
        prefix: targetApp.prefix,
        appId: targetAppId,
        mintAppId: targetApp.id,
        appName: targetApp.name,
        hwid: targetHwid,
        durationHours: 30,
        expiresAtUtc: expiryMs,
        mintedAtUtc: serverNowUtc,
      };
      await dbSetJsonEx(tkCacheKey, mintPayload, 180);

      return res.status(200).json({
        ...mintPayload,
        serverNowUtc,
        ...status,
      });
    }

    // 1C) Action: claim_first_trial — One-time 30H Free First-Launch Experience (100% Server HWID + Widevine Locked, Anti-Reset, HMAC ACT_V1 Signed)
    if (action === 'claim_first_trial') {
      const rawAppParam = String(req.query?.appId || req.query?.app || body.appId || body.app || '').trim();
      const targetAppId = normalizeAppId(rawAppParam.toLowerCase());
      const validTrialApps = ['flowoptimize', 'flows', 'flowmax', 'flowz', 'flowdrop', 'flowafk', 'flowflo', 'flownet', 'flowcore', 'flowkey'];
      if (!rawAppParam || !targetAppId || !validTrialApps.includes(targetAppId)) {
        return res.status(400).json({
          success: false,
          error: 'INVALID_APP_ID',
          reason: 'Ứng dụng không hợp lệ để mở khóa 30h trải nghiệm đầu tiên!',
          serverNowUtc,
        });
      }

      const targetHwid = normalizeHwid(req.query?.hwid || body.hwid);
      const targetLegacy = normalizeHwid(req.query?.legacyHwid || body.legacyHwid);
      const targetWdv = String(req.query?.widevineHash || body.widevineHash || '').trim().toUpperCase().replace(/[^A-F0-9]/g, '').slice(0, 32);
      const trialVc = Math.max(0, Number(req.query?.appVersionCode || body.appVersionCode || 0) || 0);
      const trialModel = String(req.query?.deviceModel || body.deviceModel || '').trim().slice(0, 80);

      const badHwids = new Set(['UNKNOWN', 'NULL', 'NONE', 'TEST', '1234', '12345', 'DEFAULT', 'EMULATOR', 'FLOWZ', 'FLOWOP']);
      if (!targetHwid || targetHwid.length < 6 || badHwids.has(targetHwid)) {
        return res.status(400).json({
          success: false,
          error: 'INVALID_HWID',
          reason: 'Mã thiết bị (HWID) không hợp lệ — không thể cấp 30h trải nghiệm!',
          serverNowUtc,
        });
      }

      const rlIp = await checkRateLimit(`first30h_ip:${clientIp}`, 14, 86400);
      if (!rlIp.allowed) {
        return res.status(429).json({
          success: false,
          error: 'RATE_LIMITED',
          reason: `Quá nhiều yêu cầu trải nghiệm từ mạng này. Vui lòng thử lại sau ${rlIp.retryAfterSec}s.`,
          serverNowUtc,
        });
      }

      const keyByHwid = `flowly:first30h:${targetAppId}:${targetHwid}`;
      const keyByLegacy = targetLegacy && targetLegacy.length >= 6 && targetLegacy !== targetHwid
        ? `flowly:first30h:${targetAppId}:${targetLegacy}`
        : null;
      const keyByWdv = targetWdv && targetWdv.length >= 8
        ? `flowly:first30h_wdv:${targetAppId}:${targetWdv}`
        : null;

      const [recH, recL, recW] = await Promise.all([
        dbGetJson(keyByHwid, null),
        keyByLegacy ? dbGetJson(keyByLegacy, null) : Promise.resolve(null),
        keyByWdv ? dbGetJson(keyByWdv, null) : Promise.resolve(null),
      ]);
      const existing = recW || recH || recL || null;
      const targetApp = APPS[targetAppId];

      if (existing && Number(existing.expiryUtcMs || 0) > 0) {
        const origExp = Number(existing.expiryUtcMs);
        // Backfill cross-indexes so wiping app data / switching AID never leaks a second trial
        if (!recH) await dbSetJson(keyByHwid, existing);
        if (keyByLegacy && !recL) await dbSetJson(keyByLegacy, existing);
        if (keyByWdv && !recW) await dbSetJson(keyByWdv, existing);

        if (origExp <= serverNowUtc) {
          return res.status(200).json({
            success: false,
            alreadyUsed: true,
            firstTrialUsed: true,
            firstTrialAvailable: false,
            error: 'FIRST_TRIAL_ALREADY_USED',
            reason: `🎁 Thiết bị này đã sử dụng hết 30 giờ trải nghiệm miễn phí lần đầu cho ${targetApp.name}! Vui lòng bấm Lấy Key VIP 30H (miễn phí) hoặc mua Key PRO.`,
            serverNowUtc,
          });
        }

        // Still inside the original 30h window (e.g. user reinstalled) -> restore exact original remaining time without extending!
        const origKey = String(existing.key || signVipKey(targetAppId, targetHwid, Math.floor(origExp / 1000)));
        const actSig = signActivateResponse({
          appId: targetAppId,
          hwid: targetHwid,
          serverNowUtc,
          clientNonce,
          tier: 'VIP_FREE',
          key: origKey,
          plan: 'TRIAL30H',
          expiryUtcMs: origExp,
          isAllApps: false,
        });
        return res.status(200).json({
          success: true,
          alreadyClaimed: true,
          firstTrialUsed: true,
          firstTrialAvailable: false,
          tier: 'VIP_FREE',
          appId: targetAppId,
          isAllApps: false,
          hwid: targetHwid,
          key: origKey,
          plan: 'TRIAL30H',
          expiryUtcMs: origExp,
          serverNowUtc,
          clientNonce,
          respSig: actSig,
          message: `✅ Đã khôi phục thời gian còn lại của gói 30h trải nghiệm đầu tiên cho ${targetApp.name}!`,
        });
      }

      // First-time claim on this physical device for this app -> issue genuine server-signed 30H key!
      const expiryUtcMs = serverNowUtc + 30 * 3600 * 1000;
      const expirySec = Math.floor(expiryUtcMs / 1000);
      const trialKey = signVipKey(targetAppId, targetHwid, expirySec);
      const trialHash24 = sha256Hex(trialKey).slice(0, 24);

      const newRec = {
        key: trialKey,
        appId: targetAppId,
        hwid: targetHwid,
        legacyHwid: targetLegacy || '',
        widevineHash: targetWdv || '',
        deviceModel: trialModel,
        claimedAtUtc: serverNowUtc,
        expiryUtcMs,
        appVersionCode: trialVc,
      };

      await Promise.all([
        dbSetJson(keyByHwid, newRec),
        keyByLegacy ? dbSetJson(keyByLegacy, newRec) : Promise.resolve(),
        keyByWdv ? dbSetJson(keyByWdv, newRec) : Promise.resolve(),
        dbSetJsonEx(`flowly:vip_minted:${trialHash24}`, {
          key: trialKey,
          appId: targetAppId,
          hwid: targetHwid,
          expiryUtcMs,
          mintedAtUtc: serverNowUtc,
          isFirstTrial30h: true,
        }, 36 * 3600),
        dbSetJsonEx(`flowly:vip_seen:${trialHash24}`, {
          expiryUtcMs,
          hwid: targetHwid,
          appId: targetAppId,
          boundVersionCode: trialVc,
          isFirstTrial30h: true,
        }, 36 * 3600),
      ]);

      const actSig = signActivateResponse({
        appId: targetAppId,
        hwid: targetHwid,
        serverNowUtc,
        clientNonce,
        tier: 'VIP_FREE',
        key: trialKey,
        plan: 'TRIAL30H',
        expiryUtcMs,
        isAllApps: false,
      });

      return res.status(200).json({
        success: true,
        firstTrialClaimedNow: true,
        firstTrialUsed: true,
        firstTrialAvailable: false,
        tier: 'VIP_FREE',
        appId: targetAppId,
        isAllApps: false,
        hwid: targetHwid,
        key: trialKey,
        plan: 'TRIAL30H',
        expiryUtcMs,
        serverNowUtc,
        clientNonce,
        respSig: actSig,
        message: `🎁 Đã mở khóa 30 Giờ Trải Nghiệm Miễn Phí lần đầu cho ${targetApp.name}!`,
      });
    }

    if (action === 'time') {
      return res.status(200).json({
        success: true,
        serverNowUtc,
        iso: new Date(serverNowUtc).toISOString(),
        ...status,
      });
    }

    if (action === 'event2k_status') {
      const pool = await getOrInitEvent2kPool();
      const queryHwid = normalizeHwid(req.query?.hwid || body.hwid || '');
      const queryLegacyHwid = normalizeHwid(req.query?.legacyHwid || body.legacyHwid || '');
      const queryWdv = String(req.query?.widevineHash || body.widevineHash || '').trim().toUpperCase();
      const allKeys = Array.isArray(pool.keys) ? pool.keys : [];
      const effectiveActive = isEvent2kActive(pool);
      const claimedCount = allKeys.filter((k) => k && k.claimed).length;
      const remainingCount = effectiveActive ? allKeys.filter((k) => k && !k.claimed && !k.revoked).length : 0;

      let myClaim = null;
      if ((queryHwid && queryHwid.length >= 4) || (queryLegacyHwid && queryLegacyHwid.length >= 4)) {
        const own = allKeys.find((k) => k && k.claimed && !k.revoked && (
          (queryHwid && normalizeHwid(k.boundHwid) === queryHwid) ||
          (queryLegacyHwid && normalizeHwid(k.boundHwid) === queryLegacyHwid) ||
          (Array.isArray(k.boundHwids) && k.boundHwids.some((h) => (queryHwid && normalizeHwid(h) === queryHwid) || (queryLegacyHwid && normalizeHwid(h) === queryLegacyHwid))) ||
          (queryWdv && queryWdv.length >= 8 && k.boundWidevineHash === queryWdv)
        ));
        if (own) {
          myClaim = {
            slot: own.slot,
            key: own.code,
            durationDays: own.durationDays,
            durationLabel: formatEvent2kDuration(own.durationDays),
            claimedAtUtc: own.claimedAtUtc,
            expiryUtcMs: own.expiryUtcMs,
            vipUrl: `https://zslowcuong.github.io/bio/vip.html?q=${encodeURIComponent(own.code)}`,
          };
        }
      }

      const recentWinners = allKeys
        .filter((k) => k && k.claimed && !k.revoked)
        .sort((a, b) => Number(b.claimedAtUtc || 0) - Number(a.claimedAtUtc || 0))
        .slice(0, 10)
        .map((k) => {
          const hw = String(k.boundHwid || '');
          const masked = hw.length > 5 ? `${hw.slice(0, 5)}***${hw.slice(-2)}` : `${hw.slice(0, 2)}***`;
          return {
            slot: k.slot,
            maskedHwid: masked,
            durationDays: k.durationDays,
            durationLabel: formatEvent2kDuration(k.durationDays),
            claimedAtUtc: k.claimedAtUtc,
          };
        });

      return res.status(200).json({
        success: true,
        eventId: pool.eventId || 'EVENT_2000_FOLLOWER',
        active: effectiveActive,
        ended: !effectiveActive,
        title: pool.title || '🎉 Sự Kiện Tri Ân 2.000 Follower • Tặng 60 Key PRO (1 Tuần – 2 Tháng)',
        total: allKeys.length,
        claimedCount,
        remainingCount,
        minDays: Number(pool.minDays || 7),
        maxDays: Number(pool.maxDays || 60),
        recentWinners,
        myClaim,
        serverNowUtc,
        ...status,
      });
    }

    if (action === 'event2k_claim') {
      const hwid = normalizeHwid(req.query?.hwid || body.hwid || '');
      const claimLegacyHwid = normalizeHwid(req.query?.legacyHwid || body.legacyHwid || '');
      const wdv = String(req.query?.widevineHash || body.widevineHash || '').trim().toUpperCase();
      const badPlaceholders = new Set([
        'TEST', '1234', '12345', 'NONE', 'NULL', 'UNKNOWN', 'ADMIN', 'GUEST', 'DEMO',
        'FLOWOPTIMIZE', 'FLOWOP', 'FLOWZ', 'FLOWS', 'FLOWMAX', 'FLOWCORE', 'FLOWEXTRA', 'FLOWULTRA', 'FLOWENGINE'
      ]);
      if (!hwid || hwid.length < 4 || badPlaceholders.has(hwid) || !hwid.includes('_')) {
        return res.status(400).json({
          success: false,
          error: 'INVALID_HWID',
          reason: 'Vui lòng nhập đúng Mã HWID thiết bị thật (VD: OPPO_XXXXXXXX, lấy ở mục Bản quyền trong App FlowZ, FlowOptimize, FlowS hoặc FlowMax)!',
          serverNowUtc,
        });
      }

      const reqRl = await checkRateLimit(`ev2k_req:${clientIp}`, 20, 3600);
      if (!reqRl.allowed) {
        return res.status(429).json({
          success: false,
          error: 'RATE_LIMITED',
          reason: `Thao tác quá nhanh! Vui lòng thử lại sau ${reqRl.retryAfterSec}s.`,
          serverNowUtc,
        });
      }

      let pool = await getOrInitEvent2kPool();
      let allKeys = Array.isArray(pool.keys) ? pool.keys : [];
      const alreadyEntry = allKeys.find((k) => k && k.claimed && (
        normalizeHwid(k.boundHwid) === hwid ||
        (claimLegacyHwid && normalizeHwid(k.boundHwid) === claimLegacyHwid) ||
        (Array.isArray(k.boundHwids) && k.boundHwids.some((h) => normalizeHwid(h) === hwid || (claimLegacyHwid && normalizeHwid(h) === claimLegacyHwid))) ||
        (wdv && wdv.length >= 8 && k.boundWidevineHash === wdv)
      ));

      if (alreadyEntry) {
        if (alreadyEntry.revoked) {
          return res.status(403).json({
            success: false,
            reason: 'Mã Key Sự Kiện của thiết bị này đã bị Admin thu hồi!',
            serverNowUtc,
          });
        }
        const remainingCount = isEvent2kActive(pool) ? allKeys.filter((k) => k && !k.claimed && !k.revoked).length : 0;
        const durationLabel = formatEvent2kDuration(alreadyEntry.durationDays);
        return res.status(200).json({
          success: true,
          alreadyClaimed: true,
          slot: alreadyEntry.slot,
          key: alreadyEntry.code,
          planCode: `${alreadyEntry.durationDays}D`,
          durationDays: alreadyEntry.durationDays,
          durationLabel,
          expiryUtcMs: alreadyEntry.expiryUtcMs,
          hwid: alreadyEntry.boundHwid,
          remainingCount,
          total: allKeys.length,
          vipUrl: `https://zslowcuong.github.io/bio/vip.html?q=${encodeURIComponent(alreadyEntry.code)}`,
          serverNowUtc,
          message: `🎁 Thiết bị ${hwid} đã nhận Key PRO Sự Kiện (${durationLabel}) trước đó! Mỗi thiết bị chỉ nhận & kích hoạt 1 lần duy nhất.`,
        });
      }

      if (!isEvent2kActive(pool)) {
        return res.status(403).json({
          success: false,
          ended: true,
          soldOut: true,
          remainingCount: 0,
          total: allKeys.length,
          error: 'EVENT_CLOSED',
          reason: '🔥 Sự Kiện 2.000 Follower đã kết thúc (0/60 lượt random)! Cảm ơn các bạn đã ủng hộ FlowEngine.',
          serverNowUtc,
        });
      }

      const ipWinRl = await checkRateLimit(`ev2k_win_ip:${clientIp}`, 2, 86400 * 60);
      if (!ipWinRl.allowed) {
        return res.status(429).json({
          success: false,
          error: 'IP_CLAIM_LIMIT',
          reason: 'Mỗi mạng/IP chỉ được nhận tối đa 2 suất Key PRO Sự Kiện 2.000 Follower để nhường cơ hội cho mọi người!',
          serverNowUtc,
        });
      }

      const mutexOk = await dbSetNx('flowly:ev2k:mutex', clientIp, 6);
      if (!mutexOk) {
        return res.status(429).json({
          success: false,
          error: 'BUSY',
          reason: 'Hệ thống đang phát key cho người chơi khác, vui lòng bấm Rút Key lại sau 2 giây!',
          serverNowUtc,
        });
      }

      pool = await getOrInitEvent2kPool();
      allKeys = Array.isArray(pool.keys) ? pool.keys : [];
      const availIdx = allKeys.findIndex((k) => k && !k.claimed && !k.revoked);
      if (availIdx < 0) {
        return res.status(200).json({
          success: false,
          soldOut: true,
          remainingCount: 0,
          total: allKeys.length,
          reason: '🔥 Đã hết 60/60 suất Key PRO Sự Kiện 2.000 Follower! Cảm ơn bạn đã ủng hộ FlowEngine.',
          serverNowUtc,
        });
      }

      const entry = allKeys[availIdx];
      const devLockOk = await dbSetNx(`flowly:ev2k:dev:${hwid}`, entry.code, 86400 * 365);
      const keyLockOk = await dbSetNx(`flowly:ev2k:key:${entry.code}`, hwid, 86400 * 365);
      if (!devLockOk || !keyLockOk) {
        return res.status(409).json({
          success: false,
          reason: 'Thiết bị hoặc suất Key này vừa được nhận, vui lòng bấm kiểm tra lại!',
          serverNowUtc,
        });
      }

      const durationDays = Math.max(7, Math.min(60, Number(entry.durationDays || 7)));
      const expiryUtcMs = serverNowUtc + durationDays * 86400 * 1000;
      const nonce4 = crypto.randomBytes(2).toString('hex').toUpperCase();
      const proKey = signProKey('all', hwid, `${durationDays}D`, nonce4);
      const durationLabel = formatEvent2kDuration(durationDays);

      entry.claimed = true;
      entry.boundHwid = hwid;
      entry.boundWidevineHash = wdv || '';
      entry.claimedAtUtc = serverNowUtc;
      entry.expiryUtcMs = expiryUtcMs;
      entry.claimChannel = 'WEB_GACHA';
      allKeys[availIdx] = entry;
      pool.keys = allKeys;
      pool.updatedAtUtc = serverNowUtc;
      await dbSetJson(EVENT_2K_KEY, pool);

      const issuedRecord = {
        key: entry.code,
        proKey,
        oldKeys: [proKey],
        appId: 'all',
        allApps: true,
        hwid,
        hwids: [hwid],
        widevineHash: wdv || undefined,
        widevineHashes: wdv ? [wdv] : undefined,
        planCode: `${durationDays}D`,
        planName: `🎁 Event 2000 Follower PRO (${durationLabel} • Full 4 App)`,
        phone: 'Event 2000 Follower',
        price: 0,
        orderCode: `EV2K_${String(entry.slot).padStart(2, '0')}`,
        source: 'EVENT_2000_FOLLOWER',
        eventId: 'EVENT_2000_FOLLOWER',
        durationDays,
        noHwidChange: true,
        hwidChanges: 1,
        createdAtUtc: serverNowUtc,
        expiryUtcMs,
        revoked: false,
      };
      const issuedKeys = (await dbGetJson('flowly:issued_keys', [])) || [];
      issuedKeys.unshift(issuedRecord);
      await dbSetJson('flowly:issued_keys', issuedKeys.slice(0, 800));
      await dbHsetJson('flowly:keys_map', entry.code, issuedRecord);

      const remainingCount = allKeys.filter((k) => k && !k.claimed && !k.revoked).length;
      await sendTelegram(
        `🎉 <b>[EVENT 2000 FOLLOWER • PHÁT KEY #${entry.slot}/${allKeys.length}]</b>\n\n` +
        `🔑 <b>Mã Key:</b> <code>${entry.code}</code>\n` +
        `⏳ <b>Thời hạn Random:</b> <b>${durationLabel}</b>\n` +
        `🆔 <b>Khóa cứng HWID:</b> <code>${hwid}</code>\n` +
        `📦 <b>Còn lại:</b> ${remainingCount}/${allKeys.length} suất`
      );

      return res.status(200).json({
        success: true,
        alreadyClaimed: false,
        slot: entry.slot,
        key: entry.code,
        proKey,
        planCode: `${durationDays}D`,
        durationDays,
        durationLabel,
        expiryUtcMs,
        hwid,
        remainingCount,
        total: allKeys.length,
        vipUrl: `https://zslowcuong.github.io/bio/vip.html?q=${encodeURIComponent(entry.code)}`,
        serverNowUtc,
        message: `🎉 CHÚC MỪNG! Bạn đã rút trúng Key PRO ${durationLabel} (Suất #${entry.slot}/${allKeys.length}). Đã khóa cố định cho thiết bị ${hwid} — Dùng Full 4 App & Tải Trực Tiếp!`,
      });
    }

    const appId = normalizeAppId(req.query?.appId || req.query?.app || body.appId || body.app);
    const hwid = normalizeHwid(req.query?.hwid || body.hwid);
    const legacyHwid = normalizeHwid(req.query?.legacyHwid || body.legacyHwid);
    const widevineHash = String(req.query?.widevineHash || body.widevineHash || '').trim().toUpperCase();
    const activeKey = sanitizeKeyInput(req.query?.activeKey || body.activeKey || body.key || '');
    const appVersionCode = Number(req.query?.versionCode || body.versionCode || 0);
    const deviceModel = String(req.query?.deviceModel || body.deviceModel || '').trim().slice(0, 80);
    const rawClientStart = Number(req.query?.clientTrialStartUtc || body.clientTrialStartUtc || 0);
    const validClientStart = rawClientStart > 1700000000000 && rawClientStart <= serverNowUtc ? rawClientStart : 0;

    if (!appId) {
      return res.status(400).json({ success: false, error: 'INVALID_APP_ID', serverNowUtc });
    }

    const staticCfg = loadStaticConfig();
    const appCfg = staticCfg[appId] || {};
    const eventKeysMap = await getEventKeysMap();
    const rawAppEvent = eventKeysMap[appId] || { active: false };
    const rawAllEvent = eventKeysMap['all'] || { active: false };
    const appEvent = (rawAppEvent && rawAppEvent.active) ? rawAppEvent : ((rawAllEvent && rawAllEvent.active) ? rawAllEvent : rawAppEvent);
    const globalResetsMap = await getGlobalResetsMap();
    const rawAppReset = globalResetsMap[appId] || { active: false };
    const rawAllReset = globalResetsMap['all'] || { active: false };
    const appReset = (rawAppReset && rawAppReset.active) ? rawAppReset : ((rawAllReset && rawAllReset.active) ? rawAllReset : rawAppReset);
    const revokedKeys = await getRevokedKeysList();

    const eventKeyPlain = sanitizeKeyInput(appEvent.key || '');
    const eventKeySha256 = String(appEvent.key_sha256 || (eventKeyPlain ? sha256Hex(eventKeyPlain) : '')).toUpperCase();
    const sanitizedEvent = {
      active: Boolean(appEvent.active && eventKeySha256 && (!appEvent.expires_at_utc || serverNowUtc < Number(appEvent.expires_at_utc))),
      keySha256: eventKeySha256,
      durationHours: Number(appEvent.duration_hours || 72),
      expiresAtUtc: Number(appEvent.expires_at_utc || 0),
      title: String(appEvent.title || ''),
      notice: String(appEvent.notice || ''),
    };
    const sanitizedReset = {
      active: false,
      resetId: String(appReset.resetId || ''),
      durationHours: Number(appReset.duration_hours || 72),
      title: String(appReset.title || ''),
      notice: String(appReset.notice || ''),
      triggeredAtUtc: Number(appReset.triggered_at_utc || 0),
    };

    const updateInfo = {
      version: appCfg.version || '',
      versionCode: Number(appCfg.version_code || 1),
      minVersionCode: Number(appCfg.min_version_code || 1),
      forceUpdate: Boolean(appCfg.force_update),
      updateUrl: appCfg.vip_update_url || appCfg.update_url || `https://zslowcuong.github.io/bio/?dl=${appId}#download`,
      vipUpdateUrl: appCfg.vip_update_url || appCfg.update_url || `https://zslowcuong.github.io/bio/?dl=${appId}#download`,
      proUpdateUrl: appCfg.pro_update_url || `https://zslowcuong.github.io/bio/vip.html?app=${appId}`,
      changelog: appCfg.changelog || '',
    };

    // ==============================================================
    // 🛡️ ANTI-CRACK & MANDATORY FORCE UPDATE KILLSWITCH
    // Khóa triệt để toàn bộ bản crack ("Sikibidi Mod") & bản cũ < minVersionCode
    // ==============================================================
    const crackPattern = /sikibidi|modzzz|vip_mod|crack|hacked|modded|free_pro/i;
    const isKnownCrack = (
      crackPattern.test(activeKey) ||
      crackPattern.test(deviceModel) ||
      crackPattern.test(hwid) ||
      activeKey.toUpperCase() === 'SIKIBIDI_MOD'
    );

    const isAppClient = (action === 'checkin' || action === 'activate_key');
    const minAllowedVer = Number(appCfg.min_version_code || 1);
    const isOutdated = Boolean(
      isAppClient && (
        (appCfg.force_update && (Number(appVersionCode || 0) < minAllowedVer)) ||
        (minAllowedVer > 1 && (!appVersionCode || Number(appVersionCode) < minAllowedVer))
      )
    );

    // Stamp hardware widevineHash onto owned PRO key even before OUTDATED_VERSION_BLOCKED so other apps on the same phone sync immediately
    let isOutdatedProBuyer = false;
    let matchedProKeyStr = activeKey;
    if (activeKey && (activeKey.includes('-PRO-') || activeKey.startsWith('FLOWALL-'))) {
      for (const testApp of [appId, 'all']) {
        const kv = verifySignedKeyFormat(activeKey, testApp, hwid);
        if (kv && kv.valid && (kv.tier === 'PRO_SHOP' || kv.plan === 'LIFE' || kv.isLifetime)) {
          isOutdatedProBuyer = true;
          break;
        }
      }
    }
    if (isAppClient && !isKnownCrack && isOutdated && (widevineHash && widevineHash.length >= 8 || hwid)) {
      try {
        const preIssued = await loadAndNormalizeIssuedKeys();
        let preDirty = false;
        for (const pk of preIssued) {
          if (!pk || pk.revoked) continue;
          const matchesPre =
            (hwid && normalizeHwid(pk.hwid) === hwid) ||
            (legacyHwid && normalizeHwid(pk.hwid) === legacyHwid) ||
            (widevineHash && widevineHash.length >= 8 && (pk.widevineHash === widevineHash || (Array.isArray(pk.widevineHashes) && pk.widevineHashes.includes(widevineHash)))) ||
            (Array.isArray(pk.hwids) && pk.hwids.some((h) => normalizeHwid(h) === hwid || (legacyHwid && normalizeHwid(h) === legacyHwid)));
          if (matchesPre) {
            if (!pk.expiryUtcMs || Number(pk.expiryUtcMs) > serverNowUtc) {
              const pkApp = normalizeAppId(pk.appId || 'all');
              if (pk.allApps || pkApp === 'all' || pkApp === appId || String(pk.key || '').startsWith('FLOWALL-')) {
                isOutdatedProBuyer = true;
                if (pk.key) matchedProKeyStr = pk.key;
              }
            }
            if (widevineHash && widevineHash.length >= 8) {
              if (!pk.widevineHash) { pk.widevineHash = widevineHash; preDirty = true; }
              if (!Array.isArray(pk.widevineHashes)) pk.widevineHashes = [];
              if (!pk.widevineHashes.includes(widevineHash)) { pk.widevineHashes.push(widevineHash); preDirty = true; }
            }
          }
        }
        if (preDirty) {
          await dbSetJson('flowly:issued_keys', preIssued.slice(0, 800));
        }
      } catch (_) {}
    }

    if (isAppClient && (isKnownCrack || isOutdated)) {
      const proUpdBase = updateInfo.proUpdateUrl || `https://zslowcuong.github.io/bio/vip.html?app=${appId}`;
      const proSep = proUpdBase.includes('?') ? '&' : '?';
      const proAutoUrl = `${proUpdBase}${proSep}hwid=${encodeURIComponent(hwid)}${matchedProKeyStr ? '&key=' + encodeURIComponent(matchedProKeyStr) : ''}&auto=1`;
      const recommendedUrl = isKnownCrack
        ? 'https://zslowcuong.github.io/bio/'
        : (isOutdatedProBuyer ? proAutoUrl : updateInfo.vipUpdateUrl);
      return res.status(200).json({
        success: false,
        blocked: true,
        forceUpdate: true,
        isProBuyer: !isKnownCrack && isOutdatedProBuyer,
        canUseSystem: false,
        error: isKnownCrack ? 'CRACK_MOD_BLOCKED' : 'OUTDATED_VERSION_BLOCKED',
        reason: isKnownCrack
          ? '⚠️ PHÁT HIỆN BẢN CRACK TRÁI PHÉP ("SIKIBIDI MOD") ĐÃ BỊ VÔ HIỆU HÓA HOÀN TOÀN!\nToàn bộ quyền truy cập và tính năng tối ưu Shizuku đã bị khóa vĩnh viễn.\nVui lòng gỡ bỏ bản crack và tải bản chính thức miễn phí tại: https://zslowcuong.github.io/bio/'
          : (isOutdatedProBuyer
            ? `⚠️ BẢN CŨ ĐÃ ĐÓNG - ĐẶC QUYỀN TẢI THẲNG PRO!\nPhiên bản cũ (${appVersionCode ? 'v' + appVersionCode : 'v109'}) đã hết hỗ trợ. Vì bạn đang dùng Key PRO, hãy tải thẳng ${appCfg.name || 'bản mới'} (${appCfg.version || 'mới nhất'}) không cần vượt link tại:\n${proAutoUrl}`
            : `⚠️ BẢN CŨ ĐÃ HẾT HẠN - BẮT BUỘC CẬP NHẬT!\nPhiên bản bạn đang sử dụng (${appVersionCode ? 'v' + appVersionCode : 'bản cũ'}) đã bị đóng để bảo vệ an toàn hệ thống.\nKhách VIP 30h vui lòng cập nhật ${appCfg.name || 'bản mới'} (${appCfg.version || 'mới nhất'}) tại:\n${updateInfo.vipUpdateUrl || 'https://zslowcuong.github.io/bio/'}\n(Đã mua Key PRO? Tải thẳng tại: ${proUpdBase})`),
        updateInfo: {
          ...updateInfo,
          isProBuyer: !isKnownCrack && isOutdatedProBuyer,
          recommendedUpdateUrl: recommendedUrl,
          forceUpdate: true,
          mustUpdateImmediately: true,
        },
        trialRemainingMs: 0,
        tier: 'BLOCKED_OUTDATED',
        serverNowUtc,
        ...status,
      });
    }

    if (action === 'checkin') {
      if (!hwid || hwid.length < 4) {
        return res.status(400).json({ success: false, error: 'MISSING_HWID', serverNowUtc });
      }

      const trialKey = `flowly:trial:${appId}:${hwid}`;
      let record = await dbGetJson(trialKey, null);
      let wdvRecord = null;
      const wdvStoreKey = widevineHash && widevineHash.length >= 8 ? `flowly:wdv:${appId}:${widevineHash}` : null;
      if (wdvStoreKey) {
        wdvRecord = await dbGetJson(wdvStoreKey, null);
      }

      // Master device slot to synchronize 3-day trial across all 4 apps (FlowS, FlowUltra, FlowExtra, FlowOp, FlowZ)
      const masterSlot = widevineHash && widevineHash.length >= 8 ? widevineHash : hwid;
      const masterTrialKey = `flowly:master_trial:${masterSlot}`;
      const masterRecord = await dbGetJson(masterTrialKey, null);
      const legacyRecord = (legacyHwid && legacyHwid !== hwid)
        ? await dbGetJson(`flowly:trial:${appId}:${legacyHwid}`, null)
        : null;

      const trialEnabled = await getTrialEnabled();
      const trialDurationMs = trialEnabled ? TRIAL_DURATION_MS : 0;

      if (!record) {
        const masterEnd = Number(masterRecord?.trialEndUtc || 0);
        const wdvEnd = Number(wdvRecord?.trialEndUtc || 0);
        const legacyEnd = Number(legacyRecord?.trialEndUtc || 0);
        const hasInheritedTrial = (masterEnd > 0) || (wdvEnd > 0) || (legacyEnd > 0);
        let inheritedStart = trialEnabled
          ? (masterEnd > 0 ? Number(masterRecord.trialStartUtc) : (wdvEnd > 0 ? Number(wdvRecord.trialStartUtc) : (legacyEnd > 0 ? Number(legacyRecord.trialStartUtc) : serverNowUtc)))
          : 0;
        let inheritedEnd = trialEnabled
          ? (masterEnd > 0 ? masterEnd : (wdvEnd > 0 ? wdvEnd : (legacyEnd > 0 ? legacyEnd : (inheritedStart + trialDurationMs))))
          : 0;
        if (trialEnabled && !hasInheritedTrial && validClientStart > 0) {
          inheritedStart = Math.min(inheritedStart, validClientStart);
          inheritedEnd = inheritedStart + trialDurationMs;
        }
        record = {
          appId,
          hwid,
          widevineHash: widevineHash || '',
          deviceModel,
          firstVersionCode: appVersionCode || 1,
          lastVersionCode: appVersionCode || 1,
          trialStartUtc: inheritedStart,
          trialEndUtc: inheritedEnd,
          first24hGranted: trialEnabled,
          lastResetId: masterRecord?.lastResetId || wdvRecord?.lastResetId || '',
          lastResetAtUtc: Number(masterRecord?.lastResetAtUtc || wdvRecord?.lastResetAtUtc || 0),
          appliedResetIds: Array.isArray(masterRecord?.appliedResetIds) ? [...masterRecord.appliedResetIds] : (Array.isArray(wdvRecord?.appliedResetIds) ? [...wdvRecord.appliedResetIds] : []),
          firstSeenUtc: serverNowUtc,
          lastSeenUtc: serverNowUtc,
          installCount: (wdvRecord?.installCount || 0) + 1,
        };
      } else {
        const wdvResetAt = Number(wdvRecord?.lastResetAtUtc || 0);
        const recResetAt = Number(record.lastResetAtUtc || 0);
        const mergedResetIds = Array.from(new Set([
          ...(Array.isArray(record.appliedResetIds) ? record.appliedResetIds : []),
          ...(Array.isArray(wdvRecord?.appliedResetIds) ? wdvRecord.appliedResetIds : []),
        ]));

        let resolvedStart = Number(record.trialStartUtc || 0);
        let resolvedEnd = Number(record.trialEndUtc || 0);
        let first24hGranted = Boolean(record.first24hGranted || wdvRecord?.first24hGranted || masterRecord?.first24hGranted);
        if (trialEnabled && resolvedStart === 0 && resolvedEnd === 0 && !first24hGranted) {
          resolvedStart = serverNowUtc;
          resolvedEnd = serverNowUtc + trialDurationMs;
          first24hGranted = true;
        }
        let resolvedResetId = record.lastResetId || '';
        let resolvedResetAt = recResetAt;

        if (wdvResetAt > recResetAt && wdvRecord?.trialStartUtc && wdvRecord?.trialEndUtc) {
          resolvedStart = Number(wdvRecord.trialStartUtc);
          resolvedEnd = Number(wdvRecord.trialEndUtc);
          resolvedResetId = wdvRecord.lastResetId || resolvedResetId;
          resolvedResetAt = wdvResetAt;
        } else if (mergedResetIds.length === 0) {
          if (wdvRecord?.trialStartUtc && Number(wdvRecord.trialStartUtc) > 0 && (resolvedStart === 0 || Number(wdvRecord.trialStartUtc) < resolvedStart)) {
            resolvedStart = Number(wdvRecord.trialStartUtc);
            resolvedEnd = Number(wdvRecord.trialEndUtc || (resolvedStart + trialDurationMs));
          }
          if (validClientStart > 0 && resolvedStart > 0 && validClientStart < resolvedStart) {
            resolvedStart = validClientStart;
            resolvedEnd = validClientStart + trialDurationMs;
          }
        }

        record = {
          ...record,
          trialStartUtc: resolvedStart,
          trialEndUtc: resolvedEnd,
          first24hGranted,
          lastResetId: resolvedResetId,
          lastResetAtUtc: resolvedResetAt,
          appliedResetIds: mergedResetIds,
          lastVersionCode: appVersionCode || record.lastVersionCode,
          deviceModel: deviceModel || record.deviceModel,
          lastSeenUtc: serverNowUtc,
        };
      }

      // Auto Reset Day: apply once per resetId across device (tracked on both hwid & widevineHash)
      let resetAppliedNow = false;
      const appliedIds = Array.isArray(record.appliedResetIds) ? [...record.appliedResetIds] : [];
      if (sanitizedReset.active && sanitizedReset.resetId && !appliedIds.includes(sanitizedReset.resetId)) {
        const resetDurMs = Math.max(1, sanitizedReset.durationHours) * 3600 * 1000;
        record.trialStartUtc = serverNowUtc;
        record.trialEndUtc = serverNowUtc + resetDurMs;
        record.lastResetId = sanitizedReset.resetId;
        record.lastResetAtUtc = serverNowUtc;
        record.lastResetHours = sanitizedReset.durationHours;
        appliedIds.push(sanitizedReset.resetId);
        record.appliedResetIds = appliedIds.slice(-30);
        resetAppliedNow = true;
      }

      if (!trialEnabled) {
        record.trialStartUtc = 0;
        record.trialEndUtc = 0;
      }

      await dbSetJson(trialKey, record);
      await dbSetJson(masterTrialKey, {
        trialStartUtc: record.trialStartUtc,
        trialEndUtc: record.trialEndUtc,
        lastResetId: record.lastResetId || '',
        lastResetAtUtc: Number(record.lastResetAtUtc || 0),
        appliedResetIds: record.appliedResetIds || [],
        lastHwid: hwid,
        lastSeenUtc: serverNowUtc,
      });
      if (wdvStoreKey) {
        await dbSetJson(wdvStoreKey, {
          trialStartUtc: record.trialStartUtc,
          trialEndUtc: record.trialEndUtc,
          lastResetId: record.lastResetId || '',
          lastResetAtUtc: Number(record.lastResetAtUtc || 0),
          appliedResetIds: record.appliedResetIds || [],
          lastHwid: hwid,
          installCount: record.installCount,
          lastSeenUtc: serverNowUtc,
        });
      }

      let activeKeyRevoked = Boolean(activeKey && revokedKeys.includes(activeKey));

      // Check if this HWID (or legacyHwid, same physical device widevineHash, or already-held valid PRO activeKey) has an issued non-revoked PRO key in server DB
      const issuedKeys = await loadAndNormalizeIssuedKeys();
      let matchingPro = issuedKeys.find(
        (k) =>
          k &&
          !k.allowAnyHwid &&
          ((k.appId === appId) ||
            (appId === 'flowmax' && (k.appId === 'flowextra' || k.appId === 'flowultra')) ||
            k.appId === 'all' ||
            k.allApps === true) &&
          (
            (k.hwid && normalizeHwid(k.hwid) === hwid) ||
            (k.hwid && legacyHwid && normalizeHwid(k.hwid) === legacyHwid) ||
            (Array.isArray(k.hwids) && k.hwids.some((h) => h && (normalizeHwid(h) === hwid || (legacyHwid && normalizeHwid(h) === legacyHwid)))) ||
            (widevineHash && widevineHash.length >= 8 && (
              k.widevineHash === widevineHash ||
              (Array.isArray(k.widevineHashes) && k.widevineHashes.includes(widevineHash))
            ))
          ) &&
          !k.revoked &&
          !revokedKeys.includes(String(k.key || '').toUpperCase()) &&
          (!k.expiryUtcMs || Number(k.expiryUtcMs) > serverNowUtc)
      );

      // Fallback 1: If client already holds a valid non-revoked activeKey (e.g. after updating from v12 -> v2.7.0, or an Admin Multi-Device key), keep it synced
      if (!matchingPro && activeKey && !activeKeyRevoked) {
        let byActiveKey = issuedKeys.find((k) => {
          if (!k || k.revoked) return false;
          const kKey = String(k.key || '').toUpperCase();
          const kOld = String(k.oldKey || '').toUpperCase();
          const kOlds = Array.isArray(k.oldKeys) ? k.oldKeys.map((x) => String(x || '').toUpperCase()) : [];
          return (kKey === activeKey || kOld === activeKey || kOlds.includes(activeKey)) &&
            (!k.expiryUtcMs || Number(k.expiryUtcMs) > serverNowUtc);
        });
        if (!byActiveKey && /-ADM-/i.test(activeKey)) {
          const mapRec = await dbHgetJson('flowly:keys_map', activeKey, null);
          if (mapRec && !mapRec.revoked && (!mapRec.expiryUtcMs || Number(mapRec.expiryUtcMs) > serverNowUtc)) {
            byActiveKey = mapRec;
          }
        }
        if (byActiveKey) {
          const scopeMatches = Boolean(
            byActiveKey.allApps === true ||
            byActiveKey.appId === 'all' ||
            byActiveKey.appId === appId ||
            (appId === 'flowmax' && (byActiveKey.appId === 'flowextra' || byActiveKey.appId === 'flowultra'))
          );
          const sameOrigin = Boolean(
            (byActiveKey.isAdminKey && byActiveKey.allowAnyHwid && scopeMatches) ||
            (byActiveKey.hwid && normalizeHwid(byActiveKey.hwid) === hwid) ||
            (byActiveKey.hwid && legacyHwid && normalizeHwid(byActiveKey.hwid) === legacyHwid) ||
            (Array.isArray(byActiveKey.hwids) && byActiveKey.hwids.some((h) => h && (normalizeHwid(h) === hwid || (legacyHwid && normalizeHwid(h) === legacyHwid)))) ||
            (widevineHash && widevineHash.length >= 8 && (byActiveKey.widevineHash === widevineHash || (Array.isArray(byActiveKey.widevineHashes) && byActiveKey.widevineHashes.includes(widevineHash))))
          );
          if (sameOrigin && scopeMatches) {
            matchingPro = byActiveKey;
          }
        } else {
          // Offline-minted PRO key already saved on device before update: verify signature against hwid or legacyHwid
          const verCur = verifySignedKeyFormat(activeKey, appId, hwid, { ignoreHwidMismatch: true });
          if (verCur.valid && verCur.tier === 'PRO_SHOP' && (!verCur.expiryUtcMs || verCur.expiryUtcMs > serverNowUtc)) {
            const originMatches = verCur.hwidMatched || (legacyHwid && verCur.keyOriginHwid && normalizeHwid(verCur.keyOriginHwid) === legacyHwid);
            if (originMatches) {
              const migratedRec = {
                key: activeKey,
                appId: verCur.isAllApps ? 'all' : appId,
                allApps: Boolean(verCur.isAllApps),
                hwid,
                hwids: Array.from(new Set([hwid, legacyHwid, verCur.keyOriginHwid].filter(Boolean))),
                widevineHash: widevineHash && widevineHash.length >= 8 ? widevineHash : undefined,
                widevineHashes: widevineHash && widevineHash.length >= 8 ? [widevineHash] : undefined,
                planCode: verCur.plan,
                planName: `Auto-Migrated PRO (${verCur.plan})`,
                source: 'AUTO_MIGRATE_ON_UPDATE',
                createdAtUtc: serverNowUtc,
                expiryUtcMs: verCur.expiryUtcMs,
                revoked: false,
              };
              issuedKeys.unshift(migratedRec);
              await dbSetJson('flowly:issued_keys', issuedKeys.slice(0, 800));
              await dbHsetJson('flowly:keys_map', activeKey, migratedRec);
              matchingPro = migratedRec;
            }
          }
        }
      }

      // Fallback 2: Check Event 2000 Follower Pool (FLOW2K-) by hwid, legacyHwid, or widevineHash
      if (!matchingPro) {
        try {
          const evPool = await getOrInitEvent2kPool();
          const evKeys = Array.isArray(evPool?.keys) ? evPool.keys : [];
          const evIdx = evKeys.findIndex((e) => e && e.claimed && !e.revoked && Number(e.expiryUtcMs || 0) > serverNowUtc && (
            normalizeHwid(e.boundHwid) === hwid ||
            (legacyHwid && normalizeHwid(e.boundHwid) === legacyHwid) ||
            (Array.isArray(e.boundHwids) && e.boundHwids.some((h) => normalizeHwid(h) === hwid || (legacyHwid && normalizeHwid(h) === legacyHwid))) ||
            (widevineHash && widevineHash.length >= 8 && e.boundWidevineHash === widevineHash)
          ));
          if (evIdx >= 0) {
            const evEntry = evKeys[evIdx];
            let evDirty = false;
            if (!Array.isArray(evEntry.boundHwids)) evEntry.boundHwids = [evEntry.boundHwid].filter(Boolean);
            if (hwid && !evEntry.boundHwids.some((h) => normalizeHwid(h) === hwid)) { evEntry.boundHwids.push(hwid); evDirty = true; }
            if (legacyHwid && !evEntry.boundHwids.some((h) => normalizeHwid(h) === legacyHwid)) { evEntry.boundHwids.push(legacyHwid); evDirty = true; }
            if (widevineHash && widevineHash.length >= 8 && !evEntry.boundWidevineHash) { evEntry.boundWidevineHash = widevineHash; evDirty = true; }
            if (evDirty) {
              evKeys[evIdx] = evEntry;
              evPool.keys = evKeys;
              await dbSetJson(EVENT_2K_KEY, evPool);
            }
            matchingPro = {
              key: evEntry.code,
              planCode: `${Number(evEntry.durationDays || 7)}D`,
              expiryUtcMs: Number(evEntry.expiryUtcMs),
              hwid,
              hwids: evEntry.boundHwids,
              widevineHash: evEntry.boundWidevineHash || widevineHash || undefined,
            };
          }
        } catch (_) {}
      }

      // Auto-link same physical device (widevineHash <-> hwid / legacyHwid across different app versions)
      if (matchingPro && !matchingPro.allowAnyHwid) {
        let proDirty = false;
        if (widevineHash && widevineHash.length >= 8) {
          if (!matchingPro.widevineHash) {
            matchingPro.widevineHash = widevineHash;
            proDirty = true;
          }
          if (!Array.isArray(matchingPro.widevineHashes)) matchingPro.widevineHashes = [];
          if (!matchingPro.widevineHashes.includes(widevineHash)) {
            matchingPro.widevineHashes.push(widevineHash);
            proDirty = true;
          }
        }
        if (hwid) {
          if (!Array.isArray(matchingPro.hwids)) matchingPro.hwids = [matchingPro.hwid].filter(Boolean);
          if (!matchingPro.hwids.some((h) => normalizeHwid(h) === hwid)) {
            matchingPro.hwids.push(hwid);
            proDirty = true;
          }
        }
        if (legacyHwid) {
          if (!Array.isArray(matchingPro.hwids)) matchingPro.hwids = [matchingPro.hwid].filter(Boolean);
          if (!matchingPro.hwids.some((h) => normalizeHwid(h) === legacyHwid)) {
            matchingPro.hwids.push(legacyHwid);
            proDirty = true;
          }
        }
        if (proDirty) {
          await dbSetJson('flowly:issued_keys', issuedKeys.slice(0, 800));
          if (matchingPro.key) {
            await dbHsetJson('flowly:keys_map', String(matchingPro.key).toUpperCase(), matchingPro);
          }
        }
      }

      // Post-Update Key Policy (Server-side reinforcement):
      // - PRO buyers (matchingPro != null): 100% PROTECTED & auto-synced across every update!
      // - Free VIP 30H users (-VIP- key bound to an older versionCode): invalidated on newer versionCode so they re-GetKey once.
      if (!matchingPro && !activeKeyRevoked && activeKey && /-VIP-/i.test(activeKey) && appVersionCode > 0) {
        try {
          const vipHash24Chk = sha256Hex(activeKey).slice(0, 24);
          const seenVipChk = await dbGetJsonEx(`flowly:vip_seen:${vipHash24Chk}`, null);
          if (seenVipChk && Number(seenVipChk.boundVersionCode || 0) > 0 && appVersionCode > Number(seenVipChk.boundVersionCode)) {
            activeKeyRevoked = true;
          }
        } catch (_) {}
      }

      const effectiveTrialRemainingMs = trialEnabled ? Math.max(0, (record.trialEndUtc || 0) - serverNowUtc) : 0;
      const respTrialStart = trialEnabled ? record.trialStartUtc : 0;
      const respTrialEnd = trialEnabled ? record.trialEndUtc : 0;
      const respSyncedKey = matchingPro ? String(matchingPro.key || '') : '';
      const respSyncedExpiry = matchingPro ? Number(matchingPro.expiryUtcMs || 0) : 0;

      // Check one-time 30h first-launch trial status on server (HWID + legacyHwid + Widevine locked)
      let firstTrialRec = null;
      try {
        const ftCalls = [
          dbGetJson(`flowly:first30h:${appId}:${hwid}`, null),
          (legacyHwid && legacyHwid !== hwid) ? dbGetJson(`flowly:first30h:${appId}:${legacyHwid}`, null) : Promise.resolve(null),
          (widevineHash && widevineHash.length >= 8) ? dbGetJson(`flowly:first30h_wdv:${appId}:${widevineHash}`, null) : Promise.resolve(null),
        ];
        const [ftH, ftL, ftW] = await Promise.all(ftCalls);
        firstTrialRec = ftW || ftH || ftL || null;
      } catch (_) {}

      const respSig = signCheckinResponse({
        appId,
        hwid,
        serverNowUtc,
        clientNonce,
        trialEnabled: Boolean(trialEnabled),
        trialStartUtc: respTrialStart,
        trialEndUtc: respTrialEnd,
        activeKeyRevoked,
        syncedKey: respSyncedKey,
        syncedExpiry: respSyncedExpiry,
        blocked: false,
      });

      return res.status(200).json({
        success: true,
        appId,
        hwid,
        serverNowUtc,
        clientNonce,
        respSig,
        trialEnabled: Boolean(trialEnabled),
        trialStartUtc: respTrialStart,
        trialEndUtc: respTrialEnd,
        trialRemainingMs: effectiveTrialRemainingMs,
        firstTrialAvailable: !firstTrialRec,
        firstTrialUsed: Boolean(firstTrialRec),
        firstTrialExpiryUtc: firstTrialRec ? Number(firstTrialRec.expiryUtcMs || 0) : 0,
        lastResetId: record.lastResetId || '',
        resetAppliedNow,
        activeKeyRevoked,
        revokedKeys,
        syncedProKey: matchingPro ? {
          key: matchingPro.key,
          planCode: matchingPro.planCode,
          expiryUtcMs: matchingPro.expiryUtcMs,
        } : null,
        eventConfig: sanitizedEvent,
        resetConfig: sanitizedReset,
        updateInfo,
        ...status,
      });
    }

    if (action === 'activate_key') {
      const actRl = await checkRateLimit(`act:${clientIp}`, 35, 600);
      if (!actRl.allowed) {
        return res.status(429).json({
          success: false,
          reason: `Thử kích hoạt quá nhiều lần! Vui lòng đợi ${actRl.retryAfterSec}s.`,
          serverNowUtc,
        });
      }
      const key = activeKey;
      if (!key) {
        return res.status(400).json({ success: false, error: 'Thiếu Mã Key', reason: 'Vui lòng nhập Mã Key', serverNowUtc });
      }
      if (revokedKeys.includes(key)) {
        return res.status(403).json({ success: false, reason: 'Mã Key này đã bị Admin thu hồi!', revoked: true, serverNowUtc });
      }

      // 1) Check Per-App Event Key first (ZERO HWID lock — works on EVERY device)
      if (sanitizedEvent.active && sha256Hex(key) === sanitizedEvent.keySha256) {
        const deviceSlot = hwid || widevineHash || 'GLOBAL_DEVICE';
        const trialKey = `flowly:trial:${appId}:${deviceSlot}`;
        const existingRec = (await dbGetJson(trialKey, {})) || {};
        const prevEventClaims = existingRec.eventClaims || {};
        let expiryUtcMs = Number(prevEventClaims[sanitizedEvent.keySha256] || 0);
        if (!expiryUtcMs) {
          const durMs = Math.max(1, sanitizedEvent.durationHours) * 3600 * 1000;
          expiryUtcMs = serverNowUtc + durMs;
          if (sanitizedEvent.expiresAtUtc > 0) {
            expiryUtcMs = Math.min(expiryUtcMs, sanitizedEvent.expiresAtUtc);
          }
          prevEventClaims[sanitizedEvent.keySha256] = expiryUtcMs;
          await dbSetJson(trialKey, { ...existingRec, appId, hwid: deviceSlot, eventClaims: prevEventClaims, lastSeenUtc: serverNowUtc });
        }
        if (expiryUtcMs <= serverNowUtc) {
          return res.status(400).json({ success: false, reason: 'Thời gian sử dụng Key Sự Kiện này đã hết hạn trên thiết bị của bạn!', serverNowUtc });
        }
        const evPlan = `EVENT_${sanitizedEvent.durationHours}H`;
        const evSig = signActivateResponse({
          appId,
          hwid: deviceSlot,
          serverNowUtc,
          clientNonce,
          tier: 'PRO_EVENT',
          key,
          plan: evPlan,
          expiryUtcMs,
          isAllApps: false,
        });
        return res.status(200).json({
          success: true,
          tier: 'PRO_EVENT',
          appId,
          hwid: deviceSlot,
          key,
          plan: evPlan,
          expiryUtcMs,
          serverNowUtc,
          clientNonce,
          respSig: evSig,
          message: `Kích hoạt Key Sự Kiện PRO cho ${APPS[appId].name} (${sanitizedEvent.durationHours}h) thành công trên mọi thiết bị!`,
        });
      }

      if (!hwid) {
        return res.status(400).json({ success: false, error: 'Thiếu HWID thiết bị', reason: 'Thiếu HWID thiết bị', serverNowUtc });
      }

      // 1B) Check 2000-Follower Random PRO Event Pool (FLOW2K-XXXX-XXXX) -> 1-Device Strict Full PRO!
      if (key.startsWith('FLOW2K-')) {
        const pool = await getOrInitEvent2kPool();
        const allKeys = Array.isArray(pool.keys) ? pool.keys : [];
        const idx = allKeys.findIndex((k) => k && String(k.code || '').toUpperCase() === key);
        if (idx < 0) {
          return res.status(400).json({ success: false, reason: 'Mã Key Sự Kiện 2000 Follower không tồn tại!', serverNowUtc });
        }
        const entry = allKeys[idx];
        if (entry.revoked) {
          return res.status(403).json({ success: false, reason: 'Mã Key này đã bị Admin thu hồi!', revoked: true, serverNowUtc });
        }

        const durationDays = Math.max(7, Math.min(60, Number(entry.durationDays || 7)));
        const durationLabel = formatEvent2kDuration(durationDays);
        const evPlan = `${durationDays}D`;

        if (entry.claimed) {
          const badBoundPlaceholders = new Set([
            'FLOWOPTIMIZE', 'FLOWOP', 'FLOWZ', 'FLOWS', 'FLOWMAX', 'FLOWCORE', 'FLOWEXTRA', 'FLOWULTRA', 'FLOWENGINE',
            'TEST', '1234', '12345', 'NONE', 'NULL', 'UNKNOWN', 'ADMIN', 'GUEST', 'DEMO'
          ]);
          const boundNorm = normalizeHwid(entry.boundHwid);
          const isPlaceholderBound = !boundNorm || badBoundPlaceholders.has(boundNorm) || !boundNorm.includes('_');
          const sameDev = (
            isPlaceholderBound ||
            boundNorm === hwid ||
            (legacyHwid && boundNorm === legacyHwid) ||
            (Array.isArray(entry.boundHwids) && entry.boundHwids.some((h) => normalizeHwid(h) === hwid || (legacyHwid && normalizeHwid(h) === legacyHwid))) ||
            (widevineHash && widevineHash.length >= 8 && entry.boundWidevineHash === widevineHash)
          );
          if (!sameDev) {
            return res.status(403).json({
              success: false,
              reason: `❌ Mã Key Sự Kiện 2000 Follower này đã được nhập và khóa cứng trên thiết bị khác (${entry.boundHwid})! Mỗi key chỉ dùng duy nhất cho 1 thiết bị.`,
              serverNowUtc,
            });
          }
          const finalExp = Number(entry.expiryUtcMs || 0);
          if (finalExp <= serverNowUtc) {
            return res.status(400).json({ success: false, reason: `Mã Key Sự Kiện 2000 Follower (${durationLabel}) này đã hết hạn!`, serverNowUtc });
          }

          let poolDirty = false;
          if (isPlaceholderBound && hwid && hwid.includes('_')) {
            entry.boundHwid = hwid;
            poolDirty = true;
          }
          if (!Array.isArray(entry.boundHwids)) {
            entry.boundHwids = [entry.boundHwid].filter(Boolean);
            poolDirty = true;
          }
          if (hwid && !entry.boundHwids.some((h) => normalizeHwid(h) === hwid)) {
            entry.boundHwids.push(hwid);
            poolDirty = true;
          }
          if (legacyHwid && !entry.boundHwids.some((h) => normalizeHwid(h) === legacyHwid)) {
            entry.boundHwids.push(legacyHwid);
            poolDirty = true;
          }
          if (widevineHash && widevineHash.length >= 8 && !entry.boundWidevineHash) {
            entry.boundWidevineHash = widevineHash;
            poolDirty = true;
          }
          if (poolDirty) {
            allKeys[idx] = entry;
            pool.keys = allKeys;
            await dbSetJson(EVENT_2K_KEY, pool);
          }

          const issuedKeys = (await dbGetJson('flowly:issued_keys', [])) || [];
          const recIdx = issuedKeys.findIndex((k) => k && String(k.key || '').toUpperCase() === key);
          if (recIdx >= 0) {
            const rec = issuedKeys[recIdx];
            if (isPlaceholderBound && hwid && hwid.includes('_')) rec.hwid = hwid;
            if (!Array.isArray(rec.hwids)) rec.hwids = [rec.hwid].filter(Boolean);
            if (!rec.hwids.some((h) => normalizeHwid(h) === hwid)) rec.hwids.push(hwid);
            if (legacyHwid && !rec.hwids.some((h) => normalizeHwid(h) === legacyHwid)) rec.hwids.push(legacyHwid);
            if (widevineHash && widevineHash.length >= 8) {
              if (!rec.widevineHash) rec.widevineHash = widevineHash;
              if (!Array.isArray(rec.widevineHashes)) rec.widevineHashes = [];
              if (!rec.widevineHashes.includes(widevineHash)) rec.widevineHashes.push(widevineHash);
            }
            rec.lastActivatedAtUtc = serverNowUtc;
            issuedKeys[recIdx] = rec;
            await dbSetJson('flowly:issued_keys', issuedKeys.slice(0, 800));
            await dbHsetJson('flowly:keys_map', key, rec);
          }

          const actSig = signActivateResponse({
            appId: 'all',
            hwid,
            serverNowUtc,
            clientNonce,
            tier: 'PRO_SHOP',
            key: entry.code,
            plan: evPlan,
            expiryUtcMs: finalExp,
            isAllApps: true,
          });
          return res.status(200).json({
            success: true,
            tier: 'PRO_SHOP',
            appId: 'all',
            isAllApps: true,
            hwid,
            key: entry.code,
            plan: evPlan,
            expiryUtcMs: finalExp,
            serverNowUtc,
            clientNonce,
            respSig: actSig,
            message: `👑 Khôi phục Key PRO Sự Kiện 2000 Follower (${durationLabel} • Full 4 App & Bản Update Sau) thành công trên thiết bị ${hwid}!`,
          });
        }

        // First-time direct claim inside App
        if (!isEvent2kActive(pool)) {
          return res.status(403).json({ success: false, reason: '🔥 Sự Kiện 2.000 Follower đã kết thúc (0/60 lượt random)!', serverNowUtc });
        }
        const alreadyOther = allKeys.find((k) => k && k.claimed && (
          normalizeHwid(k.boundHwid) === hwid ||
          (widevineHash && widevineHash.length >= 8 && k.boundWidevineHash === widevineHash)
        ));
        if (alreadyOther) {
          return res.status(403).json({
            success: false,
            reason: `⚠️ Thiết bị ${hwid} đã kích hoạt 1 Key Sự Kiện 2000 Follower (${alreadyOther.code}) trước đó rồi! Mỗi thiết bị chỉ được nhập 1 key sự kiện.`,
            serverNowUtc,
          });
        }

        const keyLockOk = await dbSetNx(`flowly:ev2k:key:${entry.code}`, hwid, 86400 * 365);
        if (!keyLockOk) {
          return res.status(403).json({
            success: false,
            reason: '❌ Mã Key Sự Kiện 2000 Follower này vừa được thiết bị khác sử dụng!',
            serverNowUtc,
          });
        }
        await dbSetNx(`flowly:ev2k:dev:${hwid}`, entry.code, 86400 * 365);

        const expiryUtcMs = serverNowUtc + durationDays * 86400 * 1000;
        const nonce4 = crypto.randomBytes(2).toString('hex').toUpperCase();
        const proKey = signProKey('all', hwid, evPlan, nonce4);

        entry.claimed = true;
        entry.boundHwid = hwid;
        entry.boundWidevineHash = widevineHash || '';
        entry.claimedAtUtc = serverNowUtc;
        entry.expiryUtcMs = expiryUtcMs;
        entry.claimChannel = 'APP_DIRECT';
        allKeys[idx] = entry;
        pool.keys = allKeys;
        pool.updatedAtUtc = serverNowUtc;
        await dbSetJson(EVENT_2K_KEY, pool);

        const issuedRecord = {
          key: entry.code,
          proKey,
          oldKeys: [proKey],
          appId: 'all',
          allApps: true,
          hwid,
          hwids: [hwid],
          widevineHash: widevineHash || undefined,
          widevineHashes: widevineHash ? [widevineHash] : undefined,
          planCode: evPlan,
          planName: `🎁 Event 2000 Follower PRO (${durationLabel} • Full 4 App)`,
          phone: 'Event 2000 Follower',
          price: 0,
          orderCode: `EV2K_${String(entry.slot).padStart(2, '0')}`,
          source: 'EVENT_2000_FOLLOWER',
          eventId: 'EVENT_2000_FOLLOWER',
          durationDays,
          noHwidChange: true,
          hwidChanges: 1,
          createdAtUtc: serverNowUtc,
          expiryUtcMs,
          revoked: false,
        };
        const issuedKeys = (await dbGetJson('flowly:issued_keys', [])) || [];
        issuedKeys.unshift(issuedRecord);
        await dbSetJson('flowly:issued_keys', issuedKeys.slice(0, 800));
        await dbHsetJson('flowly:keys_map', entry.code, issuedRecord);

        const actSig = signActivateResponse({
          appId: 'all',
          hwid,
          serverNowUtc,
          clientNonce,
          tier: 'PRO_SHOP',
          key: entry.code,
          plan: evPlan,
          expiryUtcMs,
          isAllApps: true,
        });
        return res.status(200).json({
          success: true,
          tier: 'PRO_SHOP',
          appId: 'all',
          isAllApps: true,
          hwid,
          key: entry.code,
          plan: evPlan,
          expiryUtcMs,
          serverNowUtc,
          clientNonce,
          respSig: actSig,
          message: `🎉 Chúc mừng! Kích hoạt thành công Key PRO Sự Kiện 2000 Follower (${durationLabel} • Full 4 App & Tải Trực Tiếp) khóa cố định cho thiết bị ${hwid}!`,
        });
      }

      // 1C) Check Admin Key minted without pre-set Phone/HWID (<PREFIX>-ADM-<PLAN>-<RAND6>-<SIG4>)
      const preIssuedForAdmin = await loadAndNormalizeIssuedKeys();
      let adminIdx = preIssuedForAdmin.findIndex((k) => k && String(k.key || '').toUpperCase() === key && (k.isAdminKey || /-ADM-/i.test(String(k.key || ''))));
      let adminRec = adminIdx >= 0 ? preIssuedForAdmin[adminIdx] : null;
      if (!adminRec && /-ADM-/i.test(key)) {
        const mappedAdm = await dbHgetJson('flowly:keys_map', key, null);
        if (mappedAdm && (mappedAdm.isAdminKey || /-ADM-/i.test(String(mappedAdm.key || '')))) {
          adminRec = mappedAdm;
        }
      }
      if (adminRec) {
        if (adminRec.revoked || revokedKeys.includes(key)) {
          return res.status(403).json({ success: false, reason: 'Mã Key Admin này đã bị thu hồi!', revoked: true, serverNowUtc });
        }
        const isComboAllAdm = Boolean(adminRec.allApps === true || adminRec.appId === 'all' || key.startsWith('FLOWALL-'));
        const appAllowedAdm = isComboAllAdm ||
          adminRec.appId === appId ||
          (appId === 'flowmax' && (adminRec.appId === 'flowextra' || adminRec.appId === 'flowultra'));
        if (!appAllowedAdm) {
          const targetName = APPS[adminRec.appId]?.name || adminRec.appId;
          return res.status(400).json({
            success: false,
            reason: `Key Admin này chỉ dành riêng cho ứng dụng ${targetName}, không dùng được cho ${APPS[appId].name}!`,
            serverNowUtc,
          });
        }

        const admPlan = String(adminRec.planCode || '30D').toUpperCase();
        const isLifeAdm = admPlan === 'LIFE';
        let finalExpAdm = Number(adminRec.expiryUtcMs || 0);
        if (finalExpAdm > 0 && finalExpAdm <= serverNowUtc) {
          return res.status(400).json({ success: false, reason: 'Mã Key Admin này đã hết hạn sử dụng!', serverNowUtc });
        }

        if (adminRec.allowAnyHwid) {
          // Multi-device unbound Admin Key: allow any device without HWID lock
          if (!finalExpAdm) {
            finalExpAdm = isLifeAdm ? 4102444800000 : serverNowUtc + Math.max(1, Number(adminRec.durationHours || 168)) * 3600 * 1000;
            adminRec.expiryUtcMs = finalExpAdm;
          }
          if (!Array.isArray(adminRec.activatedHwids)) adminRec.activatedHwids = [];
          if (hwid && !adminRec.activatedHwids.includes(hwid)) {
            adminRec.activatedHwids = [...adminRec.activatedHwids, hwid].slice(-50);
          }
          adminRec.lastActivatedAtUtc = serverNowUtc;
        } else {
          // First-device auto-bind Admin Key: lock cleanly to the first phone that activates it
          const existingBound = normalizeHwid(adminRec.hwid || '');
          if (!existingBound) {
            const bindLockOk = await dbSetNx(`flowly:admkey:bind:${key}`, hwid, 86400 * 365);
            if (!bindLockOk) {
              const latestRec = await dbHgetJson('flowly:keys_map', key, adminRec);
              const boundByOther = normalizeHwid(latestRec?.hwid || '');
              if (boundByOther && boundByOther !== hwid) {
                return res.status(403).json({
                  success: false,
                  reason: `❌ Key Admin này vừa được kích hoạt trên thiết bị khác (${boundByOther})!`,
                  serverNowUtc,
                });
              }
            }
            adminRec.hwid = hwid;
            adminRec.hwids = Array.from(new Set([hwid, legacyHwid].filter(Boolean)));
            if (widevineHash && widevineHash.length >= 8) {
              adminRec.widevineHash = widevineHash;
              adminRec.widevineHashes = [widevineHash];
            }
            if (!finalExpAdm) {
              finalExpAdm = isLifeAdm
                ? 4102444800000
                : serverNowUtc + Math.max(1, Number(adminRec.durationHours || 168)) * 3600 * 1000;
              adminRec.expiryUtcMs = finalExpAdm;
            }
            adminRec.firstActivatedAtUtc = serverNowUtc;
            adminRec.lastActivatedAtUtc = serverNowUtc;
          } else {
            const sameDevAdm = Boolean(
              existingBound === hwid ||
              (legacyHwid && existingBound === legacyHwid) ||
              (Array.isArray(adminRec.hwids) && adminRec.hwids.some((h) => h && (normalizeHwid(h) === hwid || (legacyHwid && normalizeHwid(h) === legacyHwid)))) ||
              (widevineHash && widevineHash.length >= 8 && (
                adminRec.widevineHash === widevineHash ||
                (Array.isArray(adminRec.widevineHashes) && adminRec.widevineHashes.includes(widevineHash))
              ))
            );
            if (!sameDevAdm) {
              return res.status(403).json({
                success: false,
                reason: `❌ Key Admin này đã được kích hoạt và khóa cho thiết bị khác (${existingBound})!`,
                serverNowUtc,
              });
            }
            if (!Array.isArray(adminRec.hwids)) adminRec.hwids = [existingBound];
            if (hwid && !adminRec.hwids.some((h) => normalizeHwid(h) === hwid)) adminRec.hwids.push(hwid);
            if (legacyHwid && !adminRec.hwids.some((h) => normalizeHwid(h) === legacyHwid)) adminRec.hwids.push(legacyHwid);
            if (widevineHash && widevineHash.length >= 8) {
              if (!adminRec.widevineHash) adminRec.widevineHash = widevineHash;
              if (!Array.isArray(adminRec.widevineHashes)) adminRec.widevineHashes = [];
              if (!adminRec.widevineHashes.includes(widevineHash)) adminRec.widevineHashes.push(widevineHash);
            }
            if (!finalExpAdm) {
              finalExpAdm = isLifeAdm
                ? 4102444800000
                : serverNowUtc + Math.max(1, Number(adminRec.durationHours || 168)) * 3600 * 1000;
              adminRec.expiryUtcMs = finalExpAdm;
            }
            adminRec.lastActivatedAtUtc = serverNowUtc;
          }
        }

        if (adminIdx >= 0) {
          preIssuedForAdmin[adminIdx] = adminRec;
        } else {
          preIssuedForAdmin.unshift(adminRec);
        }
        await dbSetJson('flowly:issued_keys', preIssuedForAdmin.slice(0, 800));
        await dbHsetJson('flowly:keys_map', key, adminRec);

        const respAppIdAdm = isComboAllAdm ? 'all' : appId;
        const admSig = signActivateResponse({
          appId: respAppIdAdm,
          hwid,
          serverNowUtc,
          clientNonce,
          tier: 'PRO_SHOP',
          key,
          plan: admPlan,
          expiryUtcMs: finalExpAdm,
          isAllApps: isComboAllAdm,
        });
        return res.status(200).json({
          success: true,
          tier: 'PRO_SHOP',
          appId: respAppIdAdm,
          isAllApps: isComboAllAdm,
          hwid,
          key,
          plan: admPlan,
          expiryUtcMs: finalExpAdm,
          serverNowUtc,
          clientNonce,
          respSig: admSig,
          message: `👑 Kích hoạt Key Admin PRO (${adminRec.planName || admPlan}) thành công${adminRec.allowAnyHwid ? ' (Đa thiết bị)' : ` trên thiết bị ${hwid}`}!`,
        });
      }

      // 2) Check cryptographically signed VIP / PRO key (allow migrated HWID verification via issued_keys)
      const verified = verifySignedKeyFormat(key, appId, hwid, { ignoreHwidMismatch: true });
      if (!verified.valid) {
        return res.status(400).json({ success: false, reason: verified.reason, serverNowUtc });
      }

      // Check server issued_keys (including migrated oldKey / oldKeys and same-device widevineHash)
      const issuedKeys = await loadAndNormalizeIssuedKeys();
      const foundIssued = issuedKeys.find((k) => {
        if (!k) return false;
        const kKey = String(k.key || '').toUpperCase();
        const kOld = String(k.oldKey || '').toUpperCase();
        const kOlds = Array.isArray(k.oldKeys) ? k.oldKeys.map((x) => String(x || '').toUpperCase()) : [];
        return kKey === key || kOld === key || kOlds.includes(key);
      });
      if (foundIssued && (foundIssued.revoked || revokedKeys.includes(String(foundIssued.key || '').toUpperCase()))) {
        return res.status(403).json({ success: false, reason: 'Mã Key này đã bị Admin thu hồi!', revoked: true, serverNowUtc });
      }

      // If key string HWID != current app HWID, allow if legacyHwid matches origin, or server DB already migrated to this HWID or matches same physical widevineHash
      if (verified.hwidMatched === false) {
        const legacyMatchedOrigin = Boolean(
          legacyHwid && verified.keyOriginHwid && normalizeHwid(verified.keyOriginHwid) === legacyHwid
        );
        const dbAuthorizesHwid = Boolean(
          legacyMatchedOrigin || (
            foundIssued && (
              normalizeHwid(foundIssued.hwid) === hwid ||
              (legacyHwid && normalizeHwid(foundIssued.hwid) === legacyHwid) ||
              (Array.isArray(foundIssued.hwids) && foundIssued.hwids.some((h) => normalizeHwid(h) === hwid || (legacyHwid && normalizeHwid(h) === legacyHwid))) ||
              (widevineHash && widevineHash.length >= 8 && (
                foundIssued.widevineHash === widevineHash ||
                (Array.isArray(foundIssued.widevineHashes) && foundIssued.widevineHashes.includes(widevineHash))
              ))
            )
          )
        );
        if (!dbAuthorizesHwid) {
          return res.status(400).json({
            success: false,
            reason: `Key này chỉ được kích hoạt trên 1 thiết bị (${verified.keyOriginHwid}), không khớp với máy hiện tại (${hwid})!`,
            serverNowUtc,
          });
        }
      }

      let finalExpiryMs = verified.expiryUtcMs;
      let resolvedKey = key;
      const isLifeComboSave = Boolean(verified.isAllApps);
      if (foundIssued) {
        if (foundIssued.expiryUtcMs) {
          finalExpiryMs = Number(foundIssued.expiryUtcMs);
        }
        if (foundIssued.key && normalizeHwid(foundIssued.hwid) === hwid) {
          resolvedKey = String(foundIssued.key).toUpperCase();
        }
        let dirty = false;
        if (!Array.isArray(foundIssued.hwids)) {
          foundIssued.hwids = [foundIssued.hwid].filter(Boolean);
          dirty = true;
        }
        if (hwid && !foundIssued.hwids.some((h) => normalizeHwid(h) === hwid)) {
          foundIssued.hwids.push(hwid);
          dirty = true;
        }
        if (legacyHwid && !foundIssued.hwids.some((h) => normalizeHwid(h) === legacyHwid)) {
          foundIssued.hwids.push(legacyHwid);
          dirty = true;
        }
        if (widevineHash && widevineHash.length >= 8) {
          if (!foundIssued.widevineHash) {
            foundIssued.widevineHash = widevineHash;
            dirty = true;
          }
          if (!Array.isArray(foundIssued.widevineHashes)) foundIssued.widevineHashes = [];
          if (!foundIssued.widevineHashes.includes(widevineHash)) {
            foundIssued.widevineHashes.push(widevineHash);
            dirty = true;
          }
        }
        if (dirty || isLifeComboSave) {
          foundIssued.lastActivatedAtUtc = serverNowUtc;
          await dbSetJson('flowly:issued_keys', issuedKeys.slice(0, 800));
        }
      }

      // Anti-KeyGen Check: PRO_SHOP keys MUST exist in server database (issued_keys, keys_map, or completed orders)
      if (verified.tier === 'PRO_SHOP' && !foundIssued) {
        const mapRecCheck = await dbHgetJson('flowly:keys_map', key, null);
        let orderRecCheck = null;
        if (!mapRecCheck) {
          const allOrders = (await dbGetJson('flowly:orders', [])) || [];
          orderRecCheck = allOrders.find((o) => o && o.status === 'COMPLETED' && String(o.key || '').toUpperCase() === key);
        }
        if (!mapRecCheck && !orderRecCheck) {
          return res.status(403).json({
            success: false,
            error: 'UNREGISTERED_PRO_KEY',
            reason: '🔒 Mã Key PRO không tồn tại trên máy chủ bản quyền FlowEngine (chống Key giả / KeyGen lậu)! Vui lòng mua gói chính chủ tại Shop hoặc liên hệ Admin.',
            serverNowUtc,
          });
        }
        if (mapRecCheck && mapRecCheck.revoked) {
          return res.status(403).json({ success: false, reason: 'Mã Key này đã bị Admin thu hồi!', revoked: true, serverNowUtc });
        }
      }

      // Anti-KeyGen Check for VIP_FREE (30H): reject far-future expiry or newly forged keys not issued by mint_vip
      if (verified.tier === 'VIP_FREE') {
        if (finalExpiryMs > serverNowUtc + 31 * 3600 * 1000) {
          return res.status(403).json({
            success: false,
            error: 'FORGED_VIP_EXPIRY',
            reason: '🔒 Mã Key VIP 30h không hợp lệ (sai thời hạn chuẩn 30 giờ)! Vui lòng lấy Key tại getkey.html.',
            serverNowUtc,
          });
        }
        const vipHash24 = sha256Hex(resolvedKey).slice(0, 24);
        const vipMintRec = await dbGetJsonEx(`flowly:vip_minted:${vipHash24}`, null);
        const prevVip = await dbGetJsonEx(`flowly:vip_seen:${vipHash24}`, null);
        let strictSince = await dbGetJson('flowly:vip_strict_since_v1', 0);
        if (!strictSince) {
          strictSince = serverNowUtc;
          await dbSetJson('flowly:vip_strict_since_v1', strictSince);
        }
        const approxMintMs = finalExpiryMs - 30 * 3600 * 1000;
        if (!vipMintRec && !prevVip && approxMintMs >= Number(strictSince) - 60000) {
          return res.status(403).json({
            success: false,
            error: 'UNREGISTERED_VIP_KEY',
            reason: '🔒 Mã Key VIP 30h chưa được cấp qua cổng vượt link chính chủ! Vui lòng lấy Key tại getkey.html.',
            serverNowUtc,
          });
        }
        if (prevVip && Number(prevVip.boundVersionCode || 0) > 0 && appVersionCode > 0 && appVersionCode > Number(prevVip.boundVersionCode)) {
          return res.status(403).json({
            success: false,
            error: 'VIP_KEY_OLD_VERSION',
            reason: '🔄 Bạn vừa cập nhật lên bản mới! Mã Key VIP 30H của bản cũ đã hết hiệu lực — vui lòng bấm Lấy Key Mới (30H) cho bản này (Khách Key PRO được tự động giữ nguyên bản quyền).',
            serverNowUtc,
          });
        }
        if (prevVip && Number(prevVip.expiryUtcMs || 0) > 0) {
          finalExpiryMs = Math.min(finalExpiryMs, Number(prevVip.expiryUtcMs));
          if (!Number(prevVip.boundVersionCode || 0) && appVersionCode > 0) {
            await dbSetJsonEx(`flowly:vip_seen:${vipHash24}`, { ...prevVip, boundVersionCode: appVersionCode }, 36 * 3600);
          }
        } else {
          await dbSetJsonEx(`flowly:vip_seen:${vipHash24}`, { expiryUtcMs: finalExpiryMs, hwid, appId, boundVersionCode: appVersionCode || 0 }, 36 * 3600);
        }
      }

      if (finalExpiryMs <= serverNowUtc) {
        return res.status(400).json({ success: false, reason: 'Mã Key đã hết hạn!', serverNowUtc });
      }

      const isLifeCombo = Boolean(verified.isAllApps);
      let activatedMsg = 'Kích hoạt Key PRO thành công!';
      if (isLifeCombo) {
        if (verified.plan === 'LIFE') {
          activatedMsg = 'Kích hoạt thành công Gói Vĩnh Viễn Full Bảo Hành Trọn Đời (Full 4 App: FlowZ, FlowOptimize, FlowS, FlowMax)!';
        } else if (verified.plan === '1Y' || verified.plan === '365D') {
          activatedMsg = 'Kích hoạt thành công Gói 12 Tháng 365 Ngày (Mở khóa toàn bộ 4 App: FlowZ, FlowOptimize, FlowS, FlowMax)!';
        } else if (verified.plan === '90D') {
          activatedMsg = 'Kích hoạt thành công Gói 3 Tháng 90 Ngày (Mở khóa toàn bộ 4 App: FlowZ, FlowOptimize, FlowS, FlowMax)!';
        } else if (verified.plan === '30D') {
          activatedMsg = 'Kích hoạt thành công Gói 30 Ngày (Mở khóa toàn bộ 4 App: FlowZ, FlowOptimize, FlowS, FlowMax)!';
        } else if (verified.plan === '7D') {
          activatedMsg = 'Kích hoạt thành công Gói 7 Ngày (Mở khóa toàn bộ 4 App: FlowZ, FlowOptimize, FlowS, FlowMax)!';
        } else if (verified.plan === '1D') {
          activatedMsg = 'Kích hoạt thành công Gói 1 Ngày 24 Giờ (Mở khóa toàn bộ 4 App: FlowZ, FlowOptimize, FlowS, FlowMax)!';
        } else {
          activatedMsg = 'Kích hoạt thành công Key Combo Full 4 App FlowEngine!';
        }
      } else if (verified.tier === 'VIP_FREE') {
        activatedMsg = `Kích hoạt Key VIP 30 Giờ Đơn App (${APPS[appId].name} • khóa 1 thiết bị) thành công!`;
      } else if (verified.tier === 'PRO_SHOP') {
        const singleLabel = verified.plan === 'LIFE'
          ? 'Vĩnh Viễn'
          : ((verified.plan === '365D' || verified.plan === '1Y')
            ? '12 Tháng'
            : (verified.plan === '90D' ? '3 Tháng' : (verified.plan === '30D' ? '1 Tháng' : '7 Ngày')));
        activatedMsg = `Kích hoạt thành công Key ${singleLabel} Đơn App (${APPS[appId].name})!`;
      }

      const respAppId = isLifeCombo ? 'all' : appId;
      const actSig = signActivateResponse({
        appId: respAppId,
        hwid,
        serverNowUtc,
        clientNonce,
        tier: verified.tier,
        key: resolvedKey,
        plan: verified.plan,
        expiryUtcMs: finalExpiryMs,
        isAllApps: isLifeCombo,
      });

      return res.status(200).json({
        success: true,
        tier: verified.tier,
        appId: respAppId,
        isAllApps: isLifeCombo,
        hwid,
        key: resolvedKey,
        plan: verified.plan,
        expiryUtcMs: finalExpiryMs,
        serverNowUtc,
        clientNonce,
        respSig: actSig,
        message: activatedMsg,
      });
    }

    // 3) Action: verify_vip (Mở khóa tải trực tiếp 4 App không cần vượt link cho thành viên PRO)
    if (action === 'verify_vip') {
      const rawQ = String(req.query?.q || body.q || '').trim();
      const inKey = String(body.key || req.query?.key || '').trim();
      const inHwid = String(body.hwid || req.query?.hwid || '').trim();
      const inPhone = String(body.phone || req.query?.phone || '').trim();
      const inOrder = String(body.order || req.query?.order || '').trim();

      // Tập hợp tất cả các chuỗi tìm kiếm có thể người dùng nhập vào (chống trường hợp nhập nhầm ô)
      const rawCandidates = [rawQ, inKey, inHwid, inPhone, inOrder].filter(Boolean);
      const searchTokens = Array.from(new Set(rawCandidates));

      const issuedKeys = await loadAndNormalizeIssuedKeys();
      const orders = (await dbGetJson('flowly:orders', [])) || [];

      let foundRecord = null;
      let matchedOrder = null;

      // 1. Thử tìm trong issued_keys theo Key, HWID, hoặc Số điện thoại
      for (const token of searchTokens) {
        const tokenUpper = token.toUpperCase();
        const tokenKey = sanitizeKeyInput(token);
        const tokenHwid = normalizeHwid(token);
        const tokenPhone = token.replace(/[^0-9]/g, '');

        foundRecord = issuedKeys.find((k) => {
          if (!k) return false;
          if (k.revoked || revokedKeys.includes(String(k.key || '').toUpperCase())) return false;
          if (k.expiryUtcMs && Number(k.expiryUtcMs) <= serverNowUtc) return false;

          const kKey = String(k.key || '').toUpperCase();
          const kHwid = String(k.hwid || '').toUpperCase();
          const kPhone = String(k.phone || '').replace(/[^0-9]/g, '');

          if (tokenKey && (kKey === tokenKey || String(k.oldKey || '').toUpperCase() === tokenKey || (Array.isArray(k.oldKeys) && k.oldKeys.some(ok => String(ok).toUpperCase() === tokenKey)))) return true;
          if (tokenHwid && tokenHwid.length >= 4 && ((kHwid && kHwid === tokenHwid) || (k.oldHwid && String(k.oldHwid).toUpperCase() === tokenHwid) || (Array.isArray(k.hwids) && k.hwids.includes(tokenHwid)))) return true;
          if (tokenPhone && tokenPhone.length >= 8 && kPhone.length >= 8 && (kPhone === tokenPhone || kPhone.includes(tokenPhone))) return true;
          return false;
        });

        if (foundRecord) break;
      }

      // 1B. Fallback tra trực tiếp trong flowly:keys_map (hỗ trợ Admin Key kể cả khi issued_keys vượt 800 bản ghi)
      if (!foundRecord) {
        for (const token of searchTokens) {
          const tokenKey = sanitizeKeyInput(token);
          if (!tokenKey || tokenKey.length < 8 || /-VIP-/i.test(tokenKey)) continue;
          const mapRec = await dbHgetJson('flowly:keys_map', tokenKey, null);
          if (mapRec && !mapRec.revoked && !revokedKeys.includes(String(mapRec.key || '').toUpperCase()) && (!mapRec.expiryUtcMs || Number(mapRec.expiryUtcMs) > serverNowUtc)) {
            foundRecord = mapRec;
            break;
          }
        }
      }

      // 2. Nếu chưa thấy trong issued_keys, tìm trong flowly:orders (đơn hàng đã hoàn thành COMPLETED)
      if (!foundRecord) {
        for (const token of searchTokens) {
          const tokenUpper = token.toUpperCase();
          const tokenKey = sanitizeKeyInput(token);
          const tokenHwid = normalizeHwid(token);
          const tokenPhone = token.replace(/[^0-9]/g, '');

          matchedOrder = orders.find((o) => {
            if (!o || o.status !== 'COMPLETED') return false;
            if (o.key && revokedKeys.includes(String(o.key || '').toUpperCase())) return false;
            if (o.expiryUtcMs && Number(o.expiryUtcMs) <= serverNowUtc) return false;

            const oCode = String(o.orderCode || '').toUpperCase();
            const oMemo = String(o.memo || '').toUpperCase();
            const oKey = String(o.key || '').toUpperCase();
            const oHwid = String(o.hwid || '').toUpperCase();
            const oPhone = String(o.phone || '').replace(/[^0-9]/g, '');

            if (oCode === tokenUpper) return true;
            if (oMemo === tokenUpper) return true;
            if (tokenKey && (oKey === tokenKey || String(o.oldKey || '').toUpperCase() === tokenKey || (Array.isArray(o.oldKeys) && o.oldKeys.some(ok => String(ok).toUpperCase() === tokenKey)))) return true;
            if (tokenHwid && tokenHwid.length >= 4 && (oHwid === tokenHwid || String(o.oldHwid || '').toUpperCase() === tokenHwid || (Array.isArray(o.hwids) && o.hwids.includes(tokenHwid)))) return true;
            if (tokenPhone && tokenPhone.length >= 8 && (oPhone === tokenPhone || oPhone.includes(tokenPhone))) return true;
            return false;
          });

          if (matchedOrder) break;
        }

        if (matchedOrder) {
          // Tìm record tương ứng trong issued_keys hoặc dựng từ matchedOrder
          foundRecord = issuedKeys.find((k) => k && k.key === matchedOrder.key) || {
            key: matchedOrder.key,
            appId: matchedOrder.appId || 'all',
            planCode: matchedOrder.planCode || (matchedOrder.allApps ? 'LIFE' : 'PRO'),
            planName: matchedOrder.planName || 'Gói PRO Đã Kích Hoạt',
            hwid: matchedOrder.hwid,
            phone: matchedOrder.phone,
            hwidChanges: Math.max(matchedOrder.hwidChanges || 0, matchedOrder.changeHwidCount || 0),
            lastChangedAtUtc: matchedOrder.lastChangedAtUtc,
            allApps: matchedOrder.allApps ?? true,
            expiryUtcMs: matchedOrder.expiryUtcMs || 4102444800000,
          };
        }
      }

      // Chặn tuyệt đối Key VIP 30h miễn phí vượt link (-VIP-) khỏi FlowSpace+ & Cổng PRO
      const hasOnlyFree30h = searchTokens.length > 0 && searchTokens.every((tk) => /-VIP-/i.test(sanitizeKeyInput(tk)));
      if (hasOnlyFree30h) {
        return res.status(200).json({
          success: false,
          isVip: false,
          error: 'FREE_30H_NOT_ALLOWED',
          reason: '🔒 Key VIP 30H miễn phí không dùng được trong FlowSpace+! Chỉ chấp nhận Key PRO săn từ Event hoặc mua gói FlowEngine PRO.',
          serverNowUtc,
        });
      }

      // 3. Anti-KeyGen: offline-only signature fallback DISABLED so forged keys can NEVER unlock vip.html or FlowSpace+!
      const isCryptValid = false;
      const cryptInfo = null;

      // 4. Hỗ trợ cả Key PRO Sự Kiện Admin phát trong eventKeysMap (nếu đang còn hạn)
      if (!foundRecord && !isCryptValid) {
        try {
          const evMap = await getEventKeysMap();
          const evEntries = Object.entries(evMap || {});
          for (const token of searchTokens) {
            const cleanTk = sanitizeKeyInput(token);
            if (!cleanTk || cleanTk.length < 5 || /-VIP-/i.test(cleanTk)) continue;
            const tkHash = sha256Hex(cleanTk).toUpperCase();
            for (const [evScope, evObj] of evEntries) {
              if (!evObj || !evObj.active) continue;
              const exp = Number(evObj.expires_at_utc || 0);
              if (exp && serverNowUtc >= exp) continue;
              const plain = sanitizeKeyInput(evObj.key || '');
              const hashExpected = String(evObj.key_sha256 || (plain ? sha256Hex(plain) : '')).toUpperCase();
              if ((plain && cleanTk === plain) || (hashExpected && tkHash === hashExpected)) {
                foundRecord = {
                  key: cleanTk,
                  appId: evScope === 'all' ? 'all' : evScope,
                  allApps: true,
                  planCode: 'EVENT_PRO',
                  planName: `🎁 ${evObj.title || 'Key PRO Sự Kiện FlowEngine'}`,
                  hwid: inHwid ? normalizeHwid(inHwid) : 'EVENT_UNLOCKED',
                  phone: '',
                  source: 'EVENT_ADMIN_KEY',
                  noHwidChange: true,
                  expiryUtcMs: exp || (serverNowUtc + Number(evObj.duration_hours || 72) * 3600 * 1000),
                  revoked: false,
                };
                break;
              }
            }
            if (foundRecord) break;
          }
        } catch (_) {}
      }

      let dynCfg = {};
      let relMan = {};
      try { dynCfg = loadStaticConfig() || {}; } catch (_) { dynCfg = {}; }
      try { relMan = loadReleaseManifest() || {}; } catch (_) { relMan = {}; }
      const buildVipDownloads = () => {
        const toRaw = (u, fb) => (u ? u.replace('https://zslowcuong.github.io/bio/', 'https://raw.githubusercontent.com/zslowcuong/bio/main/') : fb);
        const mkUrl = (relObj, cfgObj, file) => {
          if (relObj && relObj.versionCode) return `https://zslowcuong.github.io/bio/${file}?v=${relObj.versionCode}`;
          if (cfgObj && cfgObj.destination_apk) return cfgObj.destination_apk;
          return `https://zslowcuong.github.io/bio/${file}`;
        };
        const fzUrl = mkUrl(relMan.flowz, dynCfg.flowz, 'FlowZ.apk');
        const foUrl = mkUrl(relMan.flowoptimize, dynCfg.flowoptimize, 'FlowOptimize.apk');
        const fsUrl = mkUrl(relMan.flows, dynCfg.flows, 'FlowS.apk');
        const fmUrl = mkUrl(relMan.flowmax, dynCfg.flowmax, 'FlowMax.apk');
        const ffUrl = mkUrl(relMan.flowflo, dynCfg.flowflo, 'FlowFlo.apk');
        const fnUrl = mkUrl(relMan.flownet, dynCfg.flownet, 'FlowNetVPN.apk');
        const fspUrl = mkUrl(relMan.flowspace, dynCfg.flowspace, 'FlowSpacePlus.apk');
        const fcUrl = mkUrl(relMan.flowcore, dynCfg.flowcore, 'FlowCore.apk');
        return {
          flowz: {
            name: `FlowZ VIP (${relMan.flowz?.version || dynCfg.flowz?.version || '4.4.0'})`,
            version: relMan.flowz?.version || dynCfg.flowz?.version || '',
            versionCode: relMan.flowz?.versionCode || dynCfg.flowz?.version_code || 0,
            sha256: relMan.flowz?.sha256 || '',
            directApk: fzUrl,
            gofile: toRaw(fzUrl, 'https://raw.githubusercontent.com/zslowcuong/bio/main/FlowZ.apk'),
            giftNotice: '🎁 Tặng kèm miễn phí dành riêng cho khách hàng mua KEY PRO!',
          },
          flowoptimize: {
            name: `FlowOp (${relMan.flowoptimize?.version || dynCfg.flowoptimize?.version || 'v4.1.2'})`,
            version: relMan.flowoptimize?.version || dynCfg.flowoptimize?.version || '',
            versionCode: relMan.flowoptimize?.versionCode || dynCfg.flowoptimize?.version_code || 0,
            sha256: relMan.flowoptimize?.sha256 || '',
            directApk: foUrl,
            gofile: toRaw(foUrl, 'https://raw.githubusercontent.com/zslowcuong/bio/main/FlowOptimize.apk'),
          },
          flows: {
            name: `FlowS (${relMan.flows?.version || dynCfg.flows?.version || 'v3.2.7'})`,
            version: relMan.flows?.version || dynCfg.flows?.version || '',
            versionCode: relMan.flows?.versionCode || dynCfg.flows?.version_code || 0,
            sha256: relMan.flows?.sha256 || '',
            directApk: fsUrl,
            gofile: toRaw(fsUrl, 'https://raw.githubusercontent.com/zslowcuong/bio/main/FlowS.apk'),
          },
          flowmax: {
            name: `FlowMax (${relMan.flowmax?.version || dynCfg.flowmax?.version || 'v3.6.8'})`,
            version: relMan.flowmax?.version || dynCfg.flowmax?.version || '',
            versionCode: relMan.flowmax?.versionCode || dynCfg.flowmax?.version_code || 0,
            sha256: relMan.flowmax?.sha256 || '',
            directApk: fmUrl,
            gofile: toRaw(fmUrl, 'https://raw.githubusercontent.com/zslowcuong/bio/main/FlowMax.apk'),
          },
          flowextra: {
            name: `FlowMax (${relMan.flowmax?.version || dynCfg.flowmax?.version || 'v3.6.8'})`,
            directApk: fmUrl,
            gofile: toRaw(fmUrl, 'https://raw.githubusercontent.com/zslowcuong/bio/main/FlowMax.apk'),
          },
          flowflo: {
            name: `FlowFlo Pro (${relMan.flowflo?.version || 'v1.0.5'})`,
            version: relMan.flowflo?.version || 'v1.0.5',
            directApk: ffUrl,
            gofile: toRaw(ffUrl, 'https://raw.githubusercontent.com/zslowcuong/bio/main/FlowFlo.apk'),
          },
          flownet: {
            name: `FlowNet VPN (${relMan.flownet?.version || 'v1.1.4'})`,
            version: relMan.flownet?.version || 'v1.1.4',
            directApk: fnUrl,
            gofile: toRaw(fnUrl, 'https://raw.githubusercontent.com/zslowcuong/bio/main/FlowNetVPN.apk'),
          },
          flowspace: {
            name: `FlowSpace+ (${relMan.flowspace?.version || 'v1.0.3'})`,
            version: relMan.flowspace?.version || 'v1.0.3',
            versionCode: relMan.flowspace?.versionCode || 0,
            directApk: fspUrl,
            gofile: toRaw(fspUrl, 'https://raw.githubusercontent.com/zslowcuong/bio/main/FlowSpacePlus.apk'),
          },
          flowcore: {
            name: `FlowCore Brain AI (${dynCfg.flowcore?.version || 'v3.7.0'})`,
            directApk: fcUrl,
            gofile: toRaw(fcUrl, 'https://raw.githubusercontent.com/zslowcuong/bio/main/FlowCore.apk'),
          },
          tools: {
            shizuku: 'https://zslowcuong.github.io/bio/Shizuku.apk',
            shizukunext: 'https://zslowcuong.github.io/bio/Shizuku-Next.apk',
            brotx: 'https://zslowcuong.github.io/bio/BrotX-v10.apk',
            voidadb: 'https://zslowcuong.github.io/bio/VOID_ADB_VIE.apk',
            setedit: 'https://zslowcuong.github.io/bio/SetEdit++.apk',
            toolpc: 'https://raw.githubusercontent.com/zslowcuong/bio/main/TU_DONG_KICH_HOAT_SHIZUKU_VA_CAI_APP.bat',
          },
        };
      };

      if (foundRecord && !foundRecord.revoked && (!foundRecord.expiryUtcMs || Number(foundRecord.expiryUtcMs) > serverNowUtc)) {
        const isComboAll = foundRecord.allApps === true || foundRecord.appId === 'all' || String(foundRecord.key || '').startsWith('FLOWALL-');
        const isLife = foundRecord.planCode === 'LIFE';
        const isAdminUnstarted = Boolean(foundRecord.isAdminKey && foundRecord.startsOnFirstUse && !foundRecord.expiryUtcMs);
        const resolvedVipHwid = foundRecord.hwid || (foundRecord.allowAnyHwid ? 'ADMIN_MULTI_DEVICE' : (foundRecord.isAdminKey ? 'AUTO_BIND_FIRST_DEVICE' : ''));
        const resolvedPlan = foundRecord.planCode || (isLife ? 'LIFE' : 'PRO');
        const resolvedExpiry = isLife ? 4102444800000 : (isAdminUnstarted ? 0 : Number(foundRecord.expiryUtcMs || 4102444800000));
        const vipRespSig = signVerifyVipResponse({
          key: foundRecord.key,
          hwid: resolvedVipHwid,
          plan: resolvedPlan,
          expiresAtUtc: resolvedExpiry,
          isLifetime: isLife,
          serverNowUtc,
          clientNonce,
        });
        return res.status(200).json({
          success: true,
          isVip: true,
          isAdminKey: Boolean(foundRecord.isAdminKey),
          allApps: isComboAll,
          key: foundRecord.key,
          appId: foundRecord.appId || 'all',
          plan: resolvedPlan,
          planName: foundRecord.planName || (isComboAll ? 'Gói Combo Full 4 App FlowEngine' : 'Gói PRO Đơn App'),
          hwid: resolvedVipHwid,
          phone: foundRecord.phone || '',
          hwidChanges: Math.max(foundRecord.hwidChanges || 0,foundRecord.changeHwidCount || 0),
          ...transfers(foundRecord,serverNowUtc),
          isEvent2k: foundRecord.source === 'EVENT_2000_FOLLOWER',
          noHwidChange: Boolean(foundRecord.noHwidChange || foundRecord.source === 'EVENT_2000_FOLLOWER' || foundRecord.isAdminKey),
          isLifetime: isLife,
          expiresAtUtc: resolvedExpiry,
          serverNowUtc,
          clientNonce,
          respSig: vipRespSig,
          directDownloads: buildVipDownloads(),
          message: '👑 Xác thực thành viên PRO thành công! Đã mở khóa link tải trực tiếp trọn bộ 4 app không cần vượt link (tặng kèm FlowZ VIP).',
        });
      }

      if (isCryptValid && cryptInfo) {
        return res.status(200).json({
          success: true,
          isVip: true,
          key: cryptInfo.key,
          appId: cryptInfo.isAllApps ? 'all' : (cryptInfo.appId || 'all'),
          plan: cryptInfo.plan || 'LIFE',
          planName: 'Gói PRO Đã Xác Thực Chữ Ký',
          hwid: cryptInfo.hwid,
          phone: '',
          hwidChanges: 0,
          isLifetime: cryptInfo.isLifetime || false,
          expiresAtUtc: cryptInfo.expiryUtcMs || 4102444800000,
          serverNowUtc,
          directDownloads: buildVipDownloads(),
          message: '👑 Xác thực thành viên PRO thành công! Đã mở khóa link tải trực tiếp trọn bộ 4 app không cần vượt link (tặng kèm FlowZ VIP).',
        });
      }

      return res.status(200).json({
        success: false,
        isVip: false,
        reason: 'Chưa tìm thấy bản quyền PRO cho thông tin này (SĐT, HWID, Mã đơn hoặc Key). Vui lòng kiểm tra lại thông tin hoặc mua gói tại Cửa Hàng!',
        serverNowUtc,
      });
    }

    // 4) Action: change_hwid (Hệ thống chuyển đổi HWID cho khách PRO: Miễn phí lần đầu, từ lần 2 thu 5.000đ bảo trì)
    if (action === 'change_hwid') {
      const chgRl = await checkRateLimit(`chg:${clientIp}`, 10, 3600);
      if (!chgRl.allowed) {
        return res.status(429).json({ success: false, reason: `Thao tác quá nhiều lần! Vui lòng đợi ${chgRl.retryAfterSec}s.` });
      }
      const qKey = sanitizeKeyInput(body.key || req.query?.key || '');
      const newHwid = normalizeHwid(body.newHwid || req.query?.newHwid || '');
      const verifyPhoneDigits = String(body.phone || body.verifyPhone || req.query?.phone || '').replace(/[^0-9]/g, '');
      const verifyOrderCode = String(body.orderCode || req.query?.orderCode || '').trim().toUpperCase();
      const verifyOldHwid = normalizeHwid(body.oldHwid || req.query?.oldHwid || '');
      if (!qKey || !newHwid || newHwid.length < 4) {
        return res.status(400).json({ success: false, reason: 'Vui lòng cung cấp Mã Key PRO và HWID máy mới (tối thiểu 4 ký tự)!' });
      }

      const issuedKeys = (await dbGetJson('flowly:issued_keys', [])) || [];
      const qDigits = qKey.replace(/[^0-9]/g, '');
      let targetIdx = issuedKeys.findIndex((k) => {
        if (!k) return false;
        const kKey = String(k.key || '').toUpperCase();
        const kOld = String(k.oldKey || '').toUpperCase();
        const kOlds = Array.isArray(k.oldKeys) ? k.oldKeys.map((x) => String(x || '').toUpperCase()) : [];
        return kKey === qKey || kOld === qKey || kOlds.includes(qKey);
      });

      if (targetIdx < 0) {
        // Tìm thông minh nếu người dùng nhập HWID cũ, Mã đơn, hoặc SĐT
        targetIdx = issuedKeys.findIndex((k) =>
          k && (
            String(k.hwid || '').toUpperCase() === qKey ||
            String(k.oldHwid || '').toUpperCase() === qKey ||
            (Array.isArray(k.hwids) && k.hwids.some((h) => String(h || '').toUpperCase() === qKey)) ||
            String(k.orderCode || '').toUpperCase() === qKey ||
            (qDigits.length >= 8 && k.phone && k.phone.replace(/[^0-9]/g, '') === qDigits)
          )
        );
      }

      if (targetIdx < 0) {
        // Tìm trong đơn hàng flowly:orders
        const orders = (await dbGetJson('flowly:orders', [])) || [];
        const ord = orders.find((o) =>
          o && o.status === 'COMPLETED' && (
            String(o.orderCode || '').toUpperCase() === qKey ||
            String(o.memo || '').toUpperCase() === qKey ||
            String(o.key || '').toUpperCase() === qKey ||
            String(o.oldKey || '').toUpperCase() === qKey ||
            (Array.isArray(o.oldKeys) && o.oldKeys.some((ok) => String(ok || '').toUpperCase() === qKey)) ||
            String(o.hwid || '').toUpperCase() === qKey ||
            String(o.oldHwid || '').toUpperCase() === qKey ||
            (Array.isArray(o.hwids) && o.hwids.some((h) => String(h || '').toUpperCase() === qKey)) ||
            (qDigits.length >= 8 && o.phone && o.phone.replace(/[^0-9]/g, '') === qDigits)
          )
        );
        if (ord && ord.key) {
          targetIdx = issuedKeys.findIndex((k) =>
            String(k.key || '').toUpperCase() === String(ord.key).toUpperCase() ||
            (ord.oldKey && String(k.key || '').toUpperCase() === String(ord.oldKey).toUpperCase())
          );
        }
      }

      if (targetIdx < 0) {
        return res.status(404).json({ success: false, reason: 'Không tìm thấy thông tin Mã Key PRO này trên hệ thống máy chủ!' });
      }

      const record = issuedKeys[targetIdx];
      if (record.revoked) {
        return res.status(403).json({ success: false, reason: 'Mã Key này đã bị Admin thu hồi!' });
      }
      if (record.noHwidChange || record.source === 'EVENT_2000_FOLLOWER') {
        return res.status(403).json({
          success: false,
          reason: '🎁 Key Sự Kiện 2000 Follower chỉ sử dụng cố định duy nhất trên 1 thiết bị đầu tiên, không hỗ trợ chuyển sang thiết bị thứ hai!',
        });
      }
      // Anti-hijack ownership verification if record has bound phone or orderCode
      const recPhoneDigits = String(record.phone || '').replace(/[^0-9]/g, '');
      const recOrder = String(record.orderCode || '').toUpperCase();
      const recHwid = normalizeHwid(record.hwid || '');
      const recHwids = Array.isArray(record.hwids) ? record.hwids.map((h) => normalizeHwid(h)) : [];
      const callerMatchedProof = Boolean(
        (qDigits.length >= 8 && recPhoneDigits && recPhoneDigits === qDigits) ||
        (recOrder && qKey === recOrder) ||
        (verifyPhoneDigits.length >= 4 && recPhoneDigits && (recPhoneDigits === verifyPhoneDigits || recPhoneDigits.endsWith(verifyPhoneDigits))) ||
        (verifyOrderCode && recOrder && verifyOrderCode === recOrder) ||
        (verifyOldHwid && (verifyOldHwid === recHwid || recHwids.includes(verifyOldHwid)))
      );
      if (recPhoneDigits.length >= 8 && !callerMatchedProof) {
        return res.status(403).json({
          success: false,
          reason: 'Vui lòng xác thực SĐT mua hàng hoặc tra cứu tại trang VIP trước khi đổi thiết bị để chống đánh cắp Key!',
        });
      }

      const canonicalKey = String(record.key || qKey).toUpperCase();
      const oldHwid = normalizeHwid(record.hwid || '');
      if (oldHwid === newHwid) {
        return res.status(200).json({
          success: true,
          free: true,
          alreadyMigrated: true,
          oldHwid,
          newHwid,
          key: canonicalKey,
          newKey: canonicalKey,
          hwidChanges: Math.max(Number(record.hwidChanges || 0), Number(record.changeHwidCount || 0)),
          message: `✅ Thiết bị ${newHwid} đã được gắn sẵn bản quyền PRO trên hệ thống! Hãy dùng mã Key hiện tại của bạn: ${canonicalKey}`,
        });
      }

      const changesCount = Math.max(Number(record.hwidChanges || 0), Number(record.changeHwidCount || 0));

      const policy = transfers(record,serverNowUtc);
      if (policy.nextChangeUtc) return res.status(429).json({success:false, message:'Có thể đổi máy từ '+new Date(policy.nextChangeUtc).toLocaleDateString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})});
      if (['1D','2D','3D'].includes(record.planCode)) return res.status(400).json({success:false,message:'Gói ngắn hạn cố định trên một máy.'});
      if (policy.remainingFree > 0) {
        const appIdForSign = normalizeAppId(record.appId || (canonicalKey.startsWith('FLOWALL-') ? 'all' : 'all')) || 'all';
        const planCode = String(record.planCode || record.plan || 'LIFE').toUpperCase();
        const nonce4 = crypto.randomBytes(2).toString('hex').toUpperCase();
        const newKey = signProKey(appIdForSign, newHwid, planCode, nonce4);

        record.oldKey = canonicalKey;
        record.key = newKey;
        record.oldHwid = oldHwid;
        record.hwid = newHwid;
        if (!Array.isArray(record.oldKeys)) record.oldKeys = [];
        if (canonicalKey && !record.oldKeys.includes(canonicalKey)) record.oldKeys.push(canonicalKey);
        if (!Array.isArray(record.hwids)) record.hwids = [oldHwid].filter(Boolean);
        if (oldHwid && !record.hwids.includes(oldHwid)) record.hwids.push(oldHwid);
        if (!record.hwids.includes(newHwid)) record.hwids.push(newHwid);
        record.hwidChanges = changesCount + 1;
        record.changeHwidCount = changesCount + 1;
        record.lastChangedAtUtc = serverNowUtc;
        record.hwidHistory = [
          ...(Array.isArray(record.hwidHistory) ? record.hwidHistory : []),
          { oldHwid, newHwid, oldKey: canonicalKey, newKey, changedAtUtc: serverNowUtc, fee: 0, reason: 'FREE_FIRST_MIGRATION' },
        ];
        issuedKeys[targetIdx] = record;
        await dbSetJson('flowly:issued_keys', issuedKeys);
        await dbHsetJson('flowly:keys_map', newKey, record);
        if (canonicalKey) await dbHsetJson('flowly:keys_map', canonicalKey, record);

        // Đồng bộ đơn hàng tương ứng
        const orders = (await dbGetJson('flowly:orders', [])) || [];
        const orderIdx = orders.findIndex((o) =>
          (record.orderCode && o.orderCode === record.orderCode) ||
          (canonicalKey && String(o.key || '').toUpperCase() === canonicalKey)
        );
        if (orderIdx >= 0) {
          orders[orderIdx].oldKey = canonicalKey;
          orders[orderIdx].key = newKey;
          orders[orderIdx].oldHwid = oldHwid;
          orders[orderIdx].hwid = newHwid;
          orders[orderIdx].lastChangedAtUtc = serverNowUtc;
          orders[orderIdx].hwidChanges = changesCount + 1;
          orders[orderIdx].changeHwidCount = changesCount + 1;
          if (!Array.isArray(orders[orderIdx].hwids)) orders[orderIdx].hwids = [oldHwid].filter(Boolean);
          if (oldHwid && !orders[orderIdx].hwids.includes(oldHwid)) orders[orderIdx].hwids.push(oldHwid);
          if (!orders[orderIdx].hwids.includes(newHwid)) orders[orderIdx].hwids.push(newHwid);
          if (!Array.isArray(orders[orderIdx].oldKeys)) orders[orderIdx].oldKeys = [];
          if (canonicalKey && !orders[orderIdx].oldKeys.includes(canonicalKey)) orders[orderIdx].oldKeys.push(canonicalKey);
          await dbSetJson('flowly:orders', orders);
          if (orders[orderIdx].orderCode) await dbHsetJson('flowly:orders_map', orders[orderIdx].orderCode, orders[orderIdx]);
        }

        await sendTelegram(
          `🔄 <b>[KHÁCH PRO ĐỔI HWID MIỄN PHÍ]</b>\n\n` +
          `🔑 <b>Key cũ:</b> <code>${canonicalKey}</code>\n` +
          `🆕 <b>Key mới:</b> <code>${newKey}</code>\n` +
          `📱 <b>App:</b> ${record.appId || 'All'}\n` +
          `📟 <b>HWID cũ:</b> <code>${oldHwid}</code>\n` +
          `📲 <b>HWID mới:</b> <code>${newHwid}</code>\n` +
          `✅ <i>Hệ thống đã tự động chuyển đổi bản quyền sang máy mới miễn phí 100%!</i>`
        );

        return res.status(200).json({
          success: true,
          free: true,
          oldHwid,
          newHwid,
          oldKey: canonicalKey,
          key: newKey,
          newKey,
          hwidChanges: changesCount + 1,
          message: `🎉 Đổi thiết bị thành công miễn phí! Bản quyền PRO đã được chuyển sang máy ${newHwid}. Key mới của bạn: ${newKey}`,
        });
      }

      // KHI HẾT LƯỢT MIỄN PHÍ: THU PHÍ BẢO TRÌ 5.000đ (THEO CAM KẾT VỚI ADMIN)
      const num6 = String(Math.floor(100000 + Math.random() * 900000));
      const changeOrderCode = `CHG${num6}`;
      const changeMemo = `FLOW${num6}`;
      const qrUrl = buildVietQrUrl(5000, changeMemo);

      const changeReqs = (await dbGetJson('flowly:hwid_change_requests', [])) || [];
      const newReq = {
        orderCode: changeOrderCode,
        memo: changeMemo,
        key: canonicalKey,
        orderCodeRef: record.orderCode || '',
        phone: record.phone || '',
        oldHwid,
        newHwid,
        price: 5000,
        status: 'PENDING',
        createdAtUtc: serverNowUtc,
        createdAt: new Date(serverNowUtc).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
      };
      changeReqs.unshift(newReq);
      await dbSetJson('flowly:hwid_change_requests', changeReqs.slice(0, 300));

      await sendTelegram(
        `💳 <b>[YÊU CẦU ĐỔI HWID LẦN THỨ ${changesCount + 1}]</b>\n\n` +
        `📦 <b>Mã đơn:</b> <code>${changeOrderCode}</code>\n` +
        `💬 <b>Nội dung CK:</b> <code>${changeMemo}</code>\n` +
        `💰 <b>Phí bảo trì:</b> <b>5.000đ</b>\n` +
        `🔑 <b>Key:</b> <code>${canonicalKey}</code>\n` +
        `📟 <b>Cũ:</b> <code>${oldHwid}</code> ➔ 🆕 <b>Mới:</b> <code>${newHwid}</code>`
      );

      return res.status(200).json({
        success: false,
        requiresFee: true,
        fee: 5000,
        changesCount,
        message: 'Bạn đã sử dụng lượt đổi thiết bị miễn phí lần đầu. Phí bảo trì chuyển đổi thiết bị từ lần thứ 2 là 5.000đ/lần.',
        order: {
          orderCode: changeOrderCode,
          memo: changeMemo,
          price: 5000,
          qrUrl,
          key: canonicalKey,
          oldHwid,
          newHwid,
        },
      });
    }

    // 5) Action: check_hwid_change (Kiểm tra & tự động xác thực thanh toán 5.000đ qua SePay API)
    if (action === 'check_hwid_change') {
      const orderCode = String(req.query?.orderCode || body.orderCode || '').trim().toUpperCase();
      if (!orderCode) {
        return res.status(400).json({ success: false, error: 'Thiếu orderCode' });
      }
      const changeReqs = (await dbGetJson('flowly:hwid_change_requests', [])) || [];
      let targetReq = changeReqs.find((r) => r && (String(r.orderCode || '').toUpperCase() === orderCode || String(r.memo || '').toUpperCase() === orderCode));
      if (!targetReq) {
        return res.status(404).json({ success: false, error: 'Không tìm thấy yêu cầu đổi thiết bị này!' });
      }
      if (targetReq.status === 'COMPLETED') {
        return res.status(200).json({
          success: true,
          paid: true,
          request: targetReq,
          newKey: targetReq.newKey || targetReq.key,
          newHwid: targetReq.newHwid,
          message: `🎉 Đã nhận 5.000đ và chuyển bản quyền sang máy ${targetReq.newHwid} thành công!`,
          serverNowUtc,
        });
      }

      // Actively poll SePay API if configured
      const sepayApiKey = process.env.SEPAY_API_KEY || process.env.SEPAY_WEBHOOK_SECRET || '';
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
            const memoUpper = String(targetReq.memo || '').toUpperCase();
            const matched = txs.find((tx) => {
              const txId = String(tx.id || '');
              const amountIn = Number(tx.amount_in || 0);
              const compact = normalizeTextForMatch(tx.transaction_content || '').replace(/\s+/g, '');
              return txId && memoUpper && amountIn >= Number(targetReq.price || 5000) && compact.includes(memoUpper);
            });
            if (matched) {
              const txId = String(matched.id);
              const acquired = await dbSetNx(`flowly:claim_tx:${txId}`, JSON.stringify({ type: 'HWID_CHANGE', orderCode: targetReq.orderCode, claimedAtUtc: serverNowUtc }), 86400 * 30);
              if (acquired) {
                targetReq = await completeHwidChangeRequest(targetReq, txId, 'SEPAY_POLL_VERIFIED');
                return res.status(200).json({
                  success: true,
                  paid: true,
                  request: targetReq,
                  newKey: targetReq.newKey || targetReq.key,
                  newHwid: targetReq.newHwid,
                  message: `🎉 Đã nhận 5.000đ và chuyển bản quyền sang máy ${targetReq.newHwid} thành công!`,
                  serverNowUtc,
                });
              }
            }
          }
        } catch (err) {
          return res.status(200).json({
            success: true,
            paid: false,
            request: targetReq,
            message: 'Đang kiểm tra giao dịch TPBank, vui lòng đợi thêm giây lát...',
            sepayError: err.message,
            serverNowUtc,
          });
        }
      }

      return res.status(200).json({
        success: true,
        paid: false,
        request: targetReq,
        message: `Chưa thấy giao dịch ${Number(targetReq.price || 5000).toLocaleString('vi-VN')}đ kèm nội dung "${targetReq.memo}" về TPBank. Vui lòng chờ 5–10 giây sau khi chuyển khoản rồi bấm kiểm tra lại.`,
        serverNowUtc,
      });
    }

    // 6) Action: save_preset & load_preset (Đồng bộ Cloud Preset theo HWID + Widevine)
    if (action === 'save_preset' || action === 'load_preset') {
      const pAppId = normalizeAppId(String(req.query?.appId || body.appId || 'flowz').toLowerCase()) || 'flowz';
      const pHwid = normalizeHwid(req.query?.hwid || body.hwid || '');
      const pLegacy = normalizeHwid(req.query?.legacyHwid || body.legacyHwid || '');
      const pWdv = String(req.query?.widevineHash || body.widevineHash || '').trim().toUpperCase();
      if (!pHwid || pHwid.length < 4) {
        return res.status(400).json({ success: false, reason: 'Thiếu mã HWID thiết bị!', serverNowUtc });
      }
      const primaryKey = `flowly:preset:${pAppId}:${pHwid}`;
      const wdvKey = pWdv && pWdv.length >= 8 ? `flowly:preset_wdv:${pAppId}:${pWdv}` : null;
      const legacyKey = pLegacy && pLegacy.length >= 4 ? `flowly:preset:${pAppId}:${pLegacy}` : null;

      if (action === 'save_preset') {
        const presetData = body.preset || req.query?.preset || {};
        const payloadStr = typeof presetData === 'string' ? presetData.slice(0, 16384) : JSON.stringify(presetData).slice(0, 16384);
        const savedObj = {
          appId: pAppId,
          hwid: pHwid,
          widevineHash: pWdv || '',
          presetJson: payloadStr,
          updatedAtUtc: serverNowUtc,
        };
        await dbSetJson(primaryKey, savedObj);
        if (wdvKey) await dbSetJson(wdvKey, savedObj);
        return res.status(200).json({
          success: true,
          appId: pAppId,
          hwid: pHwid,
          updatedAtUtc: serverNowUtc,
          message: 'Đã lưu cấu hình Cloud Preset theo HWID lên đám mây thành công!',
          serverNowUtc,
        });
      }

      let foundPreset = await dbGetJson(primaryKey, null);
      if (!foundPreset && wdvKey) foundPreset = await dbGetJson(wdvKey, null);
      if (!foundPreset && legacyKey) foundPreset = await dbGetJson(legacyKey, null);
      if (!foundPreset || !foundPreset.presetJson) {
        return res.status(404).json({
          success: false,
          reason: 'Chưa có bản lưu Cloud Preset nào cho thiết bị này!',
          serverNowUtc,
        });
      }
      return res.status(200).json({
        success: true,
        appId: pAppId,
        hwid: pHwid,
        presetJson: foundPreset.presetJson,
        updatedAtUtc: foundPreset.updatedAtUtc || serverNowUtc,
        message: 'Đã tải và khôi phục cấu hình Cloud Preset theo HWID thành công!',
        serverNowUtc,
      });
    }

    // 7) Action: claim_vip_feature_24h — ĐÃ TẮT (buộc vượt link lấy Key VIP 30h hoặc mua Key PRO)
    if (action === 'claim_vip_feature_24h') {
      const vAppId = normalizeAppId(String(req.query?.appId || body.appId || 'flowz').toLowerCase()) || 'flowz';
      const vHwid = normalizeHwid(req.query?.hwid || body.hwid || '');
      return res.status(200).json({
        success: false,
        disabled: true,
        reason: 'Chế độ Dùng thử 24h đã tắt! Vui lòng Vượt Link lấy Key VIP 30 Giờ miễn phí hoặc Mua Key PRO.',
        shopUrl: `https://zslowcuong.github.io/bio/shop.html?app=${vAppId}&hwid=${encodeURIComponent(vHwid)}`,
        serverNowUtc,
      });
    }

    if (false && action === 'claim_vip_feature_24h_legacy') {
      const vAppId = normalizeAppId(String(req.query?.appId || body.appId || 'flowz').toLowerCase()) || 'flowz';
      const vHwid = normalizeHwid(req.query?.hwid || body.hwid || '');
      const vLegacy = normalizeHwid(req.query?.legacyHwid || body.legacyHwid || '');
      const vWdv = String(req.query?.widevineHash || body.widevineHash || '').trim().toUpperCase();
      const featureName = String(req.query?.feature || body.feature || 'VIP_IN_GAME').trim().slice(0, 64);
      if (!vHwid || vHwid.length < 4 || !vHwid.includes('_')) {
        return res.status(400).json({ success: false, reason: 'Mã HWID thiết bị không hợp lệ!', serverNowUtc });
      }
      const slotId = vWdv && vWdv.length >= 8 ? vWdv : vHwid;
      const storeKey = `flowly:viptrial24h:${vAppId}:${slotId}`;
      const hwidKey = `flowly:viptrial24h:${vAppId}:${vHwid}`;
      const legKey = vLegacy ? `flowly:viptrial24h:${vAppId}:${vLegacy}` : null;

      let existing = (await dbGetJson(storeKey, null)) || (await dbGetJson(hwidKey, null)) || (legKey ? await dbGetJson(legKey, null) : null);
      const VIP_TRIAL_24H_MS = 24 * 3600 * 1000;

      if (existing && existing.expiryUtcMs) {
        const expMs = Number(existing.expiryUtcMs);
        if (expMs <= serverNowUtc) {
          return res.status(200).json({
            success: false,
            alreadyUsed: true,
            upgradeRequired: true,
            pricingHint: '25k (1 Tuần) / 99k (1 Tháng) / 199k (Vĩnh Viễn)',
            shopUrl: `https://zslowcuong.github.io/bio/shop.html?app=${encodeURIComponent(vAppId)}&hwid=${encodeURIComponent(vHwid)}`,
            reason: 'Thiết bị của bạn đã hết 24 giờ Dùng Thử Tính Năng VIP Trong Trận! Nâng cấp Key PRO ngay chỉ 25k / 99k / 199k để mở khóa vĩnh viễn.',
            serverNowUtc,
          });
        }
        const actSig = signActivateResponse({
          appId: vAppId,
          hwid: vHwid,
          serverNowUtc,
          clientNonce,
          tier: 'VIP_FREE',
          key: existing.key || `VIP24H-${vHwid}`,
          plan: 'VIP_24H_TRIAL',
          expiryUtcMs: expMs,
          isAllApps: false,
        });
        return res.status(200).json({
          success: true,
          alreadyActive: true,
          tier: 'VIP_FREE',
          appId: vAppId,
          hwid: vHwid,
          key: existing.key || `VIP24H-${vHwid}`,
          plan: 'VIP_24H_TRIAL',
          feature: existing.feature || featureName,
          expiryUtcMs: expMs,
          remainingMs: Math.max(0, expMs - serverNowUtc),
          respSig: actSig,
          shopUrl: `https://zslowcuong.github.io/bio/shop.html?app=${encodeURIComponent(vAppId)}&hwid=${encodeURIComponent(vHwid)}`,
          message: 'Đang kích hoạt Dùng Thử Tính Năng VIP 24 Giờ Trong Trận! Hết 24h có thể nâng cấp Key PRO 25k / 99k / 199k.',
          serverNowUtc,
        });
      }

      const newExp = serverNowUtc + VIP_TRIAL_24H_MS;
      const trialPassKey = `VIP24H-${vAppId.toUpperCase()}-${vHwid}`;
      const newRec = {
        appId: vAppId,
        hwid: vHwid,
        widevineHash: vWdv || '',
        feature: featureName,
        key: trialPassKey,
        startedAtUtc: serverNowUtc,
        expiryUtcMs: newExp,
      };
      await dbSetJson(storeKey, newRec);
      await dbSetJson(hwidKey, newRec);

      const actSig = signActivateResponse({
        appId: vAppId,
        hwid: vHwid,
        serverNowUtc,
        clientNonce,
        tier: 'VIP_FREE',
        key: trialPassKey,
        plan: 'VIP_24H_TRIAL',
        expiryUtcMs: newExp,
        isAllApps: false,
      });
      return res.status(200).json({
        success: true,
        tier: 'VIP_FREE',
        appId: vAppId,
        hwid: vHwid,
        key: trialPassKey,
        plan: 'VIP_24H_TRIAL',
        feature: featureName,
        expiryUtcMs: newExp,
        remainingMs: VIP_TRIAL_24H_MS,
        respSig: actSig,
        shopUrl: `https://zslowcuong.github.io/bio/shop.html?app=${encodeURIComponent(vAppId)}&hwid=${encodeURIComponent(vHwid)}`,
        message: 'Đã mở khóa Dùng Thử Tính Năng VIP 24 Giờ Trong Trận! Trải nghiệm thực tế 24h — nâng cấp Key PRO 25k / 99k / 199k bất cứ lúc nào.',
        serverNowUtc,
      });
    }

    return res.status(400).json({ success: false, error: 'UNKNOWN_ACTION', serverNowUtc });
  } catch (e) {
    return res.status(500).json({ success: false, error: e.message });
  }
}

