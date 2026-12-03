import {blockedNewsMaterial} from '@/lib/shared/urban-news-editing';
import type {UrbanNewsDraft} from '@/lib/shared/urban-news';
import {ENGINE_BLOCKED,ENGINE_SENSITIVE} from '@/lib/server/urban-news-market-sources';
import type {PublishDecision} from './policy';
import {cleanReaderText,hasFormattingResidue} from './text';

/**
 * C3 context guard. Runs BEFORE autoPublishDecision (policy.ts is unchanged and
 * never sees these fields), so new fields can only make publication stricter:
 *  - a quick fact must cite an evidence id of this draft or `archive:<slug>` of
 *    one of our own related stories; anything else is dropped (models invent facts);
 *  - related slugs must come from our own archive list;
 *  - every reader-visible context line passes the same exclusions as the body
 *    (editorial exclusions, gambling/adult, sensitive topics, formatting residue);
 *    a failing line holds the story for the desk.
 */
export function sanitizeContext(draft:UrbanNewsDraft,archive:readonly string[]=[]):UrbanNewsDraft{
 const evidence=new Set(draft.evidence.map(item=>item.id));
 const ours=new Set(archive);
 const related=(draft.relatedSlugs??[]).filter(slug=>ours.has(slug)).slice(0,6);
 const allowed=(id:string)=>evidence.has(id)||id.startsWith('archive:')&&related.includes(id.slice(8));
 const facts=(draft.quickFacts??[]).filter(fact=>!!fact&&typeof fact.sourceId==='string'&&allowed(fact.sourceId)).slice(0,6);
 const out:UrbanNewsDraft={...draft};
 if(draft.relatedSlugs!==undefined||related.length){if(related.length)out.relatedSlugs=related;else delete out.relatedSlugs}
 if(draft.quickFacts!==undefined){if(facts.length)out.quickFacts=facts;else delete out.quickFacts}
 for(const key of ['whyItMatters','kenyaAngle'] as const){const value=draft[key];if(value!==undefined){const clean=cleanReaderText(value).slice(0,600);if(clean)out[key]=clean;else delete out[key]}}
 return out;
}

/** Reader-visible C3 text of a draft. */
export function contextText(draft:UrbanNewsDraft):string[]{
 return [draft.whyItMatters,draft.kenyaAngle,...(draft.quickFacts??[]).flatMap(fact=>[fact.label,fact.value]),...(draft.whatWeKnow??[]),...(draft.whatWeDontKnow??[])].filter((value):value is string=>typeof value==='string'&&!!value);
}

/** Stricter-only gate for the C3 fields (see sanitizeContext). */
export function contextDecision(draft:UrbanNewsDraft):PublishDecision{
 const text=contextText(draft);
 if(!text.length)return {publish:true};
 if(blockedNewsMaterial(...text))return {publish:false,reason:'editorial_exclusion'};
 if(text.some(value=>ENGINE_BLOCKED.test(value)))return {publish:false,reason:'gambling_or_adult'};
 if(text.some(value=>ENGINE_SENSITIVE.test(value)))return {publish:false,reason:'sensitive_topic'};
 if(text.some(value=>hasFormattingResidue(value)))return {publish:false,reason:'incomplete_or_unclean'};
 const evidence=new Set(draft.evidence.map(item=>item.id)),related=new Set(draft.relatedSlugs??[]);
 if((draft.quickFacts??[]).some(fact=>!evidence.has(fact.sourceId)&&!(fact.sourceId.startsWith('archive:')&&related.has(fact.sourceId.slice(8)))))return {publish:false,reason:'claims_need_evidence'};
 return {publish:true};
}
