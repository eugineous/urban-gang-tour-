import type {NewsStoryContext,PublicNewsSource} from '@/lib/shared/urban-news';
import {newsMarketName} from '@/lib/shared/news-preferences';
import styles from './StoryContext.module.css';

const plural=(count:number,word:string)=>`${count} ${word}${count===1?'':'s'}`;

/** Where a quick fact comes from: one of the story's own sources, or our own earlier story. Never an unlisted page. */
function factSource(sourceId:string,sources:readonly PublicNewsSource[]|undefined){
  const archive=/^archive:([a-z0-9][a-z0-9-]{0,180})$/.exec(sourceId);
  if(archive)return {href:'/news/'+archive[1],label:'Urban News',external:false};
  const source=sources?.find(item=>item.id===sourceId);
  return source&&/^https:\/\//.test(source.url)?{href:source.url,label:source.publisher||source.title,external:true}:null;
}

/** "Why it matters", the chart box and quick facts: shown above the story text when the snapshot carries them (C3). */
export function StoryContextLead({context,sources}:{context?:NewsStoryContext;sources?:readonly PublicNewsSource[]}){
  if(!context)return null;
  const {whyItMatters,kenyaAngle,chart,quickFacts}=context;
  const facts=(quickFacts??[]).flatMap(fact=>{const source=factSource(fact.sourceId,sources);return source?[{...fact,source}]:[]});
  if(!whyItMatters&&!kenyaAngle&&!chart&&!facts.length)return null;
  return <div className={styles.lead} lang="en-KE">
    {(whyItMatters||kenyaAngle)&&<section className={styles.box} aria-labelledby="why-it-matters">
      <h2 id="why-it-matters">Why it matters</h2>
      {whyItMatters&&<p>{whyItMatters}</p>}
      {kenyaAngle&&<p><strong>For Kenya: </strong>{kenyaAngle}</p>}
    </section>}
    {chart&&<section className={styles.box} aria-labelledby="chart-box" data-chart-box>
      <h2 id="chart-box">On the chart</h2>
      <dl className={styles.facts}>
        <div><dt>{newsMarketName(chart.market)}</dt><dd>No. {chart.position}{chart.previous?` (was No. ${chart.previous})`:' (new entry)'}</dd></div>
        <div><dt>Peak</dt><dd>No. {chart.peak}</dd></div>
        {chart.daysOn>0&&<div><dt>On the chart</dt><dd>{plural(chart.daysOn,'day')}</dd></div>}
        {chart.otherMarkets.map(row=><div key={row.market}><dt>{newsMarketName(row.market)}</dt><dd>No. {row.position}</dd></div>)}
      </dl>
      <p className={styles.note}>Source: Apple Music’s public chart data.</p>
    </section>}
    {facts.length>0&&<section className={styles.box} aria-labelledby="quick-facts">
      <h2 id="quick-facts">Quick facts</h2>
      <dl className={styles.facts}>
        {facts.map(fact=><div key={fact.label+fact.value}><dt>{fact.label}</dt><dd>{fact.value} <a href={fact.source.href} {...(fact.source.external?{rel:'noopener noreferrer',target:'_blank'}:{})} className={styles.source}>{fact.source.label}{fact.source.external&&<span className="sr-only"> (opens in a new tab)</span>}</a></dd></div>)}
      </dl>
    </section>}
  </div>;
}

/** "What we know / What we don’t know yet", built from the story's own claims (C3). */
export function StoryContextKnown({context}:{context?:NewsStoryContext}){
  const known=context?.whatWeKnow??[],open=context?.whatWeDontKnow??[];
  if(!known.length&&!open.length)return null;
  return <div className={styles.known} lang="en-KE">
    {known.length>0&&<section aria-labelledby="what-we-know"><h2 id="what-we-know">What we know</h2><ul>{known.map(item=><li key={item}>{item}</li>)}</ul></section>}
    {open.length>0&&<section aria-labelledby="what-we-dont-know"><h2 id="what-we-dont-know">What we don’t know yet</h2><ul>{open.map(item=><li key={item}>{item}</li>)}</ul></section>}
  </div>;
}
