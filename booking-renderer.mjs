import app from './.open-next/worker.js';
import {createBookingRenderer} from './booking-renderer-routing.mjs';
export default createBookingRenderer(app);
