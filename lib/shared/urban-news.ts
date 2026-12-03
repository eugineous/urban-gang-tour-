export const NEWS_CATEGORIES=['celebrity','music','screen','style','creators','sport','culture'] as const;
export type NewsCategory=typeof NEWS_CATEGORIES[number];
export type NewsProvider='gemini'|'openai'|'qwen'|'nvidia';
export const NEWS_DRAFT_MODELS:Record<NewsProvider,readonly string[]>={nvidia:['nvidia/nemotron-3.5-lightning-30b-a3b'],gemini:['gemini-3.5-flash-lite','gemini-3.8-flash'],openai:['gpt-4.1-mini','gpt-4.1','gpt-5-mini'],qwen:['qwen-flash','qwen3.5-flash','qwen3.8-flash']};
export type NewsStage='discovered'|'draft'|'review'|'approved'|'live'|'held'|'retracted'|'archived';
export type NewsVerification='confirmed'|'attributed'|'developing';
export type NewsEvidence={id:string;url:string;publisher:string;title:string;observedAt:string;publishedAt:string|null;excerpt:string;rights:'unknown'|'link_only'|'public_facts'|'owned'|'licensed';role:'primary'|'report';independenceKey:string;checked:boolean};
/** Story types the read side can template (C3). */
export const NEWS_STORY_TYPES=['news','breaking','celebrity','release','chart','event','sport','explainer'] as const;
export type NewsStoryType=typeof NEWS_STORY_TYPES[number];
/** One quick fact. `sourceId` is an evidence id of the same draft, or `archive:<our slug>` (never a third-party page). */
export type NewsQuickFact={label:string;value:string;sourceId:string};
/** First-party chart context (Apple Music public chart data only). */
export type NewsChartContext={market:string;position:number;previous?:number;peak:number;daysOn:number;otherMarkets:{market:string;position:number}[]};
/**
 * C3 story context: optional, first-party fields carried on the draft and copied
 * into `urban_news_public`. Every field is optional so older drafts and public
 * snapshots stay valid. None of them can loosen publication policy: the engine
 * screens them with the same exclusions as the body before publishing.
 */
