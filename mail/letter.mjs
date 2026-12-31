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
export const defaults={name:'Urban Gang Tour',role:'Events & production',phone:'+254 799 886 247',theme:'auto',accent:'#b40061',paper:'#fcf1f7',line:'',start:'',end:''};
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
 check(s.name&&['auto',...Object.keys(themes)].includes(s.theme));
 check([s.accent,s.paper].every(c=>/^#[0-9a-f]{6}$/i.test(c)));
 if(s.start||s.end)check([s.start,s.end].every(d=>/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().startsWith(d))&&s.start<=s.end,'Set a valid start and end date.');
 return s;
}
export function resolveTheme(style,date=day()){
 const holiday={'01-01':'newyear','06-01':'madaraka','10-20':'mashujaa','12-12':'jamhuri'}[date.slice(5)];
 return style.theme==='auto'?(style.start&&style.start<=date&&date<=style.end?'custom':holiday||'classic'):style.theme;
}
export function renderLetter({subject,body,style,from,theme},unsubscribe=''){
 const [,accent,paper,banner]=themes[theme];
 const color=theme==='custom'?style.accent:accent;
 const background=theme==='custom'?style.paper:paper;
 const title=theme==='custom'?style.line:banner;
 const lines=[style.name,style.role,style.phone,from,'urbangangtour.co.ke'].filter(Boolean);
 const text=[title,body,lines.join('\n'),unsubscribe?'Unsubscribe: '+unsubscribe:''].filter(Boolean).join('\n\n');
 const html=`<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta charset="utf-8"><title>${esc(subject)}</title></head>
 <body style="margin:0;background:${background}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${background}"><tr><td align="center" style="padding:22px 10px">
 <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:610px;text-align:left;background:white;color:#211823;border-top:6px solid ${color};border-radius:14px;font:16px/1.65 Arial,sans-serif;overflow-wrap:anywhere">
 <tr><td style="padding:26px 24px 8px"><b>Urban Gang Tour</b>${title?'<div style="font-size:22px;font-weight:700">'+esc(title)+'</div>':''}</td></tr>
 <tr><td style="padding:14px 24px 30px">${esc(body).replace(/\n/g,'<br>')}</td></tr>
 <tr><td style="padding:20px 24px;border-top:1px solid #eee3ea">
 <img src="${site}/assets/ugt-logo.png" alt="Urban Gang Tour" width="89" style="display:block;margin-bottom:12px">
 <b>${esc(style.name)}</b><br><span style="color:#574c55;font-size:14px">${lines.slice(1,-1).map(esc).join(' · ')}</span><br>
 <a style="color:#930052" href="${site}">urbangangtour.co.ke</a>
 ${unsubscribe?'<p style="font-size:13px"><a style="color:#534551" href="'+esc(unsubscribe)+'">Unsubscribe from group emails</a></p>':''}
 </td></tr></table></td></tr></table></body></html>`;
 return {html,text};
}
