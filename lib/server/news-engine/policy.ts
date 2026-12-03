import {blockedNewsMaterial} from '@/lib/shared/urban-news-editing';
import type {UrbanNewsDraft} from '@/lib/shared/urban-news';
import {ENGINE_BLOCKED,ENGINE_SENSITIVE} from '@/lib/server/urban-news-market-sources';
import type {NewsCluster} from './cluster';
import {isHostByline} from './editions';
import {analyseEvent,corroboratingReports,highSignalEvent} from './facts';
import {hasFormattingResidue} from './text';

export const BREAKING_TTL_MS=4*3600_000;
const MINUTE=60_000;

export type PublishDecision={publish:true}|{publish:false;reason:string};

/**
 * Automatic publication policy (owner decision, Release 2):
 * corroborated by >= 2 independent newsrooms (3 for deaths), clear of the
 * editorial exclusions, the gambling/adult filter and the sensitive-topic filter,
 * a host byline, reader-clean text, and either a library image or the placeholder.
 * Corroboration counts only outlets whose own headline states the agreed event,
 * and bereavement coverage that is not a confirmed death of the subject
 * (mourning, a relative's funeral, a hoax) always goes to the desk.
 */
export function autoPublishDecision(cluster:NewsCluster,draft:UrbanNewsDraft):PublishDecision{
 const {kind,reports}=analyseEvent(cluster);
 if(reports.length<2)return {publish:false,reason:'needs_corroboration'};
 if(kind==='loss')return {publish:false,reason:'death_unconfirmed'};
 if(kind==='death'&&reports.length<3)return {publish:false,reason:'death_needs_three_outlets'};
 // A false death notice is the worst error an automated desk can make: deaths always wait for a host.
 if(kind==='death')return {publish:false,reason:'death_needs_review'};
 const titles=cluster.items.map(item=>item.title);
 const text=[draft.headline,draft.dek,...draft.body];
 if(blockedNewsMaterial(...text,...titles,...draft.evidence.map(item=>item.url)))return {publish:false,reason:'editorial_exclusion'};
 if([...text,...titles].some(value=>ENGINE_BLOCKED.test(value)))return {publish:false,reason:'gambling_or_adult'};
 if([...text,...titles].some(value=>ENGINE_SENSITIVE.test(value)))return {publish:false,reason:'sensitive_topic'};
 if(!isHostByline(draft.author))return {publish:false,reason:'byline_required'};
 if(!draft.headline.trim()||!draft.body.length||draft.body.length<3||text.some(value=>hasFormattingResidue(value)))return {publish:false,reason:'incomplete_or_unclean'};
 if(draft.verification==='developing'||draft.subjectKind==='unknown'||draft.risk==='unknown')return {publish:false,reason:'needs_review'};
 if(draft.risk==='sensitive')return {publish:false,reason:'needs_review'};
 if(!draft.claims.length||draft.claims.some(claim=>!claim.evidenceIds.length))return {publish:false,reason:'claims_need_evidence'};
 if(draft.image&&!draft.image.startsWith('/news/photos/')&&!draft.image.startsWith('/media/admin-stories/'))return {publish:false,reason:'image_rights'};
 return {publish:true};
}

export type BreakingDecision={breaking:boolean;reason:'velocity'|'high_signal'|null;expiresAt:string|null};

/** Breaking when >= 3 agreeing independent outlets report within 60 minutes, or they agree on a high-signal event (win, release, cancellation, announcement, or a death confirmed by three). */
export function breakingDecision(cluster:NewsCluster,now=Date.now()):BreakingDecision{
 const reports=corroboratingReports(cluster);
 const times=reports.map(item=>Date.parse(item.publishedAt)).filter(Number.isFinite).sort((a,b)=>a-b);
 let velocity=false;
 for(let i=0;i+2<times.length;i++)if(times[i+2]-times[i]<=60*MINUTE){velocity=true;break}
 const recent=times.length>0&&now-times[times.length-1]<=BREAKING_TTL_MS;
 const signal=highSignalEvent(cluster);
 const reason=velocity?'velocity':signal?'high_signal':null;
 return reason&&recent?{breaking:true,reason,expiresAt:new Date(now+BREAKING_TTL_MS).toISOString()}:{breaking:false,reason:null,expiresAt:null};
}
