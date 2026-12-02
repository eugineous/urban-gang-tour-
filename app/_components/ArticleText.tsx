import {Fragment} from 'react';
import {cleanArticleInline,cleanNewsParagraph} from '@/lib/shared/urban-news-editing';
/** Tiny escaped Markdown subset: citations/emphasis, never raw HTML, entities or stray marks. */
export function ArticleInline({text}:{text:string}){
  const parts=cleanNewsParagraph(text).split(/(\[[^\]\n]{1,300}\]\(https:\/\/[^\s)]+\)|\*\*[^*\n]+\*\*|__[^_\n]+__)/g);
  return <>{parts.map((part,index)=>{
    if((part.startsWith('**')&&part.endsWith('**')||part.startsWith('__')&&part.endsWith('__'))&&part.length>4)return <strong key={index}>{cleanArticleInline(part.slice(2,-2))}</strong>;
    const link=/^\[([^\]]+)\]\((https:\/\/[^\s)]+)\)$/.exec(part);
    if(link){const label=cleanArticleInline(link[1]);try{const url=new URL(link[2]);if(!url.username&&!url.password)return <a key={index} href={url.href} rel="noopener noreferrer">{label}</a>}catch{}return <Fragment key={index}>{label}</Fragment>}
    return <Fragment key={index}>{cleanArticleInline(part)}</Fragment>;
  })}</>;
}
export default function ArticleText({paragraph:raw}:{paragraph:string}){
  const paragraph=cleanNewsParagraph(raw);
  if(!paragraph)return null;
  const heading=/^(#{1,6})\s+/.exec(paragraph);
  if(heading)return heading[1].length>=3?<h3 lang="en-KE"><ArticleInline text={paragraph.slice(heading[0].length)}/></h3>:<h2 lang="en-KE"><ArticleInline text={paragraph.slice(heading[0].length)}/></h2>;
  if(/^>\s?/.test(paragraph))return <blockquote lang="en-KE"><ArticleInline text={paragraph.split('\n').map(line=>line.replace(/^>\s?/,'')).join(' ')}/></blockquote>;
  if(paragraph.split('\n').every(line=>/^[-*•] /.test(line)))return <ul lang="en-KE">{paragraph.split('\n').map((line,i)=><li key={i}><ArticleInline text={line.slice(2)}/></li>)}</ul>;
  return <p lang="en-KE"><ArticleInline text={paragraph.replace(/\n/g,' ')}/></p>;
}
