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
export function renderLetter({subject,body,style,from,theme,reply},unsubscribe=''){
 const [,accent,paper,banner]=themes[theme];
 const color=theme==='custom'?style.accent:accent;
 const background=theme==='custom'?style.paper:paper;
 const title=theme==='custom'?style.line:banner;
 const lines=[style.name,style.role,style.phone,from,'urbangangtour.co.ke'].filter(Boolean);
 const poster=style.layout==='poster'||(!reply&&style.layout!=='compact');
 const media=site+'/mail-media/v1/';
 const reels=[['studio','Behind the scenes','Urban Gang on PPP TV'],['school','High school tour','Senior Chief Koinange Girls']];
 const text=[title,body,lines.join('\n'),poster?'Urban Gang · Mon–Fri at 2 pm EAT on PPP TV':'',
  ...(poster?reels.map(([id,label])=>label+' — '+media+id+'.mp4'):[]),unsubscribe?'Unsubscribe: '+unsubscribe:''].filter(Boolean).join('\n\n');
 const link='color:#aa005d;text-decoration:underline';
 const html=`<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta charset="utf-8"><title>${esc(subject)}</title></head>
 <body style="margin:0;background:${background}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="${background}"><tr><td align="center" style="padding:16px 8px">
 <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="max-width:610px;text-align:left;color:#211823;border-radius:16px;font:16px/1.6 Arial,sans-serif;overflow-wrap:anywhere">
 ${poster?`<tr><td style="border-radius:16px 16px 0 0;background:#110e12"><a href="${site}" style="color:white"><img src="${media}hosts.jpg" width="610" alt="Urban Gang Tour · Lucy Ogunde and Eugine Micah" style="border-radius:16px 16px 0 0;display:block;width:100%;height:auto"></a></td></tr>`:''}
 <tr><td align="center" bgcolor="${title||theme==='custom'?color:'#be0068'}" style="padding:11px;color:white;font:bold 13px/1.4 Arial,sans-serif;letter-spacing:1px;text-transform:uppercase">${esc(title||(poster?'Mon–Fri  ·  2 PM EAT  ·  PPP TV':'Urban Gang Tour'))}</td></tr>
 <tr><td style="padding:26px 7% 20px">${esc(body).replace(/\n/g,'<br>')}</td></tr>
 <tr><td style="padding:0 7% 26px;font:14px/1.6 Arial,sans-serif">
 <b style="font-size:17px">${esc(style.name)}</b><br><span style="color:#584952">${esc(style.role)}${style.name==='Urban Gang Tour'?'':' · Urban Gang Tour'}</span><br>
 <a style="${link}" href="mailto:${esc(from)}">${esc(from)}</a>${style.phone?'<br>'+esc(style.phone):''}
 </td></tr>
 ${poster?`<tr><td bgcolor="#161117" align="center" style="padding:24px 4% 18px;color:white">
 <div style="font:900 23px/1.15 Arial,sans-serif;letter-spacing:-1px">IN THE <span style="color:#ff55ad">MIX</span></div>
 <div style="font:13px/1.5 Arial,sans-serif;padding:5px 0 16px">${title?'Urban Gang · Mon–Fri at 2 pm EAT on PPP TV':'Watch the highlights'}</div>
 <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${reels.map(([id,label,caption])=>`<td width="50%" align="center" valign="top" style="padding:0 1.5%">
 <a href="${media}${id}.mp4" style="color:white;text-decoration:none;font:bold 15px/1.3 Arial,sans-serif"><img width="260" style="width:100%;height:auto;display:block;border-radius:10px;margin-bottom:10px" src="${media}${id}.jpg" alt="Watch ${caption}">${label}</a>
 <div style="color:#e8dce4;font:12px/1.4 Arial,sans-serif;padding:5px 0">${caption}</div></td>`).join('')}</tr></table>
 </td></tr>`:''}
 <tr><td align="center" style="border-top:1px solid #f4e5ec;padding:18px 10px;font:14px/1.6 Arial,sans-serif">
 <a href="${site}" style="${link};font-weight:bold"><img src="${media}logo.jpg" alt="Urban Gang Tour" width="84" style="display:block;margin:0 auto 7px">urbangangtour.co.ke</a>
 ${unsubscribe?'<br><a style="color:#534551;font-size:13px" href="'+esc(unsubscribe)+'">Unsubscribe from group emails</a>':''}
 </td></tr></table></td></tr></table></body></html>`;
 return {html,text};
}
