import {parsePlan} from '../shared/partnership';
import {OPS_LEAD_LIMIT,OPS_PROMO_LIMIT,leadListSql,promoListSql,leadInsertSql,leadUpdateSql,leadMoveSql,leadConvertSql,leadDeleteSql,promoInsertSql,promoUpdateSql,promoDeleteSql} from './pipeline-promo-sql';
const LEAD_STAGES=['new','contacted','negotiating','confirmed','contracted','completed','lost'] as const;
type Query=(sql:string,params?:any[])=>Promise<any[]>;
const bad=(error:string,status=400)=>({status,body:{error}});
const success=(body:Record<string,unknown>)=>({status:200,body});
export const pipelinePromoKinds=new Set(['lead.save','lead.move','lead.convert','lead.delete','promo.save','promo.delete']);
export const pipelinePromoViews=new Set(['leads','promos']);
export const pipelinePromoPerm=(key:string)=>key==='leads'||key.startsWith('lead.')?'ops_pipeline':'ops_promos';
export const pipelinePromoLike=(key:string)=>key.trim().startsWith('lead.')||key.trim().startsWith('promo.');
function opsRecordId(v: unknown): number | null {
  return typeof v==="number"&&Number.isSafeInteger(v)&&v>0&&v<=2147483647?v:null;
}
function validOpsRevision(v: unknown): v is string { return typeof v==="string"&&/^[a-f0-9]{32}$/.test(v); }
function validOpsText(v: unknown,max:number): v is string {return typeof v==="string"&&v.length<=max;}
function validOpsDate(v: unknown): v is string|null {
  if(v===null)return true;
  if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
  const time=Date.parse(v+'T00:00:00Z');
  return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===v;
}

export async function readPipelinePromo(view:string,q:Query){
 const lead=view==='leads';
 if(!pipelinePromoViews.has(view))return bad('invalid_view');
 const rows=await q(lead?leadListSql:promoListSql);
 if(rows.length>(lead?OPS_LEAD_LIMIT:OPS_PROMO_LIMIT))return bad(lead?'lead_records_exceed_safe_list_limit':'promo_records_exceed_safe_list_limit',409);
 return success({ok:true,rows,complete:true});
}
export async function applyPipelinePromo(kind:string,d:any,actor:string,q:Query){
 if(!d||typeof d!=='object'||Array.isArray(d))return bad('invalid_data');
 switch(kind){
       case "lead.save": {
        const plan=parsePlan(d.partnership);
        if(d.partnership!=null&&!plan)return bad("invalid_partnership");
        const id=opsRecordId(d.id);
        if(d.id!=null&&!id)return bad("invalid_id");
        if(!validOpsText(d.name,200)||!d.name.trim()||!validOpsText(d.org,200)||!validOpsText(d.phone,40)||!validOpsText(d.email,200)||!validOpsText(d.note,2000))return bad("invalid_lead_fields");
        if(id&&!validOpsRevision(d.expectedRevision))return bad("missing_revision",409);
        const fields=[d.name,d.org,d.phone,d.email,d.note];
        const payload=plan?JSON.stringify(plan):null;
        const row=id?await q(leadUpdateSql,[...fields,id,payload,d.expectedRevision,actor]):await q(leadInsertSql,[...fields,payload,actor]);
        if(!row.length)return bad("lead_changed_or_missing",409);
        return success({ok:true,row:row[0]});
      }
      case "lead.move": {
        const id=opsRecordId(d.id),stage=d.stage;
        if(!id)return bad("invalid_id");
        if(!(LEAD_STAGES as readonly string[]).includes(stage))return bad("bad_stage");
        if(!validOpsRevision(d.expectedRevision))return bad("missing_revision",409);
        const lostReason=stage==="lost"?d.lostReason:"";
        if(!validOpsText(lostReason,300)||(stage==="lost"&&!lostReason.trim()))return bad("invalid_lost_reason");
        const row=await q(leadMoveSql,[stage,lostReason,id,d.expectedRevision,actor]);
        if(!row.length)return bad("lead_changed_missing_or_invalid_transition",409);
        return success({ok:true,row:row[0]});
      }
      case "lead.convert": {
        const id=opsRecordId(d.id);
        if(!id)return bad("invalid_id");
        if(!validOpsRevision(d.expectedRevision))return bad("missing_revision",409);
        const row=await q(leadConvertSql,[id,d.expectedRevision,actor]);
        if(!row.length)return bad("lead_changed_missing_or_not_ready",409);
        return success({ok:true,row:row[0],eventId:row[0].event_id});
      }
      case "lead.delete": {
        const id=opsRecordId(d.id);
        if(!id)return bad("invalid_id");
        if(!validOpsRevision(d.expectedRevision))return bad("missing_revision",409);
        const row=await q(leadDeleteSql,[id,d.expectedRevision,actor]);
        if(!row.length)return bad("lead_changed_missing_or_linked",409);
        return success({ok:true,id:row[0].id,revision:row[0].revision});
      }

      // ---- Promos ----
      case "promo.save": {
        const id=opsRecordId(d.id),promoType=d.promoType,discount=d.discount;
        if(d.id!=null&&!id)return bad("invalid_id");
        if(id&&!validOpsRevision(d.expectedRevision))return bad("missing_revision",409);
        if(!validOpsText(d.name,200)||!d.name.trim()||!["percent","fixed"].includes(promoType)||typeof discount!=="number"||!Number.isFinite(discount)||discount<=0||(promoType==="percent"&&discount>100)||!Array.isArray(d.productIds)||d.productIds.length>100||d.productIds.some((p:unknown)=>!validOpsText(p,100)||!p.trim())||!validOpsDate(d.startsOn)||!validOpsDate(d.endsOn)||(d.startsOn&&d.endsOn&&d.startsOn>d.endsOn)||!validOpsText(d.bannerText,300)||!validOpsText(d.code,60)||(d.maxUses!==null&&!opsRecordId(d.maxUses))||typeof d.active!=="boolean")return bad("invalid_promo_fields");
        const fields=[d.name,promoType,discount,JSON.stringify(d.productIds),d.startsOn,d.endsOn,d.bannerText,d.code,d.maxUses,d.active];
        const row=id?await q(promoUpdateSql,[...fields,id,d.expectedRevision,actor]):await q(promoInsertSql,[...fields,actor]);
        if(!row.length)return bad("promo_changed_or_missing",409);
        return success({ok:true,row:row[0]});
      }
      case "promo.delete": {
        const id=opsRecordId(d.id);
        if(!id)return bad("invalid_id");
        if(!validOpsRevision(d.expectedRevision))return bad("missing_revision",409);
        const row=await q(promoDeleteSql,[id,d.expectedRevision,actor]);
        if(!row.length)return bad("promo_changed_missing_or_used",409);
        return success({ok:true,id:row[0].id,revision:row[0].revision});
      }


 default:return bad('invalid_kind');
 }
}
