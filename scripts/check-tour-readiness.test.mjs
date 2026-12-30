import assert from 'node:assert/strict';
import test from 'node:test';
import {checkReadiness} from './check-tour-readiness.mjs';

test('separates configured services from catalogue outages',async()=>{
  const report=await checkReadiness(async url=>url.endsWith('/health')
    ?Response.json({ok:true,services:{database:'configured'}})
    :Response.json({error:'private diagnostic'}, {status:503}));
  assert.equal(report.readable,false);
  assert.equal(report.checks.events.http,503);
  assert.equal(report.checks.products.state,'unavailable');
  assert.ok(!JSON.stringify(report).includes('private diagnostic'));
});
test('reports empty results separately and does not retain records',async()=>{
  const calls=[];
  const report=await checkReadiness(async (url,init)=>{
    calls.push([url,init.method,init.credentials,init.redirect]);
    return Response.json({ok:true,events:[],products:[{id:'sensitive'}]});
  });
  assert.equal(calls.length,3);
  assert.ok(calls.every(([url,method,credentials,redirect])=>new URL(url).origin==='https://urbangangtour.co.ke'&&method==='GET'&&credentials==='omit'&&redirect==='manual'));
  assert.equal(report.readable,true);
  assert.equal(report.checks.events.state,'empty');
  assert.equal(report.checks.products.count,1);
  assert.ok(!JSON.stringify(report).includes('sensitive'));
});
test('rejects malformed and substituted responses',async()=>{
  for(const make of [()=>Response.redirect('https://example.org'),()=>new Response('<html>'),()=>Response.json({ok:true,events:[null]}),()=>Response.json({ok:false,products:[],events:[]}),()=>{throw Error('private diagnostic')}]){
    const report=await checkReadiness(make);
    assert.equal(report.readable,false);
    assert.ok(!JSON.stringify(report).includes('private diagnostic'));
  }
});
