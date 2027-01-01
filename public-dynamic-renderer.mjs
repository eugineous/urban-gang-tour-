import app from './.open-next/worker.js';
import {createPublicDynamicRenderer} from './public-dynamic-renderer-routing.mjs';
export default createPublicDynamicRenderer(app);
