import {tourPublic} from './tour-public.mjs';
import app from './.open-next/worker.js';
import { createWorker } from './worker-runtime.mjs';

import { installAppBridge } from './installed-app-bridge.mjs';
import { serveFanTrivia } from './fan-trivia-bridge.mjs';

async function publicAsset(asset,request,env) {
  const path=asset.startsWith('/')?asset:'/'+asset;
  return (await env.ASSETS.fetch(new Request(new URL(path,request.url)))).text();
}

export default tourPublic(installAppBridge(serveFanTrivia(createWorker(app),publicAsset),publicAsset));
export { SharedRateLimiter } from './shared-rate-limit.mjs';
