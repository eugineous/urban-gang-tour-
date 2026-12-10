const sdkUrl = 'https://js.paystack.co/v2/inline.js';

type Callbacks = {onSuccess:()=>void;onCancel:()=>void;onError:()=>void};
type Paystack = new () => {resumeTransaction:(code:string,callbacks:Callbacks)=>unknown};
type PaystackWindow = Window & {PaystackPop?:Paystack};

let loading:Promise<Paystack|null>|undefined;
function loadProvider():Promise<Paystack|null> {
  const win=window as PaystackWindow;
  if (typeof win.PaystackPop==='function') return Promise.resolve(win.PaystackPop);
  if (loading) return loading;
  loading=new Promise<Paystack|null>(resolve=>{
    const script=document.createElement('script');
    script.src=sdkUrl;
    script.async=true;
    const finish=(provider:Paystack|null)=>{
      clearTimeout(timer);
      script.onload=null;
      script.onerror=null;
      if (!provider)script.remove();
      resolve(provider);
    };
    const timer=window.setTimeout(()=>finish(null),4000);
    script.onload=()=>finish(typeof win.PaystackPop==='function'?win.PaystackPop:null);
    script.onerror=()=>finish(null);
    document.head.append(script);
  }).finally(()=>{loading=undefined;});
  return loading;
}

export async function resumeInlinePaystack(code:unknown,verifyOrder:()=>void,load=loadProvider):Promise<boolean> {
  if (typeof code!=='string'||!/^[-\w]{8,100}$/.test(code))return false;
  try {
    const Provider=await load();
    if (!Provider)return false;
    let finished=false;
    // A browser callback only requests status for the order we already created.
    const verify=()=>{if(!finished){finished=true;verifyOrder();}};
    new Provider().resumeTransaction(code,{onSuccess:verify,onCancel:verify,onError:verify});
    return true;
  } catch {return false;}
}