export type NewsStoryContext={
 /** Cross-lane event identity (C1 key, e.g. `chart|<trackId>` or `ent|<entity>|<kind>|<bucket>`). */
 eventKey?:string;
 whyItMatters?:string;
 quickFacts?:NewsQuickFact[];
 /** Our own earlier stories (post slugs), chosen from our archive. */
 relatedSlugs?:string[];
 kenyaAngle?:string;
 storyType?:NewsStoryType;
 chart?:NewsChartContext;
 /** What the cited reports agree on, and what they leave open (built from claims, never invented). */
 whatWeKnow?:string[];
 whatWeDontKnow?:string[];
 /** Slug of the story that replaced this one; the story page answers 301 to it. */
 supersededBy?:string;
 /** A cited report's own share photo, shown unaltered with a visible credit linking to that report (owner decision, 3 Dec 2026). */
 sourceImage?:NewsSourceImage;
};
export type NewsSourceImage={url:string;credit:string;sourceUrl:string};
const httpsUrl=(value:unknown,max:number)=>{if(typeof value!=='string'||value.length>max)return false;try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password}catch{return false}};
/** https image and report URLs, and a short plain credit. */
export function validSourceImage(value:unknown):value is NewsSourceImage{
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 const v=value as Record<string,unknown>;
 return Object.keys(v).every(key=>['url','credit','sourceUrl'].includes(key))&&httpsUrl(v.url,1000)&&httpsUrl(v.sourceUrl,1000)
  &&typeof v.credit==='string'&&v.credit.trim().length>0&&v.credit.length<=80&&!/[<>\u0000-\u001f]/.test(v.credit);
}
export type UrbanNewsDraft={headline:string;dek:string;body:string[];category:NewsCategory;country:string;verification:NewsVerification;subjectKind:'public_figure'|'organization'|'unknown';risk:'routine'|'sensitive'|'unknown';evidence:NewsEvidence[];claims:{text:string;evidenceIds:string[]}[];image:string;imageAlt:string;imageRights:'none'|'owned'|'licensed';author:string;disclosure:string}&NewsStoryContext;
/** The C3 keys, in one place for validators and public snapshots. */
export const NEWS_STORY_CONTEXT_KEYS=['eventKey','whyItMatters','quickFacts','relatedSlugs','kenyaAngle','storyType','chart','whatWeKnow','whatWeDontKnow','supersededBy','sourceImage'] as const satisfies readonly (keyof NewsStoryContext)[];
/** Copy only the C3 fields that are present (for `urban_news_public`). */
export function storyContextOf(draft:NewsStoryContext):NewsStoryContext{
 const out:Record<string,unknown>={};
 for(const key of NEWS_STORY_CONTEXT_KEYS)if(draft[key]!==undefined)out[key]=draft[key];
 return out as NewsStoryContext;
}
export type DiscoveredNews={url:string;title:string;publisher:string;country:string;language:string;observedAt:string;publishedAt?:string;provider:'gdelt'|'manual'|'apple_chart'|'publisher_feed'|'market_chart'};
export type UrbanNewsItem={id:string;revision:number;draftHash:string;liveRevision:number|null;stage:NewsStage;draft:UrbanNewsDraft;createdAt:string;updatedAt:string;slug:string|null;publishedAt:string|null;correctionNote:string|null};
export type NewsPublication={id:string;expectedRevision:number;expectedLiveRevision:number|null;approvedHash:string;scheduledAt?:string;correctionNote?:string;checks:{facts:boolean;rights:boolean;attribution:boolean;sensitiveNotes?:string}};
export type UrbanNewsOverview={items:UrbanNewsItem[];nextCursor:string|null;counts:Record<NewsStage,number>};
export type UrbanNewsConfig={discoveryEnabled:boolean;draftingEnabled:boolean;provider:NewsProvider;model:string;dailyDraftLimit:number;dailyDiscoveryLimit:number;termsConfirmed:boolean;parallelProviders?:NewsProvider[];voice?:string;dailyMarketTarget?:number;automaticChartBriefs?:boolean;dailyPublicationLimit?:number};
export type NewsConfigState={config:UrbanNewsConfig;revision:number};
export type NewsDraftAuthorization={configRevision:number;provider:NewsProvider;model:string;mode:'manual'|'scheduled'};
/** One provider try inside a Release 5 provider chain (audit only; never carries a key). */
export type NewsProviderAttempt={provider:string;model:string;outcome:'succeeded'|'failed'|'skipped';code:string|null};
export type NewsJobResult={ok:boolean;state:'complete'|'prepared'|'processing'|'unknown'|'blocked'|'failed'|'needs_human';code?:string;added?:number;duplicates?:number;limited?:boolean;drafted?:number;released?:number;automaticPublished?:number;id?:string;provider?:string;model?:string;attempts?:NewsProviderAttempt[]};
export type NewsProviderReadiness={storageAvailable:boolean;providers:Record<NewsProvider,{configured:boolean;keySource:'managed'|'environment'|'none'}>;discoveryAvailable:boolean;draftsUsedToday:number;discoveriesUsedToday:number;lastRun:{at:string;state:string;code:string|null}|null;budget?:UrbanNewsBudget};
export type PublicNewsSource={id:string;url:string;title:string;publisher:string;publishedAt:string|null};

/** Reserved USD cents are conservative planning allowances, NOT provider invoices. */
export type UrbanNewsBudget={monthlyLimitCents:number;reservedCents:number;revision:number;enabledProviders:Record<NewsProvider,boolean>;/** Release 5: per-provider network attempts per UTC day; missing = default cap. */dailyCaps?:Partial<Record<string,number>>};
