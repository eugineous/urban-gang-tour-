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
export const defaults={layout:'auto',name:'Eugine Micah',role:'Founder & Executive Producer',phone:'+254 799 886 247',theme:'auto',accent:'#b40061',paper:'#fcf1f7',line:'',start:'',end:''};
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
const socials=[
 ['Instagram','https://www.instagram.com/urban_newsgang'],
 ['TikTok','https://www.tiktok.com/@urban_newsgang'],
 ['Facebook','https://www.facebook.com/profile.php?id=61572771956199'],
 ['X','https://x.com/urban_newsgang'],
 ['YouTube','https://www.youtube.com/@urban_newsgang/playlists']
];
export function renderLetter({subject,body,style,from,theme,reply,bannerId},unsubscribe=''){
 const [,accent,paper,banner]=themes[theme],color=theme==='custom'?style.accent:accent;
 const title=theme==='custom'?style.line:banner;
 const personal=from.toLowerCase()==='euginemicah@gmail.com';
 const legacy=style.name==='Urban Gang Tour'&&style.role==='Events & production';
 const name=personal?'Eugine Micah':legacy?defaults.name:style.name;
 const role=personal?'':legacy?defaults.role:style.role;
 const poster=!personal&&(style.layout==='poster'||(!reply&&style.layout!=='compact'));
 const media=site+'/mail-media/v4/',loops=site+'/mail-media/v6/',original=site+'/mail-media/v2/',marks=site+'/mail-media/v5/';
 const reels=[['studio','Behind the scenes'],['school','High school tour']];
 const lines=[name,role,personal?'':'Urban Gang Tour',personal?'':style.phone,from,personal?'':'urbangangtour.co.ke'].filter(Boolean);
 const text=[!personal?title:'',body,lines.join('\n'),...(poster?reels.map(([id,label])=>label+' — '+media+id+'.mp4'):[]),...(!personal?socials.map(([label,url])=>label+' — '+url):[]),unsubscribe?'Unsubscribe: '+unsubscribe:''].filter(Boolean).join('\n\n');
 const art=bannerId?site+'/admin/mail/banner/'+encodeURIComponent(bannerId):original+'banner.jpg';
 const ink='#b60066',outline=theme==='classic'?'#af235f':color;
 const sections=body.trim().split(/\n\s*\n+/);
 const greeting=poster&&sections.length>1&&sections[0].length<52&&/^(dear|hello|hi|good (morning|afternoon|evening))\b/i.test(sections[0])?sections.shift():'';
 const center=poster&&body.length<360;
 const message=sections.map((p,i)=>'<p style="margin:0 0 '+(i===sections.length-1?'0':'10px')+';line-height:1.52">'+esc(p).replace(/\n/g,'<br>')+'</p>').join('');
 const html=`<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta charset="utf-8"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${esc(subject)}</title>
 <style>
 :root{color-scheme:light dark;supported-color-schemes:light dark}
 @media only screen and (max-width:480px){.ugt-outer{padding:4px 2px!important}.ugt-frame-pad{padding:5px!important}.ugt-shell{border-radius:12px!important}.ugt-body{padding-left:14px!important;padding-right:14px!important}.ugt-card{display:block!important;width:100%!important;padding:0 0 7px!important;box-sizing:border-box!important}.ugt-social{line-height:1.6!important}}
 @media(prefers-color-scheme: dark){.ugt-outer{background:#171519!important}.ugt-shell,.ugt-surface{background:#252226!important;color:#f4f1f3!important}.ugt-panel{background:#302730!important;color:#f4f1f3!important}.ugt-text{color:#f4f1f3!important}.ugt-ink{color:#ffabd6!important}.ugt-link{color:#ffb6db!important}}
 [data-ogsc] .ugt-surface,[data-ogsc] .ugt-shell{background:#252226!important;color:#f4f1f3!important}[data-ogsc] .ugt-ink{color:#ffabd6!important}[data-ogsc] .ugt-text{color:#f4f1f3!important}
 /* Looping GIFs are the primary inline media; full videos remain linked. This avoids blank video placeholders and player chrome in email clients. */
 @media(prefers-reduced-motion:reduce){.ugt-video,.ugt-loop{display:none!important}.ugt-still{display:block!important}}
 </style></head>
 <body style="margin:0;padding:0;background:#f5f1f4;-webkit-text-size-adjust:100%"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#f5f1f4" class="ugt-outer"><tr><td class="ugt-outer" align="center" style="padding:6px 4px">
 <!--[if mso]><table role="presentation" width="800" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
 <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="ugt-frame" bgcolor="${poster?outline:'#f5f1f4'}" style="width:100%;max-width:800px;background-color:${poster?outline:'#f5f1f4'};border-radius:22px"><tr><td class="ugt-frame-pad" bgcolor="${poster?outline:'#f5f1f4'}" style="background-color:${poster?outline:'#f5f1f4'};padding:${poster?'7px':'0'};border-radius:22px">
 <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" class="ugt-shell" style="width:100%;max-width:780px;box-sizing:border-box;background:#ffffff;color:#211423;border:0;border-radius:13px;font:16px/1.5 Arial,Helvetica,sans-serif;overflow-wrap:anywhere">
 ${poster?`<tr><td style="padding:4px"><a href="https://www.youtube.com/@urban_newsgang/playlists" style="color:${ink}"><img src="${art}" width="770" alt="Urban Gang with Eugine Micah and Lucy Ogunde · Mon–Fri at 2 pm EAT on PPP TV" style="border-radius:14px;display:block;width:100%;height:auto;border:0"></a></td></tr>`:''}
 ${!personal&&(title||!poster||theme==='custom')?`<tr><td align="center" bgcolor="${color}" style="padding:10px;color:white;font:bold 15px Arial,sans-serif">${esc(title||'Urban Gang Tour')}</td></tr>`:''}
 <tr><td class="ugt-body ugt-surface" align="${center?'center':'left'}" style="padding:12px 4% 8px;color:#211423;background:#ffffff">
 ${greeting?`<div style="font:bold 17px/1.35 Arial,sans-serif;margin-bottom:7px">${esc(greeting)}</div>`:''}${message}
 </td></tr>
 <tr><td class="ugt-body ugt-surface" align="${center?'center':'left'}" style="padding:0 4% 12px;font:14px/1.42 Arial,sans-serif;background:#ffffff;color:#211423">
 <b class="ugt-ink" style="font-size:16px;color:${ink}">${esc(name)}</b><br>${role?esc(role)+'<br>':''}${!personal?'Urban Gang Tour<br>':''}
 <a class="ugt-link" style="color:#50263f" href="mailto:${esc(from)}">${esc(from)}</a>${!personal&&style.phone?'<br><a class="ugt-link" style="color:#50263f;text-decoration:none" href="tel:'+style.phone.replace(/[^+0-9]/g,'')+'">'+esc(style.phone)+'</a>':''}
 </td></tr>
 ${poster?`<tr><td class="ugt-panel ugt-body" align="center" bgcolor="#fff1f7" style="padding:12px 3% 10px;border-top:1px solid #facde2;color:#211423">
 <div class="ugt-ink" style="font:900 21px/1.2 Arial,sans-serif;letter-spacing:-.6px;color:${ink};margin-bottom:8px">ON AIR &amp; ON TOUR</div>
 <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed"><tr>${reels.map(([id,label])=>`<td class="ugt-card" width="50%" valign="top" align="center" style="padding:0 1.5%">
 <div class="ugt-video" style="display:none;max-height:0;overflow:hidden;mso-hide:all"><video autoplay muted loop playsinline preload="none" poster="${media}${id}.jpg" width="340" style="display:block;width:100%;height:auto;border-radius:12px;background:#211423"><source src="${media}${id}.mp4" type="video/mp4"></video></div>
 <a class="ugt-loop" href="${media}${id}.mp4" style="display:block;text-decoration:none"><img src="${loops}${id}.gif" width="340" alt="${esc(label)}" style="display:block;width:100%;height:auto;border-radius:12px;border:0"></a>
 <a class="ugt-still" href="${media}${id}.mp4" style="display:none;mso-hide:all"><img src="${media}${id}.jpg" width="340" alt="${esc(label)}" style="display:block;width:100%;height:auto;border-radius:12px;border:0"></a>
 <div class="ugt-text" style="font:bold 14px/1.3 Arial,sans-serif;color:#25121e;margin:5px 0 0">${label}</div></td>`).join('')}</tr></table>
 </td></tr>`:''}
 ${!personal?`<tr><td class="ugt-surface" align="center" style="padding:8px 8px 10px;font:13px/1.5 Arial,sans-serif;background:#ffffff">
 <a href="${site}" class="ugt-ink" style="color:${ink};font-weight:bold"><img src="${site}/mail-media/v1/logo.jpg" alt="Urban Gang Tour" width="76" style="display:block;margin:0 auto 3px;border-radius:4px;border:0;background:white">urbangangtour.co.ke</a>
 <div class="ugt-social" style="margin-top:6px;line-height:1.4">${socials.map(([label,url])=>`<a href="${url}" aria-label="${label}" title="${label}" style="display:inline-block;margin:0 5px;text-decoration:none"><img src="${marks}${label.toLowerCase()}.png" width="32" height="32" alt="${label}" style="display:block;width:32px;height:32px;background:#ffffff;border-radius:6px;border:0"></a>`).join('')}</div>
 ${unsubscribe?'<br><a class="ugt-link" style="color:#534551" href="'+esc(unsubscribe)+'">Unsubscribe from group emails</a>':''}
 </td></tr>`:unsubscribe?`<tr><td align="left" style="padding:10px"><a href="${esc(unsubscribe)}">Unsubscribe from group emails</a></td></tr>`:''}
 </table></td></tr></table><!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>`;
 return {html,text};
}
