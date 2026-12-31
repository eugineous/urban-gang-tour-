// Retained Worker releases preserve the main site's existing static asset binding.
// Serve these small immutable files on the same origin, including iOS byte ranges.
export function mailAsset(req,path){
 if(typeof TOUR_LETTER_FILES==='undefined')return;
 const name=path.slice('/mail-media/'.length);
 if(!Object.hasOwn(TOUR_LETTER_FILES,name))return;
 if(!['GET','HEAD'].includes(req.method))return new Response(null,{status:405});
 const data=Buffer.from(TOUR_LETTER_FILES[name],'base64');
 const headers={'Content-Type':name.endsWith('.jpg')?'image/jpeg':name.endsWith('.gif')?'image/gif':name.endsWith('.png')?'image/png':'video/mp4','Cache-Control':'public,max-age=31536000,immutable','Accept-Ranges':'bytes','X-Content-Type-Options':'nosniff'};
 const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.get('Range')||'');
 const start=range?Number(range[1]):0;
 const end=Math.min(range?.[2]?Number(range[2]):data.length-1,data.length-1);
 if(start>end)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+data.length}});
 if(range)headers['Content-Range']='bytes '+start+'-'+end+'/'+data.length;
 headers['Content-Length']=String(end-start+1);
 return new Response(req.method==='HEAD'?null:data.subarray(start,end+1),{headers,status:range?206:200});
}
