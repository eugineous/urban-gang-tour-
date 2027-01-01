import {installBannerAllowedOn} from './push-prompt';
/** Coarse public landing destinations only. Never store an account, product,
 * ticket, search query, entity ID or full navigation history.
 */
export const INSTALL_VISIT_KEY='ugt-install-sections-v1';
const sections=['/','/events','/gallery','/shop','/about','/experiences','/impact','/media','/partnerships','/our-work'] as const;
type Section=typeof sections[number];
type Session=Pick<Storage,'getItem'|'setItem'>;
export function currentInstallSection(path:string):Section|null{
 return installBannerAllowedOn(path)&&sections.includes(path as Section)?path as Section:null;
}
export function recordInstallSection(storage:Session|null,path:string):number{
 const section=currentInstallSection(path);
 if(!section||!storage)return 0;
 try{
  const old:unknown=JSON.parse(storage.getItem(INSTALL_VISIT_KEY)||'[]');
  const known=Array.isArray(old)?old.filter((value):value is Section=>sections.includes(value)): [];
  const distinct=[...new Set<Section>(known)];
  if(!distinct.includes(section)&&distinct.length<2)distinct.push(section);
  const limited=distinct.slice(0,2);
  storage.setItem(INSTALL_VISIT_KEY,JSON.stringify(limited));
  return limited.length;
 }catch{return 0}
}
export type CurrentInstallContext={path:string;publicSections:number;hasPrompt:boolean;online:boolean;installed:boolean;dirty:boolean;dismissed:boolean;panelOpen:boolean;popupShown:boolean};
export function currentInstallOffer(ctx:CurrentInstallContext){
 return !!currentInstallSection(ctx.path)&&ctx.publicSections>=2&&ctx.hasPrompt&&ctx.online&&!ctx.dirty&&!ctx.installed&&!ctx.dismissed&&!ctx.panelOpen&&!ctx.popupShown;
}
