// PostgreSQL statements shared by the scoped ops route and isolated SQL fixtures.
// Revision hashes are concurrency tokens, never an authorization mechanism.
// Each write and its audit entry are one statement, so an audit failure rolls
// back business writes. No private contact details or discount codes in audit.
const rev=(alias:string)=>`md5(to_jsonb(${alias})::text)`;
export const OPS_LEAD_LIMIT=500;
export const OPS_PROMO_LIMIT=200;
export const leadListSql=`SELECT l.*, ${rev('l')} AS revision FROM ops_leads l ORDER BY updated_at DESC NULLS LAST,id DESC LIMIT ${OPS_LEAD_LIMIT+1}`;
export const promoListSql=`SELECT p.*, ${rev('p')} AS revision FROM ops_promos p ORDER BY id DESC LIMIT ${OPS_PROMO_LIMIT+1}`;
const audited=(change:string,actor:string,action:string,detail:string)=>`WITH changed AS (${change}), audited AS (
 INSERT INTO audit_log(actor,action,detail) SELECT ${actor},'${action}',${detail} FROM changed RETURNING id
) SELECT changed.*, ${rev('changed')} AS revision FROM changed CROSS JOIN audited`;
export const leadInsertSql=audited(
 `INSERT INTO ops_leads(name,org,phone,email,note,stage,lost_reason,partnership) VALUES($1,$2,$3,$4,$5,'new','',$6::jsonb) RETURNING *`,
 '$7','ops.lead.save',"jsonb_build_object('id',changed.id,'stage',changed.stage)");
export const leadUpdateSql=audited(
 `UPDATE ops_leads l SET name=$1,org=$2,phone=$3,email=$4,note=$5,partnership=COALESCE($7::jsonb,l.partnership),updated_at=now()
 WHERE l.id=$6 AND ${rev('l')}=$8 RETURNING l.*`,
 '$9','ops.lead.save',"jsonb_build_object('id',changed.id,'stage',changed.stage)");
export const leadMoveSql=audited(
 `UPDATE ops_leads l SET stage=$1,lost_reason=$2,updated_at=now()
 WHERE l.id=$3 AND ${rev('l')}=$4 AND
 (( $1='lost' AND l.stage IN ('new','contacted','negotiating','confirmed','contracted') AND length($2)>0 )
 OR (l.stage<>'lost' AND $1<>'lost' AND COALESCE(abs(array_position(ARRAY['new','contacted','negotiating','confirmed','contracted','completed']::text[],l.stage)-array_position(ARRAY['new','contacted','negotiating','confirmed','contracted','completed']::text[],$1)),0)=1))
 RETURNING l.*`,
 '$5','ops.lead.move',"jsonb_build_object('id',changed.id,'stage',changed.stage)");
// Lock the lead before testing its revision and eligibility. A second request
// sees the newly linked row and creates no event. The foreign key, link and
// audit all commit together or roll back together.
export const leadConvertSql=`WITH locked AS MATERIALIZED (
 SELECT l.* FROM ops_leads l WHERE l.id=$1 FOR UPDATE
), created AS (
 INSERT INTO ops_events(name,school,status)
 SELECT CASE WHEN COALESCE(org,'')<>'' THEN org||' event' ELSE name||' event' END,COALESCE(org,''),'planned'
 FROM locked WHERE ${rev('locked')}=$2 AND event_id IS NULL AND stage IN ('confirmed','contracted') RETURNING id
), changed AS (
 UPDATE ops_leads l SET event_id=created.id,updated_at=now() FROM created
 WHERE l.id=$1 RETURNING l.*
), audited AS (
 INSERT INTO audit_log(actor,action,detail) SELECT $3,'ops.lead.convert',jsonb_build_object('id',changed.id,'eventId',changed.event_id)
 FROM changed RETURNING id
) SELECT changed.*, ${rev('changed')} AS revision FROM changed CROSS JOIN audited`;
export const leadDeleteSql=audited(
 `DELETE FROM ops_leads l WHERE l.id=$1 AND ${rev('l')}=$2 AND l.event_id IS NULL RETURNING l.*`,
 '$3','ops.lead.delete',"jsonb_build_object('id',changed.id)");
export const promoInsertSql=audited(
 `INSERT INTO ops_promos(name,promo_type,discount,product_ids,starts_on,ends_on,banner_text,code,max_uses,active)
 VALUES($1,$2,$3,$4::jsonb,$5,$6,$7,$8,$9,$10) RETURNING *`,
 '$11','ops.promo.save',"jsonb_build_object('id',changed.id)");
export const promoUpdateSql=audited(
 `UPDATE ops_promos p SET name=$1,promo_type=$2,discount=$3,product_ids=$4::jsonb,starts_on=$5,ends_on=$6,banner_text=$7,code=$8,max_uses=$9,active=$10
 WHERE p.id=$11 AND ${rev('p')}=$12 RETURNING p.*`,
 '$13','ops.promo.save',"jsonb_build_object('id',changed.id)");
export const promoDeleteSql=audited(
 `DELETE FROM ops_promos p WHERE p.id=$1 AND ${rev('p')}=$2 AND p.uses=0 RETURNING p.*`,
 '$3','ops.promo.delete',"jsonb_build_object('id',changed.id)");
