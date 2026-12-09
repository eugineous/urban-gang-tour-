import app from './.open-next/worker.js';
import { createWorker } from './worker-runtime.mjs';

import { installAppBridge } from './installed-app-bridge.mjs';

export default installAppBridge(createWorker(app),async (asset,request,env)=>{
  const path=asset.startsWith('/')?asset:'/'+asset;
  return (await env.ASSETS.fetch(new Request(new URL(path,request.url)))).text();
});
export { SharedRateLimiter } from './shared-rate-limit.mjs';
