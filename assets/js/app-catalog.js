(() => {
  const $ = id => document.getElementById(id);
  const apps = {
    flowflo:['FlowFlo Pro','b-flowflo','Múa Florentino & Macro Bán Đồ','Shizuku cho độ nhạy & Macro'],
    flownet:['FlowNet VPN','b-flownet','Giảm Ping 25-40ms UDP','Không cần Shizuku (Android VPN)'],
    flowz:['FlowZ','b-flowz','Giao diện, HUD, 6 Macro FF & FlowMusic','Shizuku tùy tính năng'],
    flowoptimize:['FlowOp','b-flowopt','Nhiệt độ và ứng dụng nền','Shizuku cho thao tác hệ thống'],
    flows:['FlowS','b-flows','Hồ sơ chơi game','Shizuku cho cấu hình nâng cao'],
    flowmax:['FlowMax','b-flowmax','Quản lý hệ thống','Shizuku cho cấu hình nâng cao']
  };
  const cards = [...document.querySelectorAll('#download .bento-app-card')];
  const simple = x => x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[đĐ]/g,'d').toLowerCase();
  function filter(){
    const q=simple($('feSearch').value.trim());
    let found=0;
    for(const card of cards){
      const show=simple(card.textContent+' '+(card.querySelector('img')?.alt||'')).includes(q);
      card.classList.toggle('fe-hidden',!show);
      if(show && !card.classList.contains('morph-collapsed')) found++;
    }
    $('feResults').textContent=q ? found+' kết quả' : '';
  }
  $('feSearch').oninput=filter;
  document.querySelectorAll('.need-chip').forEach(c=>c.addEventListener('click',filter));
  const motion=$('feMotion');
  function quiet(on){
    document.documentElement.classList.toggle('fe-quiet',on);
    motion.setAttribute('aria-pressed',String(on));
    motion.textContent=on?'Bật hiệu ứng':'Giảm hiệu ứng';
  }
  quiet(matchMedia('(prefers-reduced-motion: reduce)').matches || localStorage.getItem('flowQuiet')==='1');
  motion.onclick=()=>{quiet(motion.getAttribute('aria-pressed')!=='true');localStorage.setItem('flowQuiet',motion.getAttribute('aria-pressed')==='true'?'1':'0')};
  const dialog=$('feDetails');
  let releases={};
  function show(key){
    const target=$('feContent');
    target.replaceChildren();
    $('feTitle').textContent=key?'Nhật ký cập nhật':'So sánh 4 ứng dụng';
    for(const [k,[name,cls,use,permission]] of Object.entries(apps)){
      if(key && key!==k)continue;
      const data=releases[k];
      const section=document.createElement('section');
      section.className='fe-info '+cls;
      for(const [tag,text] of [['strong',name+' · '+use],['p',permission],
        ['p',data?data.version+' · '+data.size+' · Android '+(data.minSdk===30?'11':'7.0')+'+':'Chưa tải được dữ liệu phát hành'],
        ['p',key && data ? 'Ngày '+data.released+' · Android '+data.versionName+' ('+data.versionCode+') · Mã cập nhật '+data.clientBuild:''],
        ['p',key?data?.changelog:'']]){
        if(!text)continue;
        const el=document.createElement(tag);el.textContent=text;section.append(el);
      }
      target.append(section);
    }
    dialog.showModal();
  }
  $('feCompare').onclick=()=>show();
  $('feClose').onclick=()=>dialog.close();
  fetch('release.json',{cache:'no-store'}).then(r=>r.json()).then(data=>{
    releases=data;
    for(const [key,[name,cls]] of Object.entries(apps)){
      const card=document.querySelector('.bento-4apps-grid .'+cls), row=data[key];
      if(!card || !row)continue;
      const version=card.querySelector('.bento-ver');
      if(version)version.textContent=row.version;
      const meta=document.createElement('button');meta.className='fe-meta';meta.type='button';
      const age=Date.now()-Date.parse(row.released+'T00:00:00+07:00');
      meta.textContent=(age>=0 && age<7*86400000?'Mới · ':'')+row.size;
      meta.title='Android '+(row.minSdk===30?'11':'7.0')+'+ · '+row.size+' · Xem nhật ký '+row.version+' · '+apps[key][3];meta.onclick=()=>show(key);
      card.querySelector('.bento-actions')?.append(meta);
    }
    filter();
  }).catch(()=>{$('feResults').textContent='Chưa tải được phiên bản.'});
  const resume=$('feResume');
  function pending(){
    const k=localStorage.getItem('flowLastDownload');
    resume.hidden=!Object.prototype.hasOwnProperty.call(apps,k);
    if(!resume.hidden){
      resume.textContent='Tiếp tục tải '+apps[k][0];
      resume.onclick=()=>openUnlockModal(k);
    }
  }
  pending();
  window.flowSteps=(key,verified)=>{
    const primary=Object.prototype.hasOwnProperty.call(apps,key);
    let isYt = false;
    try { isYt = new URLSearchParams(window.location.search).get('src') === 'yt'; } catch (_) {}
    $('feSteps').textContent=verified
      ? (isYt ? 'Đã xác thực YouTube & TikTok   ›   Sẵn sàng tải APK' : 'Đã xác thực TikTok & Telegram   ›   Sẵn sàng tải APK')
      : (isYt
        ? '1  Chọn app   ›   2  Sub/Like YouTube + TikTok   ›   3  Mở khóa   ›   4  Tải APK'
        : (primary
          ? '1  Chọn app   ›   2  Follow TikTok & Telegram   ›   3  Mở khóa   ›   4  Tải APK'
          : '1  Chọn công cụ   ›   2  Follow TikTok & Telegram   ›   3  Mở khóa   ›   4  Tải về'));
    if(primary){localStorage.setItem('flowLastDownload',key); pending();}
  };
})();
