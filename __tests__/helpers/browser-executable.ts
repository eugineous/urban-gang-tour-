import {existsSync} from 'node:fs';

// Explicit configuration is a request to run, not a reason to skip.
// If an explicitly supplied executable is missing or cannot launch, let
// Playwright raise its real error instead of hiding it or choosing a stale stub.
export function selectBrowserExecutable(
  env: NodeJS.ProcessEnv,
  exists: (path: string) => boolean = existsSync,
): string | undefined {
  for (const key of ['PLAYWRIGHT_CHROMIUM_PATH','UGT_CHROMIUM','CHROMIUM_PATH','CHROMIUM']) {
    const configured=env[key];
    if (configured?.trim()) return configured;
  }
  return exists('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined;
}

export const browserExecutable=selectBrowserExecutable(process.env);
// Existing optional tests may skip only when no explicit path or system
// Chromium is available. Mandatory tests retain unconditional launch.
export const browserAvailable=browserExecutable!==undefined;
