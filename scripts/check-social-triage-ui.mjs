import assert from 'node:assert/strict';
import {opsScreen} from '../ai-ops/screen.mjs';
import {emptyWatch} from '../ai-ops/watch.mjs';
const {Window}=await import(process.env.UGT_HAPPY_DOM_MODULE||'happy-dom');
const html=await opsScreen().text(),script=html.match(/<script[^>]*>([\s\S]*?)<\/script>/)?.[1];
assert(script);
const w=new Window({url:'https://urbangangtour.co.ke/admin/ai-ops',settings:{disableJavaScriptFileLoading:true,disableCSSFileLoading:true,disableIframePageLoading:true}});
const grant={id:'a'.repeat(64),provider:'facebook',profile:'ugt',username:'UGT fixture',canReply:true,expires:Date.now()+86400000};
const watch={...emptyWatch(),checks:true,socialStatus:[{...grant,at:Date.now(),messages:'checked-bounded',comments:'unavailable'}]};
const state={accounts:[],socialAccounts:[grant],config:{mailboxes:[],socialAccounts:[grant],connected:false,financeLedger:false},watch,work:[],audit:[]};
const calls=[],errors=[];
w.addEventListener('error',e=>errors.push(e.message));w.addEventListener('unhandledrejection',e=>errors.push(String(e.reason)));
w.fetch=async(url,opt)=>{assert.equal(new URL(url,w.location.href).pathname,'/admin/ai-ops/action');const body=JSON.parse(opt.body);calls.push(body);
 if(body.action==='state')return Response.json(state);
 if(body.action==='workflow'&&body.department==='social-triage'){watch.socialTriage=body.enabled;return Response.json({ok:true})}
 throw Error('Unexpected fixture action '+body.action);
};
try{
 w.document.write(html.replace(/<script[^>]*>[\s\S]*?<\/script>/,''));
 w.eval(script);await new Promise(r=>setTimeout(r,300));
 const body=()=>w.document.body.textContent;
 assert(body().includes('Social reply triage'));assert(body().includes('Review tasks only, no automatic sends'));assert(body().includes('messages checked-bounded, comments unavailable'));assert(body().includes('Enabled · awaiting ChatGPT consent'));
 const button=[...w.document.querySelectorAll('button')].find(b=>b.textContent==='Pause social triage');assert(button);button.click();await new Promise(r=>setTimeout(r,250));assert(body().includes('Social checks paused'));assert.equal(calls.filter(c=>c.action==='workflow').length,1);assert.deepEqual(calls.find(c=>c.action==='workflow'),{action:'workflow',department:'social-triage',enabled:false});
 assert(calls.every(c=>['state','workflow'].includes(c.action)));assert.deepEqual(errors,[]);console.log('PASS exact AI Operations HTML triage status and pause toggle; mock only');
}finally{await w.happyDOM.close()}
