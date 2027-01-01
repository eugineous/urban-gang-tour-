import {describe,expect,it} from 'vitest';
import {selectBrowserExecutable} from './helpers/browser-executable';
describe('portable browser fixture executable',()=>{
  it('prioritizes the explicitly configured binary even when a stale system wrapper exists',()=>{
    expect(selectBrowserExecutable({PLAYWRIGHT_CHROMIUM_PATH:'/tmp/chromium',UGT_CHROMIUM:'/other',CHROMIUM_PATH:'/legacy',CHROMIUM:'/old'},()=>true)).toBe('/tmp/chromium');
  });
  it('retains an explicit but missing path so its launch cannot silently skip or fall back',()=>{
    expect(selectBrowserExecutable({PLAYWRIGHT_CHROMIUM_PATH:'/missing'},()=>false)).toBe('/missing');
  });
  it('retains the historical environment aliases when the canonical setting is absent',()=>{
    expect(selectBrowserExecutable({UGT_CHROMIUM:'/ugt'},()=>true)).toBe('/ugt');
    expect(selectBrowserExecutable({CHROMIUM_PATH:'/path'},()=>true)).toBe('/path');
    expect(selectBrowserExecutable({CHROMIUM:'/old'},()=>true)).toBe('/old');
  });
  it('preserves the default optional fixture gate when no browser is configured',()=>{
    expect(selectBrowserExecutable({},()=>true)).toBe('/usr/bin/chromium');
    expect(selectBrowserExecutable({},()=>false)).toBeUndefined();
  });
});
