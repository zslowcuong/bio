import {test} from 'node:test';
import assert from 'node:assert/strict';
import shop from '../api/shop.js';
import {dbHsetJson, getBackendStatus} from '../api/_shared.js';

test('A pending invoice must never inherit a completed one for this device',async()=>{
  // This fixture must run in the in-memory backend, without payment providers.
  assert.equal(getBackendStatus().dbMode,'MEMORY_FALLBACK');
  assert.ok(!process.env.SEPAY_API_KEY && !process.env.SEPAY_WEBHOOK_SECRET);
  const sample={appId:'all',hwid:'TEST-LOCAL',planCode:'7D',price:24000};
  const paid={...sample,orderCode:'ORD980001',status:'COMPLETED',key:'TEST-KEY'};
  const pending={...sample,orderCode:'ORD980002',status:'PENDING'};
  for(const o of [paid,pending])await dbHsetJson('flowly:orders_map',o.orderCode,o);
  async function check(orderCode){
    let result;
    const res={setHeader(){},status(code){this.code=code;return this},json(body){result={code:this.code,body}}};
    await shop({method:'GET',query:{action:'check_order',orderCode},headers:{}},res);
    return result;
  }
  const x=await check(pending.orderCode);
  assert.equal(x.code,200);assert.equal(x.body.paid,false);
  assert.equal(x.body.order.orderCode,pending.orderCode);
  assert.ok(!JSON.stringify(x.body).includes('TEST-KEY'));
  const y=await check(paid.orderCode);
  assert.equal(y.body.paid,true);assert.equal(y.body.order.key,'TEST-KEY');
  assert.equal((await check('ORD980003')).code,404);
});
