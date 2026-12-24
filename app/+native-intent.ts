import { safeSystemPath } from '@/utils/deepLink';

/** Runs before Expo Router parses a link that another app or web page opened. */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  return safeSystemPath(path, initial);
}
