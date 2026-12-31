// Postgres records for the monthly magazine: issues and per-order purchases.
// Tables are created on first use (CREATE IF NOT EXISTS). No buyer contact
// details are stored here; orders keep them, under the existing admin rules.
import {randomUUID} from 'node:crypto';
import {hasDb,q,qSchema} from '../db';
import {MAGAZINE_DEFAULT_PRICE_KES,defaultIssueTitle,isIssueId,magazineLineId,monthLabel,validPrice,type MagazineCover,type MagazineInstagram,type MagazineIssue,type MagazineSections,type MagazineSlideRef,type MagazineStatus} from '@/lib/shared/magazine';

export const MAGAZINE_SCHEMA=`
CREATE TABLE IF NOT EXISTS magazine_issues (
 id TEXT PRIMARY KEY CHECK(id ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
 title TEXT NOT NULL,
 title_locked BOOLEAN NOT NULL DEFAULT false,
 cover JSONB NOT NULL DEFAULT '{}'::jsonb,
 sections JSONB NOT NULL DEFAULT '{}'::jsonb,
 price_kes INTEGER NOT NULL DEFAULT ${MAGAZINE_DEFAULT_PRICE_KES} CHECK(price_kes>0),
 status TEXT NOT NULL DEFAULT 'building' CHECK(status IN ('building','built','published','unpublished')),
 auto_publish BOOLEAN NOT NULL DEFAULT true,
 pdf_key TEXT,
 pdf_bytes INTEGER NOT NULL DEFAULT 0,
 slides JSONB NOT NULL DEFAULT '[]'::jsonb,
 copy_source TEXT NOT NULL DEFAULT 'template' CHECK(copy_source IN ('ai','template')),
 copy_provider TEXT,
 instagram JSONB,
 build_token TEXT,
 revision INTEGER NOT NULL DEFAULT 1,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 published_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS magazine_purchases (
 order_id TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE RESTRICT,
 issue_id TEXT NOT NULL,
 amount_kes INTEGER NOT NULL CHECK(amount_kes>0),
 email_claimed_at TIMESTAMPTZ,
 emailed_at TIMESTAMPTZ,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS magazine_purchases_issue ON magazine_purchases(issue_id);
CREATE INDEX IF NOT EXISTS magazine_purchases_unsent ON magazine_purchases(created_at) WHERE emailed_at IS NULL;
`;
let ready:Promise<void>|undefined;
export function ensureMagazineSchema():Promise<void>{
 if(!hasDb())return Promise.reject(Error('db_not_configured'));
 if(!ready)ready=(async()=>{
  // orders must exist before the purchases foreign key.
  await qSchema(`CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, items JSONB NOT NULL, total INT NOT NULL, name TEXT, email TEXT, phone TEXT, status TEXT DEFAULT 'pending', mpesa_ref TEXT, mpesa_receipt TEXT, created_at TIMESTAMPTZ DEFAULT now());
   ALTER TABLE orders ADD COLUMN IF NOT EXISTS pay_method TEXT DEFAULT 'mpesa';
   ALTER TABLE orders ADD COLUMN IF NOT EXISTS paystack_ref TEXT;`);
  await qSchema(MAGAZINE_SCHEMA);
 })().catch(error=>{ready=undefined;throw error});
 return ready;
}

