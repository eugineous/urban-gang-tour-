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
 const [,accent,paper,banner]=themes[theme];
 const color=theme==='custom'?style.accent:accent;
 const title=theme==='custom'?style.line:banner;
 const personal=from.toLowerCase()==='euginemicah@gmail.com';
 const legacy=style.name==='Urban Gang Tour'&&style.role==='Events & production';
 const name=legacy?defaults.name:style.name,role=legacy?defaults.role:style.role;
 const signatureName=personal?'Eugine Micah':name,signatureRole=personal?'':role;
 const poster=!personal&&(style.layout==='poster'||(!reply&&style.layout!=='compact'));
 const media=site+'/mail-media/v2/';
 const cards=[
 ['studio','On air','Urban News with Eugine & Lucy · Mon–Fri, 2 pm on PPP TV','https://www.youtube.com/@urban_newsgang/playlists'],
 ['school','On tour','School talent showcases, mentorship and live production',site+'/gallery?type=photos']
 ];
 const lines=[signatureName,signatureRole,personal?'':'Urban Gang Tour',personal?'':style.phone,from,personal?'':'urbangangtour.co.ke'].filter(Boolean);
 const text=[!personal?title:'',body,lines.join('\n'),poster?'From potential to purpose — School tours, campus concerts, live hosting and brand activations.':'',
  ...(poster?cards.map(([,label,description,url])=>label+' — '+description+' · '+url):[]),
  ...(!personal?socials.map(([label,url])=>label+' — '+url):[]),unsubscribe?'Unsubscribe: '+unsubscribe:''].filter(Boolean).join('\n\n');
 const art=bannerId?site+'/admin/mail/banner/'+encodeURIComponent(bannerId):media+'banner.jpg';
 const message=body.split(/\n{2,}/).map(p=>esc(p).replace(/\n/g,'<br>')).join('<br><br>');
 const html=`<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta charset="utf-8"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${esc(subject)}</title>
 <style>
 :root{color-scheme:light dark;supported-color-schemes:light dark}
 @media only screen and (max-width:480px){.ugt-outer{padding:6px 4px!important}.ugt-pad{padding-left:16px!important;padding-right:16px!important}.ugt-card{display:block!important;width:100%!important;box-sizing:border-box!important;padding:0 0 16px!important}.ugt-social{line-height:2.1!important}.ugt-cta{display:block!important;margin-bottom:5px!important}.ugt-shell{border-radius:8px!important}}
 @media(prefers-color-scheme: dark){.ugt-outer{background:#151417!important}.ugt-shell,.ugt-surface{background:#242226!important;color:#f4f1f3!important}.ugt-panel{background:#302a30!important;color:#f4f1f3!important}.ugt-ink{color:#f4f1f3!important}.ugt-link{color:#ffb6db!important}.ugt-divider{border-color:#554653!important}}
 [data-ogsc] .ugt-surface,[data-ogsc] .ugt-shell{background:#242226!important;color:#f4f1f3!important}[data-ogsc] .ugt-ink{color:#f4f1f3!important}[data-ogsc] .ugt-link{color:#ffb6db!important}
 </style></head>
 <body style="margin:0;padding:0;background:#f5f3f4;color:#201c20;-webkit-text-size-adjust:100%"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#f5f3f4" class="ugt-outer"><tr><td align="center" class="ugt-outer" style="padding:12px 8px">
 <!--[if mso]><table role="presentation" width="760" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
 <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" class="ugt-shell" style="width:100%;max-width:760px;background:#ffffff;color:#201c20;border-top:4px solid ${color};border-radius:12px;font:16px/1.65 Arial,Helvetica,sans-serif;overflow-wrap:anywhere;word-break:break-word">
 ${poster?`<tr><td style="padding:8px 8px 0"><a href="https://www.youtube.com/@urban_newsgang/playlists"><img src="${art}" width="744" alt="Urban News with Eugine Micah and Lucy Ogunde · Mon–Fri at 2 pm EAT on PPP TV" style="display:block;width:100%;max-width:744px;height:auto;border:0;border-radius:8px"></a></td></tr>`:''}
 ${title&&!personal?`<tr><td class="ugt-pad ugt-ink" style="padding:12px 28px 0;color:#201c20;font:bold 15px Arial,Helvetica,sans-serif">${esc(title)}</td></tr>`:''}
 <tr><td align="left" class="ugt-pad ugt-surface" style="padding:20px 28px 14px;color:#201c20;background:#ffffff;font:16px/1.65 Arial,Helvetica,sans-serif">${message}</td></tr>
 <tr><td align="left" class="ugt-pad ugt-surface" style="padding:4px 28px 22px;font:14px/1.65 Arial,Helvetica,sans-serif;background:#ffffff;color:#201c20">
 <strong class="ugt-ink" style="font-size:16px;color:#201c20">${esc(signatureName)}</strong><br>
 ${signatureRole?esc(signatureRole)+'<br>':''}${!personal?'Urban Gang Tour<br>':''}
 <a class="ugt-link" style="color:#8c1455;text-decoration:underline" href="mailto:${esc(from)}">${esc(from)}</a>${!personal&&style.phone?'<br><a class="ugt-link" style="color:#8c1455;text-decoration:none" href="tel:'+style.phone.replace(/[^+0-9]/g,'')+'">'+esc(style.phone)+'</a>':''}
 </td></tr>
 ${poster?`<tr><td class="ugt-pad ugt-divider ugt-panel" bgcolor="#f8f5f7" style="padding:20px 24px 10px;border-top:1px solid #e7dce2;color:#201c20">
 <strong class="ugt-ink" style="font-size:20px;line-height:1.3;color:#201c20">From potential to purpose.</strong><br>
 <span style="font-size:14px">Urban Gang Tour is a Kenyan youth events and media production team. School tours · Campus concerts · Live hosting · Brand activations.</span>
 <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;table-layout:fixed"><tr>${cards.map(([id,label,description,url])=>`<td class="ugt-card" width="50%" valign="top" align="left" style="padding:0 6px 14px"><a href="${url}" style="text-decoration:none"><img src="${media}${id}.jpg" width="336" alt="${esc(label)} — ${esc(description)}" style="display:block;width:100%;height:auto;max-width:336px;border:0;border-radius:6px"></a><strong class="ugt-ink" style="display:block;font-size:15px;margin:7px 0 2px;color:#201c20">${label}</strong><span style="font-size:13px;line-height:1.5">${esc(description)}</span><br><a class="ugt-link" href="${url}" style="color:#8c1455;font:bold 13px Arial,sans-serif;text-decoration:underline">${id==='studio'?'Watch &amp; subscribe':'Explore school highlights'} →</a></td>`).join('')}</tr></table>
 <a class="ugt-link ugt-cta" href="${site}/experiences" style="display:inline-block;font-weight:bold;color:#8c1455;text-decoration:underline">Explore our experiences&nbsp;→</a> &nbsp; <a class="ugt-link ugt-cta" href="mailto:admin@urbangangtour.co.ke" style="display:inline-block;font-weight:bold;color:#8c1455;text-decoration:underline">Book the team&nbsp;→</a>
 </td></tr>`:''}
 ${!personal?`<tr><td align="left" class="ugt-pad ugt-surface ugt-divider" style="padding:14px 28px 18px;font:13px/1.7 Arial,Helvetica,sans-serif;border-top:1px solid #e7dce2;color:#201c20;background:#ffffff">
 <a href="${site}" class="ugt-link" style="color:#8c1455;font-weight:bold">${poster?`<img src="${site}/mail-media/v1/logo.jpg" alt="Urban Gang Tour" width="76" style="display:block;margin:0 0 8px;border:0;background:#ffffff;border-radius:4px">`:''}urbangangtour.co.ke</a>
 <div class="ugt-social" style="font-size:13px;line-height:2;margin-top:7px">${socials.map(([label,url])=>`<a class="ugt-link" href="${url}" style="color:#8c1455;font-weight:bold;text-decoration:underline;display:inline-block;margin-right:12px">${label}</a>`).join('')}</div>
 ${unsubscribe?'<a class="ugt-link" style="color:#5b5058" href="'+esc(unsubscribe)+'">Unsubscribe from group emails</a>':''}
 </td></tr>`:unsubscribe?`<tr><td class="ugt-pad" style="padding:10px 28px"><a href="${esc(unsubscribe)}">Unsubscribe from group emails</a></td></tr>`:''}
 </table><!--[if mso]></td></tr></table><![endif]--></td></tr></table></body></html>`;
 return {html,text};
}
