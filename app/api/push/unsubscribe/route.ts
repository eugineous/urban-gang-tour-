import { unsubscribeHandler } from '../handlers';

export const dynamic = 'force-dynamic';

// Public role (anon), rate-limited. Contract documented in ../handlers.ts.
export function POST(req: Request) { return unsubscribeHandler(req); }
