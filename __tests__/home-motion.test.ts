import {afterEach,expect,it,vi} from 'vitest';
import {enhanceHomeMotion,enhanceReveal} from '@/ui/lib/home-motion';
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers()});

type FakeElement={dataset:Record<string,string>;style:Record<string,string>&{removeProperty:(name:string)=>void};getBoundingClientRect:()=>{top:number};contains:(node:unknown)=>boolean};
function element(top:number):FakeElement{
 const style={removeProperty(name:string){delete (style as Record<string,unknown>)[name]}} as FakeElement['style'];
 const el:FakeElement={dataset:{},style,getBoundingClientRect:()=>({top}),contains:node=>node===el};
 return el;
}
function fixture(tops=[200,1600]){
 let callback:IntersectionObserverCallback=()=>{};
 const observe=vi.fn(),unobserve=vi.fn(),disconnect=vi.fn();
 const elements=tops.map(element);
 const query=Object.assign(new EventTarget(),{matches:false});
 const document=Object.assign(new EventTarget(),{hidden:false,documentElement:{dataset:{focusView:'false'},clientHeight:800}});
 const window=Object.assign(new EventTarget(),{innerHeight:800}),navigator={connection:{saveData:false}};
 const root=Object.assign(new EventTarget(),{querySelectorAll:vi.fn(()=>elements)});
 vi.stubGlobal('IntersectionObserver',class{constructor(cb:IntersectionObserverCallback){callback=cb}observe=observe;unobserve=unobserve;disconnect=disconnect;});
 vi.stubGlobal('matchMedia',()=>query);vi.stubGlobal('document',document);vi.stubGlobal('window',window);vi.stubGlobal('navigator',navigator);
 return {root,elements,query,document,window,navigator,observe,unobserve,disconnect,
  show:(target:FakeElement)=>callback([{isIntersecting:true,target} as unknown as IntersectionObserverEntry],{} as IntersectionObserver)};
}
const run=(f:ReturnType<typeof fixture>)=>enhanceReveal(f.root as unknown as ParentNode,'[data-reveal]');

it('hides only below-the-fold elements, set inline by script (never by CSS), and reveals each once',()=>{
 vi.useFakeTimers();
 const f=fixture(),[onScreen,below]=f.elements,dispose=run(f);
 expect(onScreen.style.opacity).toBeUndefined();expect(onScreen.dataset.reveal).toBeUndefined();
 expect(below.style).toMatchObject({opacity:'0',transform:'translateY(16px)'});
 expect(f.observe).toHaveBeenCalledTimes(1);
 f.show(below);
 expect(below.style.opacity).toBeUndefined();expect(below.style.transform).toBeUndefined();
 expect(below.style.transition).toContain('opacity 600ms');
 expect(below.dataset.reveal).toBe('shown');expect(f.unobserve).toHaveBeenCalledWith(below);
 vi.advanceTimersByTime(700);expect(below.style.transition).toBeUndefined();
 below.style.opacity='0.5';f.show(below);expect(below.style.opacity).toBe('0.5');
 dispose();expect(f.disconnect).toHaveBeenCalled();
});
it.each(['reduced','focus','saveData','hidden'])('never hides anything when %s is enabled',preference=>{
 const f=fixture();
 if(preference==='reduced')f.query.matches=true;
 if(preference==='focus')f.document.documentElement.dataset.focusView='true';
 if(preference==='saveData')f.navigator.connection.saveData=true;
 if(preference==='hidden')f.document.hidden=true;
 run(f)();
 for(const el of f.elements)expect(el.style.opacity).toBeUndefined();
 expect(f.observe).not.toHaveBeenCalled();
});
it('reveals everything at once, without a transition, on reduced motion, print, focus or dispose',()=>{
 for(const trigger of ['reduced','print','focus','dispose']){
  const f=fixture([1200,1600]),dispose=run(f);
  if(trigger==='reduced'){f.query.matches=true;f.query.dispatchEvent(new Event('change'))}
  if(trigger==='print')f.window.dispatchEvent(new Event('beforeprint'));
  if(trigger==='focus'){const event=new Event('focusin');Object.defineProperty(event,'target',{value:f.elements[0]});f.root.dispatchEvent(event)}
  if(trigger==='dispose')dispose();
  const revealed=trigger==='focus'?[f.elements[0]]:f.elements;
  for(const el of revealed){expect(el.style.opacity).toBeUndefined();expect(el.style.transition).toBeUndefined()}
  if(trigger==='focus')expect(f.elements[1].style.opacity).toBe('0');
  dispose();
 }
});
it('treats a bare data-reveal marker ("true") as not yet handled, but skips its own states',()=>{
 const f=fixture([1600,1700,1800]);
 f.elements[0].dataset.reveal='true';f.elements[1].dataset.reveal='shown';f.elements[2].dataset.reveal='pending';
 const dispose=run(f);
 expect(f.elements[0].style.opacity).toBe('0');expect(f.elements[0].dataset.reveal).toBe('pending');
 expect(f.elements[1].style.opacity).toBeUndefined();expect(f.elements[2].style.opacity).toBeUndefined();
 dispose();
});
it('keeps the page static and usable when IntersectionObserver is unavailable',()=>{
 vi.stubGlobal('IntersectionObserver',undefined);
 expect(enhanceHomeMotion({} as HTMLElement)).toEqual(expect.any(Function));
});
it('home motion uses the same reveal on the home selectors',()=>{
 const f=fixture();enhanceHomeMotion(f.root as unknown as HTMLElement)();
 expect(f.root.querySelectorAll).toHaveBeenCalledWith(expect.stringContaining('[data-home-reveal]'));
});
