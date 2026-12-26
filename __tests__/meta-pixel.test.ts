import {afterEach,expect,it,vi} from 'vitest';
import {saveMetaChoice,syncMetaPageView} from '../lib/client/meta-pixel';

afterEach(()=>vi.unstubAllGlobals());

it('loads only after disclosure, sends one PageView per eligible navigation and stops on withdrawal',()=>{
 const origin='https://urbangangtour.co.ke';
 const location=new URL(origin);
 const store=new Map<string,string>([['ugt-consent','yes']]);
 vi.stubGlobal('localStorage',{getItem:(k:string)=>store.get(k),setItem:(k:string,v:string)=>store.set(k,v)});
 const w:{fbq?:{queue:unknown[][];disablePushState?:boolean}}={};
 const scripts:HTMLScriptElement[]=[];
 vi.stubGlobal('window',w);
 vi.stubGlobal('location',location);
 vi.stubGlobal('document',{referrer:'',createElement:()=>({}),head:{appendChild:(s:HTMLScriptElement)=>scripts.push(s)}});
 syncMetaPageView();
 expect(scripts).toHaveLength(0);
 saveMetaChoice(true);
 syncMetaPageView();syncMetaPageView();
 expect(scripts).toHaveLength(1);
 expect(scripts[0].src).toBe('https://connect.facebook.net/en_US/fbevents.js');
 expect(w.fbq?.disablePushState).toBe(true);
 location.href=origin+'/checkout';
 scripts[0].onload?.call(scripts[0],new Event('load'));
 expect(w.fbq?.queue).toEqual([]);
 const visit=(path:string)=>{location.href=origin+path;syncMetaPageView()};
 visit('/about');visit('/about');visit('/events?fbclid=ad');visit('/events');
 for(const path of ['/admin','/pay','/account','/my-tickets','/cart','/book','/orders/track','/news','/gallery','/gallery/school-lari','/experiences/schools','/news?q=private','/shop?token=value'])visit(path);
 saveMetaChoice(false);visit('/shop');
 const calls=w.fbq!.queue;
 expect(calls.filter(a=>a[0]==='init')).toEqual([['init','2460251651384909']]);
 expect(calls.filter(a=>a[0]==='trackSingle')).toEqual(Array(2).fill(['trackSingle','2460251651384909','PageView']));
 expect(calls.at(-1)).toEqual(['consent','revoke']);
});
