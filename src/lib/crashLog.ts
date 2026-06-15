// Crash visibility — React Native swallows uncaught JS errors in production (the app just exits with
// no message, which is exactly the "lâu lâu tự out" symptom). This installs a global handler that
// (1) logs the error to the device console immediately and (2) PERSISTS it so it survives the crash
// and can be surfaced on next launch. NOTE: native crashes and out-of-memory kills are NOT catchable
// from JS — those only show up in the device crash log or a tool like Sentry.

import { saveLastCrash } from '@/lib/storage';

// RN's global error hook. Typed minimally so we avoid `any` (it isn't in the ambient RN types here).
type ErrorHandler = (error: unknown, isFatal?: boolean) => void;
interface ErrorUtilsShape {
  getGlobalHandler?: () => ErrorHandler;
  setGlobalHandler: (handler: ErrorHandler) => void;
}

export interface CrashRecord {
  at: string;        // ISO timestamp of the crash
  message: string;
  stack?: string;
}

let installed = false;

export function installCrashLogger(): void {
  if (installed) return; // idempotent — safe if a fast-refresh re-runs the module
  installed = true;

  const eu = (globalThis as unknown as { ErrorUtils?: ErrorUtilsShape }).ErrorUtils;
  if (!eu) return;

  const prev = eu.getGlobalHandler?.();
  eu.setGlobalHandler((error, isFatal) => {
    const message = error instanceof Error ? error.message : String(error);
    const stack = error instanceof Error ? error.stack : undefined;
    // Synchronous to the log pipe → shows in Xcode device logs / Console.app / Metro even if the
    // async persist below doesn't flush before the process dies.
    console.error('[CRASH]', isFatal ? 'FATAL' : 'non-fatal', message, stack);
    void saveLastCrash({ at: new Date().toISOString(), message, stack });
    prev?.(error, isFatal); // keep RN's default behaviour (red box in dev, terminate in prod)
  });
}
