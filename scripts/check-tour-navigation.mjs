// Run with node scripts/check-tour-navigation.mjs.
// Exercise the installed navigation without a browser or access to live data.
import {readFileSync} from 'node:fs';

const read = path => readFileSync(new URL('../public/'+path, import.meta.url),'utf8');
const navigation = read('installed-app-navigation.js');
const styles = read('installed-app.css');
const code = navigation;
new Function(code);
const {tabs,showTabs,primary,menuLinks,glyphs}=new Function(code.slice(code.indexOf('  const glyphs ='),code.indexOf('  const renderLinks ='))+';return {tabs,showTabs,primary,menuLinks,glyphs}')();
function check(valid,label){if(!valid)throw Error(label)}
check(tabs.map(t=>t[0]).join()==='Events,Gallery,Home,Shop,Contact','dock');
check(primary.map(t=>t[0]).join()==='Home,Events,Gallery,Shop,About,Contact','menu');
check(new Set(menuLinks.map(t=>t[1])).size===menuLinks.length,'duplicate links');
for(const [,path,icon,active] of tabs)check(showTabs(path)&&active.test(path)&&glyphs[icon],path);
for(const path of ['/about','/gallery/school-lari','/contact-us','/apply','/events/'])check(showTabs(path),path);
for(const path of ['/admin','/checkout','/pay','/account','/orders/track','/my-tickets','/events/123/checkout','/shop/123','/receipt','/organizer/login','/cart','/verify'])check(!showTabs(path),path);
check(code.includes('dock.hidden = !showTabs(path);'),'dock not wired');
check(!styles.includes('#ugt-phone-navigation .ugt-phone-tabs,'),'tabs hidden on styled pages');
check(styles.split('{').length===styles.split('}').length,'css braces');
const fragment=code.slice(code.indexOf("    if(['/book','/apply','/contact-us','/contact'].includes(path))"),code.indexOf("      const form=main.querySelector('#booking-enquiry form')"));
const inject=new Function('path','main','make','link',fragment+'}');
let channels;
const main={querySelector:selector=>selector==='.booking2-pitch h1'?{after:c=>{check(!channels,'duplicate contact block');channels=c}}:channels};
const make=()=>({setAttribute(){},append(...items){this.items=items}});
for(const path of ['/shop','/book','/book']){inject(path,main,make,(label,url)=>url);if(path==='/shop')check(!channels,'shop');}
check(channels.items.join()==='tel:+254799886247,https://wa.me/254799886247,mailto:admin@urbangangtour.co.ke','contact links');
console.log('Installed navigation and contact checks passed.');
