/** Expo returns one ticket per message, in the same order as the request. */
export function readPushTickets(ids: string[], data: unknown) {
  const tickets: Array<{ status?: string } | null> = Array.isArray(data) ? data : [];
  const rejected: string[] = [];
  let accepted = 0;
  let unconfirmed = 0;

  for (const [index, id] of ids.entries()) {
    const status = tickets[index]?.status;
    if (status === 'ok') accepted += 1;
    else if (status === 'error') rejected.push(id);
    else unconfirmed += 1;
  }

  return { accepted, rejected, unconfirmed };
}
