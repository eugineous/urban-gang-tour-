// Main-only fixed, read-only CMS projection. No draft data or credentials cross the boundary.
export function strictContent(v) {
  if(!v || typeof v!=="object" || Array.isArray(v)||Object.keys(v).length!==5||Object.keys(v).some(k=>!["title","summary","body","image","faqs"].includes(k)))throw Error("invalid_content");
  const t=(x,max)=>{if(typeof x!=="string"||x.length>max||x.includes("\0"))throw Error("invalid_text");return x};
  const title=t(v.title,120),summary=t(v.summary,500),image=t(v.image,1000);
  if(!title.trim())throw Error("empty_title");
  if(image&&!(image.startsWith("/")&&!image.startsWith("//")&&!/[\\\r\n]/.test(image))&&!/^https:\/\/[^\s\\]+$/.test(image))throw Error("invalid_image");
  if(!Array.isArray(v.body)||v.body.length>30||!Array.isArray(v.faqs)||v.faqs.length>30)throw Error("invalid_blocks");
  const body=v.body.map(x=>t(x,3000)),faqs=v.faqs.map(x=>{if(!x||typeof x!=="object"||Array.isArray(x)||Object.keys(x).length!==2||Object.keys(x).some(k=>!["question","answer"].includes(k)))throw Error("invalid_faq");const question=t(x.question,300),answer=t(x.answer,3000);if(!question.trim()||!answer.trim())throw Error("incomplete_faq");return {question,answer}});
  return {title,summary,body,image,faqs};
}
export async function readAbout(query) {
 const rows=await query("SELECT (SELECT published FROM website_pages WHERE path=$1) AS published, (SELECT value FROM settings WHERE key=$2) AS seo",["/about","seo:/about"]);
 if(!Array.isArray(rows)||rows.length!==1||!Object.hasOwn(rows[0],"published")||!Object.hasOwn(rows[0],"seo"))throw Error("source_unavailable");
 const v=rows[0],p=v.published===null?null:strictContent(v.published);
 const seo={};for(const [key,max] of [["title",200],["description",2000]]){const x=v.seo?.[key];if(typeof x==="string"&&x.trim()){if(x.length>max||x.includes("\0"))throw Error("invalid_seo");seo[key]=x.trim()}}
 const result={published:p,seo};if(new TextEncoder().encode(JSON.stringify(result)).length>256*1024)throw Error("projection_too_large");return result;
}

export function validateAboutSnapshot(v) {
 if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length!==2||!Object.hasOwn(v,'published')||!Object.hasOwn(v,'seo'))throw Error('invalid_projection');
 const published=v.published===null?null:strictContent(v.published);
 if(!v.seo||typeof v.seo!=='object'||Array.isArray(v.seo)||Object.keys(v.seo).some(k=>!['title','description'].includes(k)))throw Error('invalid_seo');
 const seo={};for(const [k,max] of [['title',200],['description',2000]])if(Object.hasOwn(v.seo,k)){const x=v.seo[k];if(typeof x!=='string'||!x.trim()||x.length>max||x.includes('\0'))throw Error('invalid_seo');seo[k]=x.trim()}
 return {published,seo};
}
