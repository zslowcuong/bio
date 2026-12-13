export const activePlans = ['3D','7D','30D','90D','LIFE'];
export function transfers(record, now=Date.now()) {
  const code = String(record.planCode || record.plan || '').toUpperCase();
  const combo = record.allApps || record.appId === 'all' || String(record.key || '').startsWith('FLOWALL-');
  const fixed = Boolean(record.noHwidChange || record.source === 'EVENT_2000_FOLLOWER');
  const limit = fixed ? 0 : ({'7D':1,'30D':1,'90D':2,'365D':combo?3:2,'1Y':combo?3:2,LIFE:combo?3:2})[code] || 0;
  const used = Math.max(Number(record.hwidChanges || 0), Number(record.changeHwidCount || 0));
  const next = Number(record.lastChangedAtUtc || 0) + 30*86400000;
  return {remainingFree:Math.max(0,limit-used),maxFreeChanges:limit,nextChangeUtc:next>now?next:0};
}
