import reading from '@/app/_components/StoryReading.module.css';
import {JsonLd} from '@/app/_components/JsonLd';
import {readAuthorStories} from '@/app/_lib/news-desk';
import {urbanNewsEnabled} from '@/lib/server/urban-news-mode';
import {NEWS_AUTHORS,cleanNewsText,type NewsAuthorSlug} from '@/lib/shared/urban-news-editing';
import {SITE} from '@/lib/site';

const day=new Intl.DateTimeFormat('en-KE',{dateStyle:'medium',timeZone:'Africa/Nairobi'});
function dateLabel(value:unknown){
  const time=Date.parse(String(value??''));
  return Number.isFinite(time)?{iso:new Date(time).toISOString(),text:day.format(new Date(time))}:null;
}

/** "Stories by <host>": every public Urban News story carrying this host's byline, newest first, as real links. */
export default async function AuthorStories({author}:{author:NewsAuthorSlug}){
  if(!urbanNewsEnabled())return null;
  const {name}=NEWS_AUTHORS[author];
  const {stories,current}=await readAuthorStories(author);
  const url=SITE.domain+NEWS_AUTHORS[author].href;
  return <section className={reading.authorStories} aria-labelledby="author-stories-heading" data-author-stories={author}>
    {stories.length>0&&<JsonLd data={{'@context':'https://schema.org','@type':'ItemList','@id':url+'#stories',name:'Stories by '+name,
      itemListElement:stories.map((story,index)=>({'@type':'ListItem',position:index+1,url:SITE.domain+story.href,name:cleanNewsText(story.headline)}))}}/>}
    <div className={reading.heading}><h2 id="author-stories-heading">Stories by {name}</h2><a href="/news">Urban News →</a></div>
    {stories.length?<ul className={reading.authorList}>{stories.map(story=>{
      const date=dateLabel(story.datePublished);
      return <li key={story.href}>
        <a href={story.href} lang="en-KE">{cleanNewsText(story.headline)}</a>
        <small>{cleanNewsText(story.section)}{date&&<> · <time dateTime={date.iso}>{date.text}</time></>}</small>
      </li>;
    })}</ul>:<p role="status">{current?`No stories by ${name} have been published yet.`:'Stories are temporarily unavailable.'}</p>}
  </section>;
}
