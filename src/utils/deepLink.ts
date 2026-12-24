/**
 * Any web page or installed app can open a `cliffhanger://` link, so an incoming
 * URL is untrusted input and is checked before the router parses it.
 */

/** Longer than any link the app or its auth provider produces. */
const MAX_LINK_LENGTH = 4096;

const AUTH_CALLBACK = /^(?:cliffhanger:\/\/\/?|exps?:\/\/[^/?#]+\/--\/)auth-callback\/?(?:[?#]|$)/i;
const ANILIST_CALLBACK = /^(?:cliffhanger:\/\/\/?|exps?:\/\/[^/?#]+\/--\/)anilist-auth\/?(?:[?#]|$)/i;

/** Matches the route itself, not any URL that merely mentions it. */
export function isAuthCallbackUrl(url: string): boolean {
  return url.length <= MAX_LINK_LENGTH && AUTH_CALLBACK.test(url);
}

/**
 * Returns the path the router may parse, or null to stay on the current screen.
 *
 * Expo Router's query parser falls back to a very slow decoder when percent
 * encoding is malformed: a 3,000 character link of `%ff` froze it for over 20
 * seconds. Malformed links are therefore dropped here. Credentials in the
 * sign-in callbacks are also removed, because their own handlers read the
 * original URL and they must not end up in navigation state.
 */
export function safeSystemPath(path: string, initial: boolean): string | null {
  const fallback = initial ? '/' : null;
  if (path.length > MAX_LINK_LENGTH) return fallback;
  if (AUTH_CALLBACK.test(path)) return '/auth-callback';
  if (ANILIST_CALLBACK.test(path)) return fallback;
  try {
    decodeURIComponent(path);
    return path;
  } catch {
    return fallback;
  }
}