type Row={id:string;title:string;title_locked:boolean;cover:unknown;sections:unknown;price_kes:number;status:MagazineStatus;auto_publish:boolean;pdf_key:string|null;pdf_bytes:number;slides:unknown;copy_source:'ai'|'template';copy_provider:string|null;instagram:unknown;revision:number;created_at:string;updated_at:string;published_at:string|null};
const json=<T>(value:unknown,fallback:T):T=>{if(value==null)return fallback;if(typeof value==='string'){try{return JSON.parse(value) as T}catch{return fallback}}return value as T};
const EMPTY_SECTIONS:MagazineSections={letter:{title:'',paragraphs:[],byline:''},coverStory:null,features:{intro:'',editions:[]},charts:{intro:'',rows:[],stories:[]},events:{intro:'',recap:[],upcoming:[]},promos:[]};
function issueOf(row:Row):MagazineIssue{
 return {id:row.id,title:row.title,monthLabel:monthLabel(row.id),cover:json<MagazineCover>(row.cover,{headline:'',standfirst:'',coverLines:[],storySlug:null,image:null}),
  sections:{...EMPTY_SECTIONS,...json<Partial<MagazineSections>>(row.sections,{})},priceKes:Number(row.price_kes),status:row.status,pdfKey:row.pdf_key||null,pdfBytes:Number(row.pdf_bytes)||0,
  slides:json<MagazineSlideRef[]>(row.slides,[]).filter(s=>s&&Number.isSafeInteger(s.n)&&typeof s.key==='string').sort((a,b)=>a.n-b.n),
  copySource:row.copy_source==='ai'?'ai':'template',copyProvider:row.copy_provider||null,instagram:json<MagazineInstagram|null>(row.instagram,null),
  autoPublish:row.auto_publish!==false,titleLocked:row.title_locked===true,revision:Number(row.revision),
  createdAt:new Date(row.created_at).toISOString(),updatedAt:new Date(row.updated_at).toISOString(),publishedAt:row.published_at?new Date(row.published_at).toISOString():null};
}
const COLUMNS='id,title,title_locked,cover,sections,price_kes,status,auto_publish,pdf_key,pdf_bytes,slides,copy_source,copy_provider,instagram,revision,created_at::text,updated_at::text,published_at::text';

export async function getIssue(id:string):Promise<MagazineIssue|null>{
 if(!isIssueId(id))return null;await ensureMagazineSchema();
 const rows=await q<Row>(`SELECT ${COLUMNS} FROM magazine_issues WHERE id=$1`,[id]);
 return rows[0]?issueOf(rows[0]):null;
}
export async function listIssues():Promise<MagazineIssue[]>{
 await ensureMagazineSchema();
 return (await q<Row>(`SELECT ${COLUMNS} FROM magazine_issues ORDER BY id DESC LIMIT 120`)).map(issueOf);
}
export async function listPublishedIssues():Promise<MagazineIssue[]>{
 await ensureMagazineSchema();
 return (await q<Row>(`SELECT ${COLUMNS} FROM magazine_issues WHERE status='published' AND pdf_key IS NOT NULL ORDER BY id DESC LIMIT 60`)).map(issueOf);
}

/**
 * The single build claim. A new month inserts a 'building' row; an existing
 * row can be re-claimed only when explicitly rebuilt (force) or when an
 * earlier build crashed and its claim is older than 20 minutes. Returns the
 * claim token, or null when another build owns the month or it already exists.
 */
