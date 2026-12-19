import {it,expect,vi} from 'vitest';
import {installAppBridge} from '../installed-app-bridge.mjs';

it('isolates the public X timeline and never accepts an account or URL from the caller',async()=>{
  const upstream={fetch:vi.fn()};
  const bridge=installAppBridge(upstream,vi.fn());
  const path='https://urbangangtour.co.ke/_ugt/social/timeline?account=other&url=https://example.org';
  const result=await bridge.fetch(new Request(path),{},{});
  const html=await result.text();
  expect(result.headers.get('content-security-policy')).toContain("frame-ancestors 'self'");
  expect(result.headers.get('content-security-policy')).not.toContain('allow-same-origin');
  expect(result.headers.get('referrer-policy')).toBe('no-referrer');
  expect(html).toContain('https://syndication.twitter.com/srv/timeline-profile/screen-name/urban_newsgang?dnt=true');
  expect(html).not.toContain('example.org');
  expect(html).not.toContain('<script');
  expect(await (await bridge.fetch(new Request(path,{method:'HEAD'}),{},{})).text()).toBe('');
  expect(upstream.fetch).not.toHaveBeenCalled();
});
