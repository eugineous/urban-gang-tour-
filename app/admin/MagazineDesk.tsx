'use client';
import {useCallback,useEffect,useState} from 'react';
import {fetchWithTimeout} from '@/lib/client/fetch-with-timeout';

// Control Room -> Magazine. Server-enforced roles (app/api/admin/magazine):
// super_admin or crew_admin with the 'content' perm can list, preview,
// build/rebuild, edit price/title and publish/unpublish; only super_admin
// (the owner) can delete. Buyer contact details never reach this screen.
type Slide={n:number;bytes:number};
type Issue={id:string;title:string;monthLabel:string;status:'building'|'built'|'published'|'unpublished';priceKes:number;revision:number;
 cover:{headline:string;standfirst:string;coverLines:string[]};sections:{letter:{title:string;paragraphs:string[];byline:string};coverStory:string|null;editions:{label:string;count:number}[];charts:number;events:number};
 rendered:boolean;pdfBytes:number;slides:Slide[];expectedSlides:number;copySource:'ai'|'template';copyProvider:string|null;
 instagram:{status:string;code?:string;at?:string}|null;autoPublish:boolean;buyers:number|null;publishedAt:string|null};
type Desk={buyerCountsVersion?:number;issues:Issue[];instagram:{autopost:boolean};defaults:{priceKes:number};storage:boolean;renderDispatch:boolean};
const STATUS:Record<Issue['status'],string>={building:'Building',built:'Waiting for render',published:'Published',unpublished:'Unpublished'};
const ERRORS:Record<string,string>={insufficient_stories:'Not enough published stories that month (at least 3 are needed).',issue_exists:'That month already has an issue. Use Rebuild.',build_in_progress:'A build is already running. Refresh in a minute.',issue_changed:'Someone else changed this issue. Refreshed.',issue_not_rendered:'This issue has not been rendered yet. Wait for the render, then publish.',issue_has_buyers:'Buyers own this issue, so it cannot be deleted. Unpublish it instead.',instagram_not_connected:'Instagram is not connected.',invalid_price:'Price must be a whole number of shillings between 20 and 100,000.',invalid_title:'Title must be 4 to 140 characters.',forbidden:'Your account cannot do that.',unauthorized:'Your session ended. Sign in again.'};
const kb=(n:number)=>n>1048576?(n/1048576).toFixed(1)+' MB':Math.round(n/1024)+' KB';
const preview=(id:string,kind:string,n?:number)=>`/api/admin/magazine/preview?id=${id}&kind=${kind}${n?'&n='+n:''}`;
function lastMonth(){const d=new Date(Date.now()+3*3600_000);const y=d.getUTCMonth()===0?d.getUTCFullYear()-1:d.getUTCFullYear(),m=d.getUTCMonth()===0?12:d.getUTCMonth();return y+'-'+String(m).padStart(2,'0')}

