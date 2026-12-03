// Release 2.3: FallbackImage must retry the original once when the resized
// copy fails, then give way to the branded fallback. The repo has no DOM test
// environment, so (as in r2-gallery-lightbox.test.ts) React's hooks are
// replaced by a slot store and the component is re-rendered after each error.
import {beforeEach,describe,expect,it,vi} from 'vitest';
import {createElement,type ReactElement} from 'react';

const runtime=vi.hoisted(()=>({slots:[] as unknown[],cursor:0,pending:[] as Array<()=>void>}));

vi.mock('react',async importOriginal=>{
  const actual=await importOriginal<typeof import('react')>();
  const slot=<T,>(init:()=>T):[number,T]=>{
    const index=runtime.cursor++;
    if(!(index in runtime.slots))runtime.slots[index]=init();
    return [index,runtime.slots[index] as T];
  };
  return {
    ...actual,
    useState:(initial:unknown)=>{
      const [index,value]=slot(()=>typeof initial==='function'?(initial as ()=>unknown)():initial);
      return [value,(next:unknown)=>{runtime.slots[index]=typeof next==='function'?(next as (v:unknown)=>unknown)(runtime.slots[index]):next;}];
    },
    useRef:(initial:unknown)=>slot(()=>({current:initial}))[1],
    useEffect:(effect:()=>void,deps?:unknown[])=>{
      const index=runtime.cursor++;
      if(index in runtime.slots&&deps&&deps.length===0)return;
      runtime.slots[index]=true;
      runtime.pending.push(effect);
    },
  };
});

import {FallbackImage} from '@/app/_components/FallbackImage';

type Props=Record<string,unknown>;
const tile=createElement('span',{'data-tile':true},'Urban Gang Tour');
const resized='/cdn-cgi/image/width=480,quality=76,format=auto,fit=scale-down/media/a.jpg';
const original='/media/a.jpg';

function render(props:Parameters<typeof FallbackImage>[0]){
  runtime.cursor=0;
  return FallbackImage(props) as ReactElement<Props>|null;
}
const fail=(node:ReactElement<Props>|null)=>{
  expect(node?.type).toBe('img');
  (node!.props.onError as ()=>void)();
};

beforeEach(()=>{runtime.slots=[];runtime.cursor=0;runtime.pending=[];});

describe('FallbackImage',()=>{
  it('swaps a failed resized image for the original, then the fallback',()=>{
    const props={src:resized,srcSet:resized+' 480w',sizes:'480px',original,fallback:tile,alt:'Poster'};
    let node=render(props);
    expect(node?.type).toBe('img');
    expect(node!.props.src).toBe(resized);
    expect(node!.props.srcSet).toBe(resized+' 480w');
    fail(node);

    node=render(props);
    expect(node?.type).toBe('img');
    expect(node!.props.src).toBe(original);
    // The retry must not keep a srcset that would pick the failed resizer again.
    expect(node!.props.srcSet).toBeUndefined();
    expect(node!.props.alt).toBe('Poster');
    fail(node);

    node=render(props);
    expect(node).toBe(tile);
  });

  it('goes straight to the fallback when the source already is the original',()=>{
    const props={src:original,original,fallback:tile,alt:''};
    fail(render(props));
    expect(render(props)).toBe(tile);
  });

  it('goes straight to the fallback when there is no original to retry',()=>{
    const props={src:resized,fallback:tile,alt:''};
    fail(render(props));
    expect(render(props)).toBe(tile);
  });

  it('disappears rather than leaving a broken box when there is no fallback',()=>{
    const props={src:resized,original,alt:''};
    fail(render(props));
    fail(render(props));
    expect(render(props)).toBeNull();
  });

  it('re-resolves an image that failed before hydration so onError can fire',()=>{
    render({src:resized,original,alt:''});
    const ref=runtime.slots[0] as {current:unknown};
    const img={complete:true,naturalWidth:0,src:'',getAttribute:(name:string)=>name==='src'?resized:null};
    ref.current=img;
    for(const effect of runtime.pending)effect();
    expect(img.src).toBe(resized);

    // A loaded image is left alone.
    runtime.slots=[];runtime.pending=[];
    render({src:resized,original,alt:''});
    const loaded={complete:true,naturalWidth:640,src:'kept',getAttribute:()=>resized};
    (runtime.slots[0] as {current:unknown}).current=loaded;
    for(const effect of runtime.pending)effect();
    expect(loaded.src).toBe('kept');
  });
});
