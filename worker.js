import {protectControlRoom,withApprovals} from './control-room.mjs';
import {tourPublic} from './tour-public.mjs';
import {runtimeQuery} from './gallery-engagement/runtime.ts';
import app from './.open-next/worker.js';
import { createWorker } from './worker-runtime.mjs';
import {withLegacyRendererAssets} from './legacy-renderer-assets.mjs';

import { installAppBridge } from './installed-app-bridge.mjs';
import { serveFanTrivia } from './fan-trivia-bridge.mjs';

async function publicAsset(asset,request,env) {
  const path=asset.startsWith('/')?asset:'/'+asset;
  return (await env.ASSETS.fetch(new Request(new URL(path,request.url)))).text();
}

export default protectControlRoom(tourPublic(installAppBridge(serveFanTrivia(withLegacyRendererAssets(createWorker(app)),publicAsset),publicAsset),undefined,Date.now,runtimeQuery,runtimeQuery));
import { SharedRateLimiter as BaseLimiter } from './shared-rate-limit.mjs';
export const SharedRateLimiter=withApprovals(BaseLimiter);