export async function claimIssueBuild(id:string,options:{force?:boolean}={}):Promise<string|null>{
 if(!isIssueId(id))throw Error('invalid_issue');await ensureMagazineSchema();
 const token=randomUUID();
 const rows=await q<{id:string}>(`INSERT INTO magazine_issues(id,title,status,build_token) VALUES($1,$2,'building',$3)
  ON CONFLICT(id) DO UPDATE SET status='building',build_token=EXCLUDED.build_token,updated_at=now()
  WHERE (magazine_issues.status='building' AND magazine_issues.updated_at<now()-interval '20 minutes')
     OR ($4::boolean AND magazine_issues.status<>'building')
  RETURNING id`,[id,defaultIssueTitle(id),token,options.force===true]);
 return rows.length?token:null;
}
/** A failed build leaves no half-written issue claimed: a brand-new month row is removed. */
export async function abandonIssueBuild(id:string,token:string):Promise<void>{
 await q(`DELETE FROM magazine_issues WHERE id=$1 AND build_token=$2 AND status='building' AND pdf_key IS NULL AND revision=1`,[id,token]);
 await q(`UPDATE magazine_issues SET status=CASE WHEN pdf_key IS NULL THEN 'built' ELSE 'unpublished' END,build_token=NULL,updated_at=now() WHERE id=$1 AND build_token=$2 AND status='building'`,[id,token]);
}
export async function saveBuiltIssue(id:string,token:string,content:{title:string;cover:MagazineCover;sections:MagazineSections;copySource:'ai'|'template';copyProvider:string|null}):Promise<MagazineIssue|null>{
 const rows=await q<Row>(`UPDATE magazine_issues SET title=CASE WHEN title_locked THEN title ELSE $3 END,cover=$4::jsonb,sections=$5::jsonb,copy_source=$6,copy_provider=$7,
   status='built',pdf_key=NULL,pdf_bytes=0,slides='[]'::jsonb,instagram=NULL,build_token=NULL,revision=revision+1,updated_at=now()
  WHERE id=$1 AND build_token=$2 AND status='building' RETURNING ${COLUMNS}`,
  [id,token,content.title,JSON.stringify(content.cover),JSON.stringify(content.sections),content.copySource,content.copyProvider]);
 return rows[0]?issueOf(rows[0]):null;
}
/** Storage keys an issue currently points at (so a re-render can drop the old objects). */
export async function issueObjectKeys(id:string):Promise<string[]>{
 const issue=await getIssue(id);if(!issue)return [];
 return [...(issue.pdfKey?[issue.pdfKey]:[]),...issue.slides.map(s=>s.key)];
}
export async function recordIssuePdf(id:string,key:string,bytes:number):Promise<boolean>{
 return (await q(`UPDATE magazine_issues SET pdf_key=$2,pdf_bytes=$3,updated_at=now() WHERE id=$1 AND status<>'building' RETURNING id`,[id,key,bytes])).length===1;
}
export async function recordIssueSlide(id:string,slide:MagazineSlideRef):Promise<boolean>{
 return (await q(`UPDATE magazine_issues SET slides=(SELECT COALESCE(jsonb_agg(s ORDER BY (s->>'n')::int),'[]'::jsonb) FROM (
   SELECT s FROM jsonb_array_elements(slides) s WHERE (s->>'n')::int<>$2 UNION ALL SELECT $3::jsonb) x(s)),updated_at=now()
  WHERE id=$1 AND status<>'building' RETURNING id`,[id,slide.n,JSON.stringify(slide)])).length===1;
}
/** After a full render: publish automatically (the site runs itself) unless the owner unpublished it. */
export async function completeIssueRender(id:string):Promise<MagazineIssue|null>{
 const rows=await q<Row>(`UPDATE magazine_issues SET status=CASE WHEN auto_publish THEN 'published' ELSE 'unpublished' END,
   published_at=CASE WHEN auto_publish THEN COALESCE(published_at,now()) ELSE published_at END,
   instagram=CASE WHEN auto_publish THEN COALESCE(instagram,'{"status":"pending"}'::jsonb) ELSE instagram END,
   revision=revision+1,updated_at=now()
  WHERE id=$1 AND status IN ('built','published','unpublished') AND pdf_key IS NOT NULL RETURNING ${COLUMNS}`,[id]);
 return rows[0]?issueOf(rows[0]):null;
}
export type IssueEdit={title?:string;priceKes?:number;status?:'published'|'unpublished'};
export async function updateIssue(id:string,expectedRevision:number,edit:IssueEdit):Promise<MagazineIssue|'conflict'|'not_rendered'|null>{
 const current=await getIssue(id);if(!current)return null;
 if(current.revision!==expectedRevision)return 'conflict';
 if(edit.status==='published'&&(!current.pdfKey||current.slides.length===0||current.status==='building'))return 'not_rendered';
 if(edit.priceKes!==undefined&&!validPrice(edit.priceKes))throw Error('invalid_price');
 const rows=await q<Row>(`UPDATE magazine_issues SET
   title=COALESCE($3,title),title_locked=title_locked OR $3 IS NOT NULL,price_kes=COALESCE($4,price_kes),
   status=CASE WHEN $5::text IS NULL OR status IN ('building','built') THEN status ELSE $5 END,
   auto_publish=CASE WHEN $5::text IS NULL THEN auto_publish ELSE $5='published' END,
   published_at=CASE WHEN $5='published' AND status<>'building' THEN COALESCE(published_at,now()) ELSE published_at END,
   revision=revision+1,updated_at=now()
  WHERE id=$1 AND revision=$2 RETURNING ${COLUMNS}`,[id,expectedRevision,edit.title??null,edit.priceKes??null,edit.status??null]);
 return rows[0]?issueOf(rows[0]):'conflict';
}
export async function paidPurchaseCount(id:string):Promise<number>{
 await ensureMagazineSchema();
 const rows=await q<{n:string}>(`SELECT count(*)::text AS n FROM magazine_purchases p JOIN orders o ON o.id=p.order_id WHERE p.issue_id=$1 AND o.status IN ('paid','fulfilled')`,[id]);
 const raw=rows[0]?.n, count=typeof raw==='string'&&/^\d+$/.test(raw)?Number(raw):NaN;
 if(!Number.isSafeInteger(count)||count<0)throw Error('buyer_count_unavailable');
 return count;
}
/** Delete is refused while buyers hold the issue: their library must keep working. */
export async function deleteIssue(id:string):Promise<{deleted:boolean;keys:string[];blocked?:'issue_has_buyers'}>{
 if(await paidPurchaseCount(id)>0)return {deleted:false,keys:[],blocked:'issue_has_buyers'};
 const keys=await issueObjectKeys(id);
 const rows=await q(`DELETE FROM magazine_issues WHERE id=$1 AND NOT EXISTS (SELECT 1 FROM magazine_purchases p JOIN orders o ON o.id=p.order_id WHERE p.issue_id=$1 AND o.status IN ('paid','fulfilled')) RETURNING id`,[id]);
 return {deleted:rows.length===1,keys:rows.length?keys:[]};
}
/** One poster at a time: claims the post unless it is already posted or in flight (10 min lease). */
export async function claimInstagramPost(id:string,force=false):Promise<boolean>{
 return (await q(`UPDATE magazine_issues SET instagram=jsonb_build_object('status','posting','at',now()),updated_at=now()
  WHERE id=$1 AND status='published' AND jsonb_array_length(slides)>0
   AND (instagram IS NULL OR instagram->>'status' IN ('pending','failed','not_configured') AND ($2::boolean OR instagram->>'status'<>'failed')
     OR instagram->>'status'='posting' AND (instagram->>'at')::timestamptz<now()-interval '10 minutes')
  RETURNING id`,[id,force])).length===1;
}
export async function saveInstagramState(id:string,state:MagazineInstagram):Promise<void>{
 await q(`UPDATE magazine_issues SET instagram=$2::jsonb,updated_at=now() WHERE id=$1`,[id,JSON.stringify(state)]);
}

