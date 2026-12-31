export const site='https://urbangangtour.co.ke';
export const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const themes={
 classic:['Studio','#b40061','#fcf1f7',''],
 mashujaa:['Mashujaa Day','#10634b','#ecf7ee','Happy Mashujaa Day'],
 newyear:['New Year','#472586','#f4f0ff','Happy New Year'],
 madaraka:['Madaraka Day','#175f42','#eff9f0','Happy Madaraka Day'],
 jamhuri:['Jamhuri Day','#a3233a','#fff2f3','Happy Jamhuri Day'],
 custom:['Custom week','#b40061','#fcf1f7','']
};
export const defaults={layout:'auto',name:'Urban Gang Tour',role:'Events & production',phone:'+254 799 886 247',theme:'auto',accent:'#b40061',paper:'#fcf1f7',line:'',start:'',end:''};
export const day=()=>new Date(Date.now()+10800000).toISOString().slice(0,10);
export function check(value,msg='Check the form and try again.'){if(!value)throw new MailError(msg)}
export class MailError extends Error{}
export function address(value){
 const email=String(value??'').trim().toLowerCase();
 check(email.length<=200&&/^[a-z0-9_+%-]+(?:[.\-][a-z0-9_+%-]+)*@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/.test(email),'Check the email addresses. Use one address per line.');
 return email;
}
export function line(value,max){
 check(typeof value==='string'&&value.length<=max&&!/[\x00-\x1f\x7f]/.test(value),'Use a shorter, single line of text.');
 return value.trim();
}
export function cleanStyle(value){
 const s={...defaults};
 for(const key of Object.keys(s))s[key]=line(value[key]??s[key],key==='phone'?32:90);
 check(['auto','poster','compact'].includes(s.layout));
 check(s.name&&['auto',...Object.keys(themes)].includes(s.theme));
 check([s.accent,s.paper].every(c=>/^#[0-9a-f]{6}$/i.test(c)));
 if(s.start||s.end)check([s.start,s.end].every(d=>/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().startsWith(d))&&s.start<=s.end,'Set a valid start and end date.');
 return s;
}
export function resolveTheme(style,date=day()){
 const holiday={'01-01':'newyear','06-01':'madaraka','10-20':'mashujaa','12-12':'jamhuri'}[date.slice(5)];
 return style.theme==='auto'?(style.start&&style.start<=date&&date<=style.end?'custom':holiday||'classic'):style.theme;
}
export function renderLetter({subject,body,style,from,theme,reply,bannerId},unsubscribe=''){
 const [,accent,paper,banner]=themes[theme];
 const color=theme==='custom'?style.accent:accent;
 const background=theme==='custom'?style.paper:paper;
 const title=theme==='custom'?style.line:banner;
 const lines=[style.name,style.role,style.phone,from,'urbangangtour.co.ke'].filter(Boolean);
 const poster=style.layout==='poster'||(!reply&&style.layout!=='compact');
 const media=site+'/mail-media/v2/';
 const reels=[['studio','Behind the scenes','Urban Gang on PPP TV'],['school','High school tour','Senior Chief Koinange Girls']];
 const text=[title,body,lines.join('\n'),poster?'Urban Gang · Mon–Fri at 2 pm EAT on PPP TV':'',
  ...(poster?reels.map(([id,label])=>label+' — '+media+id+'.mp4'):[]),unsubscribe?'Unsubscribe: '+unsubscribe:''].filter(Boolean).join('\n\n');
 const art=bannerId?site+'/admin/mail/banner/'+encodeURIComponent(bannerId):media+'banner.jpg';
 const ink='#b60066';
 const paperColor=poster&&theme==='classic'?'#af235f':background;
 const sections=body.split(/\n{2,}/);
 const greeting=poster&&sections.length>1&&sections[0].length<52?sections.shift():'';
 const center=poster&&body.length<360;
 const message=sections.map(p=>esc(p).replace(/\n/g,'<br>')).join('<br><br>');
 const html=`<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta charset="utf-8"><title>${esc(subject)}</title></head>
 <body style="margin:0;background:${paperColor}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${paperColor}"><tr><td align="center" style="padding:16px 3%">
 <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="max-width:580px;color:#211423;border-radius:18px;font:16px/1.5 Arial,sans-serif;overflow-wrap:anywhere">
 ${poster?`<tr><td style="padding:5px"><a href="https://www.youtube.com/@urban_newsgang" style="color:${ink}"><img src="${art}" width="570" alt="Urban Gang with Eugine Micah and Lucy Ogunde · Mon–Fri at 2 pm EAT on PPP TV" style="border-radius:14px;display:block;width:100%;height:auto"></a></td></tr>`:''}
 ${title||!poster||theme==='custom'?`<tr><td align="center" bgcolor="${color}" style="padding:10px;color:white;font:bold 15px Arial,sans-serif">${esc(title||'Urban Gang Tour')}</td></tr>`:''}
 <tr><td align="${center?'center':'left'}" style="padding:18px 7% 12px">
 ${greeting?`<div style="font:bold 20px/1.3 Arial,sans-serif;margin-bottom:9px">${esc(greeting)}</div>`:''}${message}
 </td></tr>
 <tr><td align="${center?'center':'left'}" style="padding:0 7% 20px;font:13px/1.55 Arial,sans-serif">
 <b style="font-size:16px;color:${ink}">${esc(style.name)}</b><br>${esc([style.role,style.name==='Urban Gang Tour'?'':'Urban Gang Tour'].filter(Boolean).join(' · '))}<br>
 <a style="color:#50263f" href="mailto:${esc(from)}">${esc(from)}</a>${style.phone?'<br><a style="color:#50263f;text-decoration:none" href="tel:'+style.phone.replace(/[^+0-9]/g,'')+'">'+esc(style.phone)+'</a>':''}
 </td></tr>
 ${poster?`<tr><td align="center" bgcolor="#fff1f7" style="padding:18px 3% 20px;border-top:1px solid #facde2">
 <div style="font:900 23px/1.2 Arial,sans-serif;letter-spacing:-1px;color:${ink};margin-bottom:14px">ON AIR &amp; ON TOUR</div>
 <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${reels.map(([id,label])=>`<td width="50%" valign="top" align="center" style="padding:0 2%">
 <a href="${media}${id}.mp4" style="text-decoration:none;color:#25121e;font:bold 14px/1.3 Arial,sans-serif">
 <img src="${media}${id}.jpg" width="245" alt="${esc(label)}" style="display:block;width:100%;height:auto;border-radius:12px;margin-bottom:9px">
 ${label}</a></td>`).join('')}</tr><tr>${reels.map(([id,label])=>`<td align="center" style="padding-top:9px"><a aria-label="Watch ${esc(label)}" href="${media}${id}.mp4" style="display:inline-block;background:${ink};color:white;text-decoration:none;font:bold 12px/1 Arial,sans-serif;padding:12px 16px;border-radius:30px">WATCH · ${id==='studio'?'40s':'23s'}</a></td>`).join('')}</tr></table>
 </td></tr>`:''}
 <tr><td align="center" style="padding:14px 8px;font:13px/1.6 Arial,sans-serif">
 <a href="${site}" style="color:${ink};font-weight:bold"><img src="${site}/mail-media/v1/logo.jpg" alt="Urban Gang Tour" width="76" style="display:block;margin:0 auto 5px">urbangangtour.co.ke</a>
 ${unsubscribe?'<br><a style="color:#534551" href="'+esc(unsubscribe)+'">Unsubscribe from group emails</a>':''}
 </td></tr></table></td></tr></table></body></html>`;
 return {html,text};
}