export default function MagazineDesk(){
 const [desk,setDesk]=useState<Desk|null>(null),[error,setError]=useState(''),[note,setNote]=useState(''),[busy,setBusy]=useState(false),[month,setMonth]=useState(lastMonth());
 const [edits,setEdits]=useState<Record<string,{title:string;price:string}>>({});
 const load=useCallback(async()=>{try{const r=await fetchWithTimeout('/api/admin/magazine',{cache:'no-store'});const d=await r.json();if(!r.ok)throw Error(d.error||'');setDesk(d);setError('')}catch(e){setDesk(null);setError(ERRORS[e instanceof Error?e.message:'']||'Could not load the magazine desk. Try again.')}},[]);
 useEffect(()=>{void load()},[load]);
 async function call(method:'POST'|'PATCH'|'DELETE',body:Record<string,unknown>|null,query='',done=''){
  if(busy)return;setBusy(true);setError('');setNote('');
  try{
   const r=await fetchWithTimeout('/api/admin/magazine'+query,{method,headers:body?{'Content-Type':'application/json'}:{},...(body?{body:JSON.stringify(body)}:{})},120000);
   const d=await r.json().catch(()=>({}));
   if(!r.ok)throw Error(d.error||'');
   setNote(done+(d.render==='dispatched'?' The render has started; slides and PDF appear in a few minutes.':d.render==='not_configured'?' Rendering runs on the monthly schedule (connect GH_DISPATCH_TOKEN to render immediately).':''));
   await load();
  }catch(e){const code=e instanceof Error?e.message:'';setError(ERRORS[code]||'That did not work. Try again.');if(code==='issue_changed')await load()}
  finally{setBusy(false)}
 }
 const edit=(issue:Issue)=>edits[issue.id]??{title:issue.title,price:String(issue.priceKes)};
 return <section className="cr-panel" aria-labelledby="cr-magazine-title">
  <div className="cr-toolbar">
   <div><h2 id="cr-magazine-title">Magazine</h2><p className="cr-muted">Built automatically on the 1st of every month from published Urban News stories, rendered to a PDF and a 1080x1350 Instagram carousel, then put on sale at /magazine. You can rebuild, change the price or title, publish, unpublish or delete.</p></div>
  </div>
  {desk&&!desk.instagram.autopost&&<p className="cr-notice">Connect Instagram to auto-post: add the Worker secrets INSTAGRAM_USER_ID and META_ACCESS_TOKEN (or META_IG_USER_ID and META_IG_TOKEN). Until then, download each issue's slides below and post them as a carousel by hand.</p>}
  {desk&&!desk.storage&&<p className="cr-notice error">Private storage (the UGT_MEDIA binding) is not available, so rendered issues cannot be saved.</p>}
  {error&&<p className="cr-notice error" role="alert">{error}</p>}
  {note&&<p className="cr-notice" role="status">{note}</p>}
  <form className="cr-toolbar" onSubmit={e=>{e.preventDefault();void call('POST',{action:'build',id:month},'','Issue built.')}} style={{flexWrap:'wrap',gap:8}}>
   <label>Build a month <input type="month" value={month} onChange={e=>setMonth(e.target.value)} required/></label>
   <button type="submit" disabled={busy}>Build issue</button>
  </form>
  {!desk&&!error&&<p className="cr-muted" role="status">Loading issues…</p>}
  {desk&&!desk.issues.length&&<p className="cr-muted">No issues yet. The first one is built automatically on the 1st.</p>}
  <div style={{display:'grid',gap:16}}>
   {desk?.issues.map(issue=>{const e=edit(issue),buyerCount=desk.buyerCountsVersion===1&&typeof issue.buyers==='number'&&Number.isSafeInteger(issue.buyers)&&issue.buyers>=0?issue.buyers:null;return <article key={issue.id} className="cr-card" style={{display:'grid',gap:12,padding:16,border:'1px solid rgba(10,10,10,.12)',borderRadius:16,minWidth:0}}>
    <header style={{display:'flex',flexWrap:'wrap',justifyContent:'space-between',gap:8}}>
     <div style={{minWidth:0}}><h3 style={{margin:0}}>{issue.title}</h3><p className="cr-muted" style={{margin:'4px 0 0'}}>{issue.cover.headline}</p></div>
     <span className="cr-badge" data-state={issue.status==='published'?'Published':'Draft'}>{STATUS[issue.status]}</span>
    </header>
    <p className="cr-muted" style={{margin:0}}>Copy: {issue.copySource==='ai'?'AI ('+(issue.copyProvider||'provider')+')':'template'} · {issue.sections.editions.map(x=>x.label+' '+x.count).join(', ')} · {issue.sections.charts} chart rows · {issue.sections.events} events · {buyerCount===null?'Buyer count unavailable':buyerCount+' buyer'+(buyerCount===1?'':'s')}{issue.rendered?' · PDF '+kb(issue.pdfBytes):''}</p>
    <form onSubmit={ev=>{ev.preventDefault();const price=Number(e.price);const body:Record<string,unknown>={id:issue.id,expectedRevision:issue.revision};if(e.title.trim()!==issue.title)body.title=e.title.trim();if(price!==issue.priceKes)body.priceKes=price;if(Object.keys(body).length>2)void call('PATCH',body,'','Saved.')}} style={{display:'flex',flexWrap:'wrap',gap:8,alignItems:'end'}}>
     <label style={{flex:'1 1 220px',minWidth:0}}>Title<input value={e.title} maxLength={140} onChange={x=>setEdits(s=>({...s,[issue.id]:{...e,title:x.target.value}}))} style={{width:'100%'}}/></label>
     <label style={{flex:'0 1 140px'}}>Price (KES)<input inputMode="numeric" value={e.price} onChange={x=>setEdits(s=>({...s,[issue.id]:{...e,price:x.target.value.replace(/[^\d]/g,'')}}))} style={{width:'100%'}}/></label>
     <button type="submit" disabled={busy}>Save</button>
    </form>
    <div style={{display:'flex',flexWrap:'wrap',gap:8}}>
     {issue.status!=='building'&&<a className="cr-secondary" href={preview(issue.id,'html')} target="_blank" rel="noopener">Preview layout</a>}
     {issue.rendered&&<a className="cr-secondary" href={preview(issue.id,'pdf')} target="_blank" rel="noopener">Open PDF</a>}
     {issue.status==='published'&&<a className="cr-secondary" href={'/magazine/'+issue.id} target="_blank" rel="noopener">View on site</a>}
     {issue.status==='published'?<button type="button" className="cr-secondary" disabled={busy} onClick={()=>void call('PATCH',{id:issue.id,expectedRevision:issue.revision,status:'unpublished'},'','Unpublished.')}>Unpublish</button>
      :issue.rendered&&issue.status!=='building'?<button type="button" disabled={busy} onClick={()=>void call('PATCH',{id:issue.id,expectedRevision:issue.revision,status:'published'},'','Published.')}>Publish</button>:null}
     <button type="button" className="cr-secondary" disabled={busy||issue.status==='building'} onClick={()=>{if(confirm('Rebuild this issue from the latest stories? Price and title edits are kept; the PDF and slides are re-rendered.'))void call('POST',{action:'rebuild',id:issue.id},'','Rebuilt.')}}>Rebuild</button>
     {issue.status!=='building'&&!issue.rendered&&<button type="button" className="cr-secondary" disabled={busy} onClick={()=>void call('POST',{action:'render',id:issue.id},'','Render requested.')}>Render now</button>}
     {desk.instagram.autopost&&issue.status==='published'&&issue.instagram?.status!=='posted'&&<button type="button" className="cr-secondary" disabled={busy} onClick={()=>void call('POST',{action:'post_instagram',id:issue.id},'','Posting to Instagram.')}>Post to Instagram</button>}
     <button type="button" className="cr-text-link danger" disabled={busy||buyerCount===null||buyerCount>0} title={buyerCount===null?'Buyer count unavailable. Refresh before deleting.':buyerCount>0?'Buyers own this issue; unpublish instead.':'Owner only'} onClick={()=>{if(confirm(`Delete the ${issue.monthLabel} issue, its PDF and slides? This cannot be undone.`))void call('DELETE',null,'?id='+issue.id,'Deleted.')}}>Delete</button>
    </div>
    <div>
     <p className="cr-muted" style={{margin:'0 0 8px'}}>Instagram carousel: {issue.slides.length}/{issue.expectedSlides} slides{issue.instagram?' · '+(issue.instagram.status==='posted'?'posted':issue.instagram.status==='failed'?'post failed ('+(issue.instagram.code||'error')+')':issue.instagram.status==='not_configured'?'connect Instagram to auto-post':issue.instagram.status):''}</p>
     {issue.slides.length>0&&<>
      <ul style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(88px,1fr))',gap:8,listStyle:'none',margin:'0 0 8px',padding:0}}>
       {issue.slides.map(s=><li key={s.n}><a href={preview(issue.id,'slide',s.n)} target="_blank" rel="noopener"><img src={preview(issue.id,'slide',s.n)} alt={'Slide '+s.n} loading="lazy" width={108} height={135} style={{width:'100%',height:'auto',aspectRatio:'4/5',objectFit:'cover',borderRadius:8,display:'block'}}/></a><small className="cr-muted">{s.n} · {kb(s.bytes)}</small></li>)}
      </ul>
      <a className="cr-secondary" href={preview(issue.id,'slides')}>Download all slides (.zip)</a>
     </>}
    </div>
   </article>})}
  </div>
 </section>;
}