// ---------------------------------------------------------------------------
// Purchases (one digital line per order).
// ---------------------------------------------------------------------------
export async function recordPurchase(orderId:string,issueId:string,amountKes:number):Promise<void>{
 await ensureMagazineSchema();
 await q(`INSERT INTO magazine_purchases(order_id,issue_id,amount_kes) VALUES($1,$2,$3) ON CONFLICT(order_id) DO NOTHING`,[orderId,issueId,amountKes]);
}
export type Entitlement={orderId:string;issueId:string;title:string;pdfKey:string|null;status:string;email:string;paid:boolean;emailed:boolean;paidAt:string|null};
type PurchaseRow={order_id:string;issue_id:string;title:string|null;pdf_key:string|null;status:string;email:string|null;emailed_at:string|null;created_at:string;items:unknown;total:number;amount_kes:number;pay_method:string|null;paystack_ref:string|null};
function linesMatch(items:unknown,issueId:string,amount:number){
 try{const lines=typeof items==='string'?JSON.parse(items):items;return Array.isArray(lines)&&lines.length===1&&lines[0]?.id===magazineLineId(issueId)&&Number(lines[0]?.qty)===1&&Number(lines[0]?.unit)===amount}catch{return false}
}
/**
 * The only download authority: a magazine purchase whose order is paid with
 * the exact server-priced amount on Paystack. Refunds and failed payments
 * (any other order status) end access.
 */
