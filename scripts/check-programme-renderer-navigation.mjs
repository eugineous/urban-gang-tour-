/** Source AST gate for all explicit programme routes and their rendered shared
 * navigation controls. This is not browser hydration or a live release check.
 * If a new shared route/action is rendered, extend this explicit review set.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import {programmeRendererPaths} from '../programme-renderer-paths.mjs';
const shared=[
 'app/experiences/page.tsx','app/experiences/[slug]/page.tsx','app/layout.tsx',
 'app/_components/AppShell.tsx','app/_components/MobileAppNavigation.tsx',
 'app/_components/SchoolActions.tsx','app/_components/CampaignDisplays.tsx',
 'app/_components/Ads.tsx','app/_components/Notify/NotificationCard.tsx',
 'app/_components/Notify/Notifications.tsx','app/_components/Notify/AppNotices.tsx',
 'app/_components/CookieConsent.tsx','app/_components/LanguageChooser.tsx',
 'app/_components/InstallableApp.tsx','app/_components/BackToTop.tsx',
 'app/_components/SiteSearch.tsx','ui/components/ContactInterface.tsx',
 'ui/components/MediaLibrary.tsx','ui/components/EventPlacements.tsx',
 'ui/components/DocumentLink.tsx',
];
function read(file){return ts.createSourceFile(file,fs.readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX)}
function walk(node,fn){fn(node);ts.forEachChild(node,child=>walk(child,fn))}
function imports(source){
 const found=[];walk(source,n=>{if(ts.isImportDeclaration(n)&&ts.isStringLiteral(n.moduleSpecifier))found.push(n)});return found;
}
function anchorCount(source){let n=0;walk(source,node=>{if((ts.isJsxOpeningElement(node)||ts.isJsxSelfClosingElement(node))&&node.tagName.getText(source)==='a')n++});return n}
for(const file of shared){
 const source=read(file);let nativeAliases=new Set();
 for(const node of imports(source)){
  const name=node.moduleSpecifier.text;
  assert.notEqual(name,'next/link',file+' must use native document navigation');
  if(name.endsWith('/DocumentLink')||name==='./DocumentLink')nativeAliases.add(node.importClause?.name?.text);
  if(name==='next/navigation'){
   const named=node.importClause?.namedBindings;
   assert.ok(named&&ts.isNamedImports(named),file+' unexpected Next navigation import');
   for(const item of named.elements)assert.ok(['usePathname','notFound'].includes(item.propertyName?.text??item.name.text),file+' imported a router action');
  }
 }
 walk(source,node=>{
  if(ts.isCallExpression(node)){
   const callee=node.expression.getText(source);
   assert.ok(!/(?:^|\.)(?:pushState|replaceState|prefetch|useRouter)\s*$/.test(callee),file+' attempted a client route transition');
   assert.ok(!/\brouter\.(?:push|replace|refresh|back|forward)\b/.test(callee),file+' attempted a router action');
  }
  if(ts.isJsxOpeningElement(node)||ts.isJsxSelfClosingElement(node)){
   if(node.tagName.getText(source)==='Link')assert.ok(nativeAliases.has('Link'),file+' Link is not proven native');
  }
 });
}
for(const file of ['app/_components/AppShell.tsx','app/_components/MobileAppNavigation.tsx','app/_components/CookieConsent.tsx','app/_components/Notify/NotificationCard.tsx','ui/components/DocumentLink.tsx'])assert.ok(anchorCount(read(file))>0,file+' has no native anchor');
const programme=read('app/_components/Programmes.tsx');
let branch;
walk(programme,node=>{if(ts.isVariableDeclaration(node)&&node.name.getText(programme)==='Link')branch=node.initializer});
assert.ok(branch&&ts.isConditionalExpression(branch));
assert.equal(branch.condition.getText(programme),'process.env.NEXT_PUBLIC_UGT_PROGRAMME_RENDERER_RELEASE');
assert.equal(branch.whenTrue.getText(programme),'DocumentLink');
assert.equal(branch.whenFalse.getText(programme),'BaseLink');
assert.match(programme.getFullText(),/const BaseLink=process[.]env[.]NEXT_PUBLIC_UGT_HOME_RENDERER_RELEASE[?]DocumentLink:NextLink;/);
assert.ok(imports(programme).some(n=>n.moduleSpecifier.text==='@/ui/components/DocumentLink'&&n.importClause?.name?.text==='DocumentLink'));
assert.ok(imports(programme).some(n=>n.moduleSpecifier.text==='next/link'&&n.importClause?.name?.text==='NextLink'));
const dock=read('app/_components/MobileAppNavigation.tsx');
const targets=[];
walk(dock,n=>{if(ts.isPropertyAssignment(n)&&n.name.getText(dock)==='href'&&ts.isStringLiteral(n.initializer))targets.push(n.initializer.text)});
assert.deepEqual(targets,['/events','/gallery','/','/shop','/book']);
console.log(JSON.stringify({scope:'candidate source AST native navigation',files:shared.length+1,programmeRoutes:programmeRendererPaths,dockTargets:targets},null,2));
