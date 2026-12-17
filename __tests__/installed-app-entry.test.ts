import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {expect,it,vi} from 'vitest';

const source=readFileSync('public/installed-app-entry.js','utf8');

function resume({path='/',standalone=true,width=390,release='next',hidden=false,launchError=false}={}) {
  class Editable {
    closest(){return this;}
  }
  const events=new Map<string,(event?:{target:Editable})=>unknown>();
  const values=new Map<string,string>();
  const root={dataset:{},style:{setProperty:vi.fn(),zoom:''}};
  const document={
    documentElement:root,activeElement:null,hidden,
    querySelector:(selector:string)=>selector.startsWith('meta')?{content:'old'}:
      launchError && selector.startsWith('section.current-state')?{}:null,
    addEventListener:(name:string,fn:()=>unknown)=>events.set(name,fn),
  };
  const reload=vi.fn();
  const fetch=vi.fn(async()=>({ok:true,json:async()=>({release})}));
  let clock=Date.now();
  vm.runInNewContext(source,{
    window:{orientation:0,visualViewport:{scale:1}},
    document,navigator:{standalone,maxTouchPoints:5,onLine:true},
    location:{pathname:path,reload},innerWidth:width,screen:{width:390,height:844},matchMedia:()=>({matches:false}),
    Date:{now:()=>clock},Element:Editable,sessionStorage:{getItem:values.get.bind(values),setItem:values.set.bind(values)},
    addEventListener:(name:string,fn:()=>unknown)=>events.set(name,fn),fetch,
  });
  const settled=()=>new Promise<void>(resolve=>setImmediate(resolve));
  return {root,fetch,reload,document,settled,async focus(){clock+=2100;await events.get('focus')?.();},
    dirty(){events.get('input')?.({target:new Editable()});}};
}

it('revalidates a restored standalone document once per release and corrects a wide phone viewport',async()=>{
  const app=resume({width:980});
  await app.settled();
  expect(app.root.dataset).toMatchObject({ugtStandalonePhone:'true',phoneViewport:'wide'});
  expect(Number(app.root.style.zoom)).toBeCloseTo(980/390);
  expect(app.reload).toHaveBeenCalledTimes(1);
  await app.focus();
  expect(app.reload).toHaveBeenCalledTimes(1);
  expect(app.fetch).toHaveBeenCalledWith('/_ugt/app-release',{cache:'no-store',credentials:'same-origin'});
});

it.each(['/cart','/checkout','/pay/success','/account','/admin','/apply','/membership','/membership/success'])('does not refresh protected app route %s',async path=>{
  const app=resume({path});
  await app.focus();
  expect(app.fetch).not.toHaveBeenCalled();
  expect(app.reload).not.toHaveBeenCalled();
});

it('protects an unsaved form when the app returns to the foreground',async()=>{
  const app=resume({hidden:true});
  app.dirty();
  app.document.hidden=false;
  await app.focus();
  expect(app.reload).not.toHaveBeenCalled();
});

it('leaves ordinary browser tabs alone',async()=>{
  const app=resume({standalone:false});
  await app.focus();
  expect(app.fetch).not.toHaveBeenCalled();
  expect(app.root.dataset).toEqual({});
});


it('reloads a visible app launch error once and leaves a repeated error available for manual recovery',async()=>{
  const app=resume({release:'old',launchError:true});
  await app.settled();
  expect(app.reload).toHaveBeenCalledTimes(1);
  await app.focus();
  expect(app.reload).toHaveBeenCalledTimes(1);
});

it('does not automatically restart a membership payment when its status page fails',async()=>{
  const app=resume({path:'/membership/success',launchError:true});
  await app.settled();
  await app.focus();
  expect(app.reload).not.toHaveBeenCalled();
});

it('parses the complete installed stylesheet with membership and navigation rules at the top level',async()=>{
  const {parse}=await import('postcss');
  const sheet=parse(readFileSync('public/installed-app.css','utf8'));
  const selectors=sheet.nodes.flatMap(node=>node.type==='rule'?[node.selector]:[]);
  expect(selectors.some(selector=>selector.includes('membership_tier__'))).toBe(true);
  expect(selectors).toContain('#ugt-phone-navigation .ugt-stage-tickets');
});
