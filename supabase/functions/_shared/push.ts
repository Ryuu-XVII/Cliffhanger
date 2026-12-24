export type PushTicket = { status?: string; details?: { error?: string } } | null;

const ENDPOINT = 'https://exp.host/--/api/v2/push/send';

/**
 * Sends up to 100 messages and returns one ticket per message, in order. A null
 * ticket means Expo may have received the message but never confirmed it.
 *
 * Expo rejects a whole request when a single token in it is unacceptable, for
 * example one that belongs to another Expo project. Accounts register their own
 * tokens, so one account could otherwise silence everyone sharing its batch. A
 * rejected batch is split until the bad token is on its own.
 */
export async function sendPushes(
  messages: unknown[],
  accessToken: string | undefined,
  send: typeof fetch = fetch,
): Promise<PushTicket[]> {
  if (messages.length === 0) return [];
  const all = (ticket: PushTicket): PushTicket[] => messages.map(() => ticket);
  try {
    const response = await send(ENDPOINT, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(accessToken ? { Authorization: 'Bearer ' + accessToken } : {}),
      },
      body: JSON.stringify(messages),
      signal: AbortSignal.timeout(15_000),
    });
    if ((response.status === 400 || response.status === 413) && messages.length > 1) {
      const middle = Math.ceil(messages.length / 2);
      return [
        ...await sendPushes(messages.slice(0, middle), accessToken, send),
        ...await sendPushes(messages.slice(middle), accessToken, send),
      ];
    }
    if (response.status === 429) return all({ status: 'error', details: { error: 'MessageRateExceeded' } });
    if (response.status >= 500) return all({ status: 'error', details: { error: 'ServerError' } });
    if (!response.ok) return all({ status: 'error', details: { error: 'RequestRejected' } });
    const payload = await response.json();
    const tickets: unknown = payload?.data;
    return messages.map((_, index) => (Array.isArray(tickets) ? tickets[index] ?? null : null));
  } catch {
    return all(null);
  }
}
