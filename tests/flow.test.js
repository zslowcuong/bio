import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import {transfers,activePlans} from '../api/_policy.js';
import '../assets/js/checkout.js';
import {PLANS, getTrialEnabled, VIP_DURATION_MS} from '../api/_shared.js';
const pending={orderCode:'ORD123456',appId:'all',hwid:'DEVICE-A',planCode:'3D',status:'PENDING'};
const complete={...pending,status:'COMPLETED',key:'EXAMPLE'};
test('Only the current paid order can unlock the modal',()=>{
 const ok={success:true,paid:true,order:complete};
 assert.ok(FlowCheckout.paid(pending,ok));
 for(const field of ['orderCode','hwid','appId','planCode','status','key']){
  assert.equal(FlowCheckout.paid(pending,{...ok,order:{...complete,[field]:field==='key'?'':'DIFFERENT'}}),false,field);
 }
 assert.equal(FlowCheckout.paid(pending,{...ok,paid:false,recentPaidOrder:complete}),false);
 assert.equal(FlowCheckout.left({createdAtUtc:1000},1201000),0);
});
test('No other payment is inferred from the same HWID',()=>{
 for(const p of ['api/shop.js','shop.html'])assert.doesNotMatch(fs.readFileSync(p,'utf8'),/recentPaidOrder/);
});
test('Four apps and five PRO plans, no trial',async()=>{
 assert.deepEqual(activePlans.map(k=>PLANS[k].price),[12000,24000,100000,235000,500000]);
 assert.equal(await getTrialEnabled(),false);
 assert.equal(VIP_DURATION_MS,30*3600000);
 assert.doesNotMatch(fs.readFileSync('shop.html','utf8'),/Full 5 App|Mua Lẻ 1 Ứng Dụng/i);
});
test('Transfer limits, event, cooldown and existing single licenses',()=>{
 const n=Date.now();
 assert.deepEqual(activePlans.map(planCode=>transfers({planCode,appId:'all'}).remainingFree),[0,1,1,2,3]);
 assert.equal(transfers({planCode:'LIFE',appId:'flows'}).remainingFree,2);
 assert.equal(transfers({planCode:'LIFE',noHwidChange:true}).remainingFree,0);
 assert.equal(transfers({planCode:'90D',changeHwidCount:1}).remainingFree,1);
 assert.equal(transfers({lastChangedAtUtc:n},n).nextChangeUtc,n+30*86400000);
 assert.equal(transfers({lastChangedAtUtc:n},n+30*86400000).nextChangeUtc,0);
});
test('Bio aliases, APK routing and release catalog',()=>{
 assert.deepEqual(fs.readFileSync('index.html'),fs.readFileSync('bio.html'));
 const cfg=JSON.parse(fs.readFileSync('config.json'));
 const releases=JSON.parse(fs.readFileSync('release.json'));
 assert.deepEqual(Object.keys(releases),['flowz','flowoptimize','flows','flowmax']);
 const htmlIndex = fs.readFileSync('index.html', 'utf8');
 assert.doesNotMatch(htmlIndex, /subtounlock\.com/i);
 assert.equal(cfg.subtounlock, undefined);
 for(const [k,row] of Object.entries(releases)){
   assert.equal(row.package,cfg[k].package);
   assert.equal(row.version,cfg[k].version);
   assert.equal(row.clientBuild,cfg[k].version_code);
   assert.equal(row.subtounlock_url,undefined);
   assert.equal(cfg[k].subtounlock_url,undefined);
   assert.equal(new URL(cfg[k].link4m).searchParams.get('url'),cfg[k].destination_apk);
   assert.equal(new URL(row.vip_update_url).searchParams.get('tier'),'vip30h');
   assert.equal(new URL(row.pro_update_url).searchParams.get('app'),k);
   assert.match(row.sha256,/^[0-9a-f]{64}$/);
   assert.ok(!row.link4m && !row.destination_apk);
 }
 const expectedApks = {
   flowz: 'FlowZ.apk',
   flowoptimize: 'FlowOptimize.apk',
   flows: 'FlowS.apk',
   flowmax: 'FlowMax.apk',
   shizuku: 'Shizuku.apk',
   shizukunext: 'Shizuku-Next.apk',
   brotx: 'BrotX-v10.apk',
   voidadb: 'VOID_ADB_VIE.apk',
   setedit: 'SetEdit++.apk'
 };
 for (const [k, fname] of Object.entries(expectedApks)) {
   const entry = cfg[k] || cfg.tools_store?.[k];
   assert.ok(entry && entry.destination_apk.startsWith('https://zslowcuong.github.io/bio/' + fname), `${k} dest mismatch`);
 }
});
test('Separate YouTube @ZenoTV_Roblox script gate and ?src=yt dual routing',()=>{
 const scriptsCatalog = JSON.parse(fs.readFileSync('scripts_roblox.json', 'utf8'));
 assert.equal(scriptsCatalog.channel.youtube, 'https://www.youtube.com/@ZenoTV_Roblox');
 assert.equal(scriptsCatalog.channel.tiktok, 'https://www.tiktok.com/@xxd5974');
 assert.ok(scriptsCatalog.scripts['auto-dungeon'] && scriptsCatalog.scripts['realkid-kaitun']);
 const scriptPage = fs.readFileSync('script.html', 'utf8');
 assert.doesNotMatch(scriptPage, /subtounlock\.com/i);
 assert.match(scriptPage, /zeno_yt_verified_at/);
 assert.match(scriptPage, /goToGateway/);
 assert.doesNotMatch(scriptPage, /link4m/i);
 assert.doesNotMatch(fs.readFileSync('assets/js/app-catalog.js', 'utf8'), /link4m/i);
 assert.doesNotMatch(fs.readFileSync('getkey.html', 'utf8'), /link4m/i);
 const htmlIndex = fs.readFileSync('index.html', 'utf8');
 assert.match(htmlIndex, /getFlowTrafficSource/);
 assert.match(htmlIndex, /btnSubYouTube/);
 assert.match(htmlIndex, /btnLikeYouTube/);
 assert.match(htmlIndex, /zeno_yt_verified_at/);
});
test('FlowZ Hot-OTA manifest and direct no-Link4M update contract',()=>{
 const rawOta = fs.readFileSync('flowz_ota.json', 'utf8');
 assert.doesNotMatch(rawOta, /link4m/i);
 const ota = JSON.parse(rawOta);
 assert.ok(ota.hotfix_version >= 1);
 assert.equal(ota.direct_apk_url, 'https://zslowcuong.github.io/bio/FlowZ.apk');
 assert.ok(Array.isArray(ota.aim_presets) && ota.aim_presets.length >= 3);
 for (const preset of ota.aim_presets) {
   assert.match(preset.code, /^FZ-CFG-[A-Za-z0-9_-]+$/);
   const payload = Buffer.from(preset.code.slice(7), 'base64url').toString('utf8');
   const parts = payload.split('|');
   assert.equal(parts.length, 14, `${preset.id} payload fields`);
   assert.equal(parts[0], '1');
   assert.equal(parts[13], '0', `${preset.id} must not enable global touch grab on preset load`);
 }
 assert.ok(Array.isArray(ota.shell_packs) && ota.shell_packs.length >= 2);
 const forbidden = /\||;|&|`|\$\(|rm |pm uninstall|dumpsys battery|pointer_speed|long_press_timeout|^wm | wm |reboot/i;
 for (const pack of ota.shell_packs) {
   assert.ok(Array.isArray(pack.commands) && pack.commands.length >= 1);
   for (const cmd of pack.commands) {
     assert.ok(!forbidden.test(cmd), `Unsafe cmd in ${pack.id}: ${cmd}`);
     assert.ok(/^(cmd |settings put |device_config put )/.test(cmd), `Disallowed prefix in ${pack.id}: ${cmd}`);
   }
 }
 const dexEntries = JSON.parse(execFileSync('python', ['-c', "import zipfile,json; print(json.dumps([n for n in zipfile.ZipFile('FlowZ.apk').namelist() if n.endswith('.dex')]))"], {encoding: 'utf8'}));
 assert.deepEqual(dexEntries, ['classes.dex']);
});
test('Inline HTML scripts parse without SyntaxError and ?src=fe branding works',()=>{
 for (const htmlPath of ['index.html', 'bio.html', 'fe.html', 'script.html']) {
   const html = fs.readFileSync(htmlPath, 'utf8');
   const re = /<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi;
   let m;
   let idx = 0;
   while ((m = re.exec(html)) !== null) {
     idx += 1;
     const body = m[1].trim();
     if (!body) continue;
     assert.doesNotThrow(() => new vm.Script(body, {filename: `${htmlPath}#script-${idx}`}), `${htmlPath} script #${idx} syntax error`);
   }
 }
 const htmlIndex = fs.readFileSync('index.html', 'utf8');
 assert.match(htmlIndex, /getFlowTikTokInfo/);
 assert.match(htmlIndex, /@flowengine\.tech/);
 assert.doesNotMatch(fs.readFileSync('fe.html', 'utf8'), /link4m/i);
});
