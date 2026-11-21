import { readPushTickets } from '../supabase/functions/airing-notifications/pushTickets';

describe('Expo push tickets', () => {
  it('releases only rejected device claims in a mixed response', () => {
    expect(readPushTickets(['device-1', 'device-2'], [
      { status: 'ok', id: 'ticket-1' },
      { status: 'error', details: { error: 'MessageRateExceeded' } },
    ])).toEqual({ accepted: 1, rejected: ['device-2'], unconfirmed: 0 });
  });

  it('keeps claims for devices whose ticket could not be confirmed', () => {
    expect(readPushTickets(['device-1', 'device-2'], [{ status: 'error' }]))
      .toEqual({ accepted: 0, rejected: ['device-1'], unconfirmed: 1 });
  });
});
