import {campaignsAllowedOn} from '@/lib/marketing-campaigns';
import {hasOptionalReportingConsent} from './consent';

const pixel='2460251651384909';
const choice='ugt-meta-pageviews-v1';
type Pixel=((...args:unknown[])=>void)&{
  queue:unknown[][]; callMethod?:(...args:unknown[])=>void; push:Pixel;
  loaded:boolean; version:string; disablePushState:boolean;
};
type MetaWindow=Window & {fbq?:Pixel;_fbq?:Pixel};
let ready=false, granted=false, initialized=false;
let last:string | null=null;
let sessionChoice=false;

// The old banner did not disclose Meta. Preserve refusals and require a
// choice on the updated banner before sharing any views with Meta.
export function metaAccepted(){
  try{return localStorage.getItem(choice)==='yes'}catch{return sessionChoice}
}
export function saveMetaChoice(accepted:boolean){
  sessionChoice=accepted;
  try{localStorage.setItem(choice,accepted?'yes':'no')}catch{/* Visit only. */}
}

function publicUrl(url:URL){
  if(url.protocol!=='https:'||!['urbangangtour.co.ke','www.urbangangtour.co.ke'].includes(url.hostname))return false;
  if(!campaignsAllowedOn(url.pathname)||!/^\/(?:$|(?:news|events|shop|gallery|about|explore|partnerships|music|media|experiences|author|tour-stops)(?:\/|$))/.test(url.pathname))return false;
  // Meta sees the page URL automatically. Skip search terms, tokens and
  // unknown parameters instead of forwarding them as event data.
  return !url.hash && Array.from(url.searchParams.keys()).every(k=>/^(?:utm_(?:source|medium|campaign|term|content|id)|fbclid|gclid|page|category|period|archive)$/.test(k));
}

export function syncMetaPageView(){
  const w=window as MetaWindow;
  const url=new URL(location.href);
  let allowed=metaAccepted()&&hasOptionalReportingConsent(url.pathname)&&publicUrl(url);
  if(allowed&&document.referrer){
    try{
      const from=new URL(document.referrer);
      if(from.origin===url.origin&&!publicUrl(from))allowed=false;
    }catch{allowed=false}
  }
  if(!allowed){
    if(granted)w.fbq?.('consent','revoke');
    granted=false;last=null;
    return;
  }
  if(!w.fbq){
    const q=((...args:unknown[])=>{
      if(q.callMethod)q.callMethod(...args);
      else q.queue.push(args);
    }) as Pixel;
    q.queue=[];q.loaded=true;q.version='2.0';q.push=q;
    // The app handles navigation. Never let the SDK track private routes.
    q.disablePushState=true;
    w.fbq=q;w._fbq??=q;
    const script=document.createElement('script');
    script.id='ugt-meta-pixel';
    script.async=true;
    script.referrerPolicy='no-referrer';
    script.src='https://connect.facebook.net/en_US/fbevents.js';
    script.onload=()=>{ready=true;syncMetaPageView()};
    script.onerror=()=>{
      script.remove();
      if(w.fbq===q)delete w.fbq;
      if(w._fbq===q)delete w._fbq;
    };
    document.head.appendChild(script);
    return;
  }
  // Do not queue an event that could run after withdrawal or navigation.
  if(!ready)return;
  const fbq=w.fbq;
  if(!granted){fbq('consent','grant');granted=true}
  if(!initialized){
    fbq('set','autoConfig',false,pixel);
    fbq('init',pixel);
    initialized=true;
  }
  if(last===url.pathname)return;
  fbq('trackSingle',pixel,'PageView');
  last=url.pathname;
}
