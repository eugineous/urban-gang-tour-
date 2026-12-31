// Dry-run only; exact retained Control Room module. No write/network/upload.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const p={
  "baseSha": "0c7421ffc695ebb4b365378da8ec474f797045f47e1c87478b5c0bb41d6db91e",
  "anchor": "  if(workspaceRequest(req,current,owner))return addActivity(workspaceScreen(url.searchParams.get('workspace')||'overview'));",
  "after": "  // The Executive Control Room is authoritative for verified owners.\n  // Operational tabs stay available; retired editorial records are retained\n  // privately, not exposed through an old page or renderer override.\n  if(path==='/admin'&&['GET','HEAD'].includes(req.method)&&url.origin==='https://urbangangtour.co.ke'&&current?.version===2&&owner&&current.email===owner&&url.searchParams.get('signin')!=='1'){\n   const retiredTab=value=>['content','urban news','newsroom'].includes(String(value||'').trim().toLowerCase().replace(/[\\s_-]+/g,' '));\n   const redirectAdmin=location=>new Response(null,{status:302,headers:{...headers,Location:location}});\n   if(url.searchParams.getAll('tab').some(retiredTab))return redirectAdmin('/admin?workspace=social');\n   if(url.searchParams.getAll('tab').some(value=>value.trim().toLowerCase()==='inbox'))return redirectAdmin('/admin/mail');\n   const override=url.searchParams.has('legacy')||url.searchParams.getAll('renderer').some(value=>value.trim().toLowerCase()==='next');\n   const tab=url.searchParams.get('tab'),dashboard=!tab||tab==='Dashboard';\n   if(override||(dashboard&&url.searchParams.has('return'))){\n    let target=new URL(url.href);\n    // Honor legitimate local admin return destinations without forwarding\n    // an external URL or leaving a return parameter that bypasses the new UI.\n    if(dashboard&&url.searchParams.has('return')){\n     const raw=url.searchParams.get('return')||'';\n     if(raw.length<=2048&&/^\\/admin(?:[/?#]|$)/.test(raw)&&!/[\\\\\\u0000-\\u001f\\u007f]/.test(raw)){\n      const next=new URL(raw,url.origin);\n      if(next.origin===url.origin&&/^\\/admin(?:\\/|$)/.test(next.pathname))target=next;\n     }\n    }\n    target.searchParams.delete('legacy');\n    target.searchParams.delete('renderer');\n    target.searchParams.delete('return');\n    if(target.pathname.replace(/\\/+$/,'')==='/admin'){\n     if(target.searchParams.getAll('tab').some(retiredTab))return redirectAdmin('/admin?workspace=social');\n     if(target.searchParams.getAll('tab').some(value=>value.trim().toLowerCase()==='inbox'))return redirectAdmin('/admin/mail');\n     const desired=target.searchParams.get('tab');\n     target.pathname='/admin';\n     // The verified direct renderer is preferred on supported operational tabs.\n     // Other real tabs retain their existing authenticated operational renderer.\n     if(!desired||desired==='Dashboard')target.searchParams.delete('tab');\n     else if(['Invoices','Event Operations','Budgeter','Merch Desk','Marketplace','Reviews','People','Traffic','Site & SEO','Connected Tools','Sessions','Documents','Magazine'].includes(desired)){\n      target.searchParams.set('tab',desired);target.searchParams.set('renderer','direct');\n     }else target.searchParams.set('tab',desired);\n    }\n    return redirectAdmin(target.pathname+target.search+target.hash);\n   }\n  }\n  if(workspaceRequest(req,current,owner))return addActivity(workspaceScreen(url.searchParams.get('workspace')||'overview'));",
  "guards": [
    "if(current?.version===2){",
    "const durable=current.email===owner&&await ownerSessionRequest(env,'check',current.id,current.email,navigation||validActivity);",
    "if(path==='/admin'&&req.method==='GET'&&(!current||url.searchParams.get('signin')==='1'))return loginPage(env);",
    "if(['/api/admin/google','/api/admin/login'].includes(path)&&req.method!=='DELETE')return reply({error:'approval_required'},403);",
    "const adminPage=legacyAdminPage(req,current,owner,env);",
    "const sessionsResult=ownerSessionManagement(req,current,owner);if(sessionsResult)return sessionsResult;",
    "if(path==='/api/admin/login'&&req.method==='DELETE'&&current?.version===2){"
  ],
  "expectedSha": "7a8fe7946d80c9acbc48bf6108882afad83ee4d1eb5422f6ace528235552cf3f"
};
const hash=s=>createHash('sha256').update(s,'utf8').digest('hex');
const [path]=process.argv.slice(2);
if(!path)throw Error('Usage: node scripts/stage-owner-admin-retirement.mjs control-room.mjs');
const module=readFileSync(path,'utf8');
if(hash(module)!==p.baseSha||module.split(p.anchor).length!==2||p.guards.some(s=>module.split(s).length!==2))throw Error('exact live Control Room module mismatch');
const out=module.replace(p.anchor,()=>p.after);
if(hash(out)!==p.expectedSha||out.split(p.after).length!==2||out.replace(p.after,()=>p.anchor)!==module||p.guards.some(s=>out.split(s).length!==2))throw Error('exact reverse/auth guard mismatch');
console.log(JSON.stringify({status:'dry-run-only',before:hash(module),after:hash(out),chars:out.length,reverse:true,authGuards:p.guards.length}));