export async function purchaseForOrder(orderId:string):Promise<Entitlement|null>{
 if(!/^ORD-[A-Z0-9-]{4,60}$/.test(orderId))return null;
 await ensureMagazineSchema();
 const rows=await q<PurchaseRow>(`SELECT p.order_id,p.issue_id,i.title,i.pdf_key,o.status,o.email,p.emailed_at::text,o.created_at::text,o.items,o.total,p.amount_kes,o.pay_method,o.paystack_ref
  FROM magazine_purchases p JOIN orders o ON o.id=p.order_id LEFT JOIN magazine_issues i ON i.id=p.issue_id WHERE p.order_id=$1`,[orderId]);
 const row=rows[0];if(!row)return null;
 const exact=Number(row.total)===Number(row.amount_kes)&&row.pay_method==='card'&&row.paystack_ref===row.order_id&&linesMatch(row.items,row.issue_id,Number(row.amount_kes));
 const paid=exact&&['paid','fulfilled'].includes(row.status);
 return {orderId:row.order_id,issueId:row.issue_id,title:row.title||defaultIssueTitle(row.issue_id),pdfKey:row.pdf_key,status:row.status,email:String(row.email||''),paid,emailed:!!row.emailed_at,paidAt:paid?new Date(row.created_at).toISOString():null};
}
export async function purchasesForBuyer(userId:number):Promise<{orderId:string;issueId:string;title:string;purchasedAt:string}[]>{
 if(!Number.isSafeInteger(userId)||userId<1)return [];
 await ensureMagazineSchema();
 const rows=await q<PurchaseRow&{user_id:number}>(`SELECT p.order_id,p.issue_id,i.title,o.created_at::text,o.items,o.total,p.amount_kes,o.status,o.pay_method,o.paystack_ref
  FROM magazine_purchases p JOIN orders o ON o.id=p.order_id LEFT JOIN magazine_issues i ON i.id=p.issue_id
  WHERE o.user_id=$1 AND o.status IN ('paid','fulfilled') ORDER BY p.issue_id DESC LIMIT 60`,[userId]);
 return rows.filter(row=>Number(row.total)===Number(row.amount_kes)&&linesMatch(row.items,row.issue_id,Number(row.amount_kes)))
  .map(row=>({orderId:row.order_id,issueId:row.issue_id,title:row.title||defaultIssueTitle(row.issue_id),purchasedAt:new Date(row.created_at).toISOString()}));
}
/** Paid purchases whose delivery email has not gone out (cron recovery). */
export async function unsentPaidPurchases(limit=10):Promise<string[]>{
 await ensureMagazineSchema();
 const rows=await q<{order_id:string}>(`SELECT p.order_id FROM magazine_purchases p JOIN orders o ON o.id=p.order_id
  WHERE p.emailed_at IS NULL AND o.status IN ('paid','fulfilled') AND COALESCE(o.email,'')<>''
   AND (p.email_claimed_at IS NULL OR p.email_claimed_at<now()-interval '10 minutes') AND p.created_at>now()-interval '30 days'
  ORDER BY p.created_at LIMIT $1`,[Math.max(1,Math.min(50,limit))]);
 return rows.map(row=>row.order_id);
}
export async function claimPurchaseEmail(orderId:string):Promise<boolean>{
 return (await q(`UPDATE magazine_purchases SET email_claimed_at=now() WHERE order_id=$1 AND emailed_at IS NULL AND (email_claimed_at IS NULL OR email_claimed_at<now()-interval '10 minutes') RETURNING order_id`,[orderId])).length===1;
}
export async function finishPurchaseEmail(orderId:string,sent:boolean):Promise<void>{
 await q(sent?`UPDATE magazine_purchases SET emailed_at=now() WHERE order_id=$1`:`UPDATE magazine_purchases SET email_claimed_at=NULL WHERE order_id=$1 AND emailed_at IS NULL`,[orderId]);
}
