// Public projection boundary. Only fixed, credential-free GETs reach the main service.
const limit=2*1024*1024;
const text=s=>typeof s==='string'&&s.trim().length>0;
const amount=v=>Number.isSafeInteger(v)&&v>=0;
const stock=v=>v===null||amount(v);
const image=s=>typeof s==='string'&&(!s||/^\/(?!\/)[^\\\s]*$/.test(s)||/^https:\/\//.test(s));
const states=new Set(['announced','published','ongoing','sales_paused','sold_out','postponed','rescheduled','completed']);
function valid(row,kind){
 if(!row||!text(row.id)||!text(row.name)||!image(row.image))return false;
 if(kind==='events')return text(row.slug)&&states.has(row.status)&&text(row.kind)&&
  (row.eventDate===null||(/^\d{4}-\d\d-\d\d$/.test(row.eventDate)&&new Date(row.eventDate).toISOString().slice(0,10)===row.eventDate))&&
  ['eventTime','venue','city','dateLabel'].every(k=>typeof row[k]==='string')&&
  typeof row.sellable==='boolean'&&typeof row.onlineCheckoutAvailable==='boolean'&&
  Array.isArray(row.tiers)&&row.tiers.every(t=>text(t?.name)&&amount(t.price))&&
  (!row.sellable||row.tiers.some(t=>t.sellable===true));
 return amount(row.price)&&stock(row.stock)&&typeof row.made_to_order==='boolean'&&
  Array.isArray(row.variants)&&row.variants.every(v=>text(v?.label)&&text(v.sku)&&stock(v.stock)&&Number.isSafeInteger(v.priceAdjustment));
}
export async function boundedText(response){
 const length=response.headers.get('content-length');
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>limit)){
  response.body?.cancel().catch(()=>{});
  throw Error('size');
 }
 const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
 let size=0,result='';
 try{
  for(;;){
   const {value,done}=await reader.read();
   if(done)return result+decoder.decode();
   size+=value.byteLength;
   if(size>limit)throw Error('size');
   result+=decoder.decode(value,{stream:true});
  }
 }finally{reader.cancel().catch(()=>{})}
}
async function read(service,kind,timeout){
 const url='https://urbangangtour.co.ke/api/site-data/'+kind;
 const controller=new AbortController();
 let timer;
 async function load(){
  const r=await service.fetch(new Request(url,{headers:{Accept:'application/json'},redirect:'manual',credentials:'omit',signal:controller.signal}));
  if(r.status!==200||r.redirected||(r.url&&r.url!==url)||!/^application\/json(?:;|$)/i.test(r.headers.get('content-type')||'')||
    ['location','set-cookie','content-range'].some(k=>r.headers.has(k))){
   r.body?.cancel().catch(()=>{});throw Error('unavailable');
  }
  const body=JSON.parse(await boundedText(r)),rows=body?.[kind];
  if(body?.ok!==true||Object.keys(body).some(k=>k!=='ok'&&k!==kind)||
     !Array.isArray(rows)||!rows.every(r=>valid(r,kind))||new Set(rows.map(r=>r.id)).size!==rows.length)throw Error('incomplete');
  return rows;
 }
 try{
  return await Promise.race([load(),new Promise((_,reject)=>{
   timer=setTimeout(()=>{controller.abort();reject(Error('timeout'))},timeout);
  })]);
 }finally{clearTimeout(timer)}
}
export async function homeProjection(service,timeout=6000){
 const [events,products]=await Promise.all(['events','products'].map(kind=>read(service,kind,timeout)));
 return {events,products};
}
