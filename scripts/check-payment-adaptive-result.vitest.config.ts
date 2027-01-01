import {defineConfig} from 'vitest/config';
import {resolve} from 'node:path';
// Optional isolated DOM regression: use a dev environment with happy-dom installed.
export default defineConfig({esbuild:{jsx:'automatic'},resolve:{alias:{'@':resolve(process.cwd())}},test:{include:['scripts/fixtures/payment-adaptive-result.test.ts'],maxWorkers:1,minWorkers:1}});
