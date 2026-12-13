"""Read-only APK inspection. Generate public metadata only after all four APKs pass."""
import argparse, hashlib, json, os, re, subprocess, sys
from pathlib import Path
from urllib.parse import urlsplit,parse_qs
ROOT=Path(__file__).resolve().parents[1]
FILES={'flowz':'FlowZ.apk','flowoptimize':'FlowOptimize.apk','flows':'FlowS.apk','flowmax':'FlowMax.apk'}
SIGNER='f82368320d39f8ecbed8660fcf86b3c6f0615a29a29f5ff29ff7afd7bae8b8eb'
def require(ok,msg):
    if not ok:raise ValueError(msg)
def run(*args):
    return subprocess.run(args,check=True,stdout=subprocess.PIPE,encoding='utf8',errors='replace').stdout
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def inspect(apk,bt):
    badging=run(bt/'aapt.exe','dump','badging',apk)
    pkg,vcode,vname=re.search(r"package: name='([^']+)' versionCode='(\d+)' versionName='([^']+)'",badging).groups()
    minimum=int(re.search(r"sdkVersion:'(\d+)'",badging)[1])
    sig=run('java','-jar',bt/'lib/apksigner.jar','verify','--print-certs',apk)
    require(re.findall(r'Signer #\d+ certificate SHA-256 digest: (\w+)',sig)==[SIGNER],apk.name+' signer mismatch')
    run(bt/'zipalign.exe','-c','4',apk)
    return dict(package=pkg,versionCode=int(vcode),versionName=vname,minSdk=minimum,
        bytes=apk.stat().st_size,size='%.1f MiB'%(apk.stat().st_size/1048576),sha256=sha(apk),certificate=SIGNER)
def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--apks',type=Path,default=ROOT)
    parser.add_argument('--config',type=Path,default=ROOT/'config.json')
    parser.add_argument('--out',type=Path,default=ROOT/'release.json')
    parser.add_argument('--check',action='store_true')
    parser.add_argument('--candidate',action='store_true')
    args=parser.parse_args()
    sdk=Path(os.environ.get('ANDROID_HOME') or Path.home()/'AppData/Local/Android/Sdk')
    bt=sdk/'build-tools/36.0.0'
    cfg=json.loads(args.config.read_text('utf-8-sig'))
    require(cfg['trial_enabled'] is False and cfg['trial_duration_hours']==0,'Trial enabled')
    rows={}
    for k,name in FILES.items():
        c=cfg[k];apk=args.apks/name
        r=inspect(apk,bt)
        require(r['package']==c['package'],name+' package')
        if args.candidate:
            require(args.out.resolve()!=(ROOT/'release.json').resolve(),'Use a separate output for candidates')
            require(r['versionCode']>c['version_code'],name+' versionCode must increase')
            rows[k]=r
            continue
        # FlowZ 3.8.8 shipped a separate in-app build id.
        legacy=k=='flowz' and (c['version'],c['version_code'],r['versionCode'],r['versionName'])==('v3.8.8',118,109,'1.0.9')
        require(legacy or (c['version_code']==r['versionCode'] and c['version'].lstrip('v')==r['versionName'].lstrip('v')),name+' version mismatch')
        require(c['min_version_code']<=c['version_code'],name+' update floor')
        dest=urlsplit(c['destination_apk'])
        require(dest.path=='/bio/'+name and dest.hostname=='zslowcuong.github.io' and dest.scheme=='https',name+' target')
        require(parse_qs(urlsplit(c['link4m']).query).get('url')==[c['destination_apk']],name+' Link4M')
        require(c['subtounlock_url']==cfg['subtounlock'][k] and c['subtounlock_url'].startswith('https://subtounlock.com/'),name+' SubToUnlock')
        require(c['pro_update_url']=='https://zslowcuong.github.io/bio/vip.html?app='+k and c['vip_update_url']=='https://zslowcuong.github.io/bio/?dl='+k+'&tier=vip30h#download',name+' routing')
        if k=='flowz':require(sha(args.apks/'FlowZ_VIP.apk')==r['sha256'],'FlowZ VIP differs')
        r.update({key:c[key] for key in ('version','changelog','pro_update_url','vip_update_url','subtounlock_url')})
        r.update(clientBuild=c['version_code'],released=c['release_date'])
        rows[k]=r
    data=(json.dumps(rows,ensure_ascii=False,indent=2)+'\n').encode('utf8')
    if args.check:
        require(args.out.read_bytes()==data,'stale release metadata')
        require((ROOT/'bio.html').read_bytes()==(ROOT/'index.html').read_bytes(),'stale bio.html')
    else:
        if not args.candidate:
            # Sync embedded fallbacks for browsers opening the page before config is fetched.
            old=json.loads(args.out.read_text('utf8')) if args.out.is_file() else {}
            for file in ['index.html','vip.html','api/license.js']:
                page=ROOT/file
                text=page.read_text('utf8')
                for k,row in rows.items():
                    prior=old.get(k,{}).get('version')
                    if prior and prior!=row['version']:
                        text=text.replace(prior,row['version'])
                    suffix=urlsplit(cfg[k]['destination_apk']).query
                    text=re.sub(re.escape(FILES[k])+r'\?v=\d+',lambda _:FILES[k]+'?'+suffix,text)
                if text!=page.read_text('utf8'):page.write_bytes(text.encode('utf8'))
            (ROOT/'bio.html').write_bytes((ROOT/'index.html').read_bytes())
        args.out.write_bytes(data)
    for k,v in rows.items():print(k,v['versionName'],v['versionCode'],v['size'],v['sha256'][:12])
if __name__=='__main__':main()
