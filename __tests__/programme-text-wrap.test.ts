import {readFileSync} from 'node:fs';
import postcss from 'postcss';
import {describe,expect,it} from 'vitest';
const css=readFileSync('app/_components/Programmes.module.css','utf8');
describe('programme text reflow, not clipping',()=>{
 it('keeps the full published URL and mail address; long tokens can wrap in narrow paragraphs',()=>{
  const source=readFileSync('app/_components/Programmes.tsx','utf8');
  expect(source).toContain('visit urbangangtour.co.ke/experiences/schools.');
  expect(source).toContain('href="mailto:admin@urbangangtour.co.ke">admin@urbangangtour.co.ke</a>');
  const declarations:Record<string,string>={};
  postcss.parse(css).walkRules(rule=>{
   if(rule.selector==='.page p,.band p,.block p,.block li')rule.walkDecls(d=>{declarations[d.prop]=d.value});
  });
  expect(declarations['overflow-wrap']).toBe('anywhere');
  expect(declarations['max-width']).toBe('65ch');
  expect(declarations.overflow).toBeUndefined();
 });
 it('lets grid and flex tracks shrink, retaining print typography and the complete address',()=>{
  expect(css).toContain('.hero>div,.band>div,.paths article{min-width:0}');
  expect(css).toContain('grid-template-columns:minmax(0,1fr) auto');
  expect(css).toContain('max-width:100%;overflow-wrap:anywhere');
  expect(css).not.toMatch(/overflow\s*:\s*(hidden|clip)/);
  expect(css).toContain('.school p,.school li{font-size:10pt;line-height:1.32;max-width:none;margin:0 0 5pt}');
 });
 it('visually hides the mobile menu label without removing its accessible name',()=>{
  const source=readFileSync('app/_components/MobileMenuToggle.tsx','utf8');
  const nav=readFileSync('app/navigation.css','utf8');
  expect(source).toContain('<span className="mobile-menu-label">{t(\'nav.menu\')}</span>');
  let clipped=false;
  postcss.parse(nav).walkRules(rule=>{
   if(!rule.selector.includes('mobile-menu-label'))return;
   rule.walkDecls(d=>{
    expect(!(d.prop==='display'&&d.value==='none')).toBe(true);
    expect(!(d.prop==='visibility'&&d.value==='hidden')).toBe(true);
    if(d.prop==='clip-path'&&d.value==='inset(50%)')clipped=true;
   });
  });
  expect(clipped).toBe(true);
 });
});
