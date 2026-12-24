import { mergeStreamingSources, streamingOptions } from '@/api/streaming';
import { buildMalXmlExport } from '@/features/data/importExport';
import { emptyEntry } from '@/data/models';
import { EMPTY_FILTERS, parseFilters } from '@/features/search/filters';
import { safeSystemPath } from '@/utils/deepLink';
import { isCronRequest } from '../supabase/functions/_shared/cronAuth';
import { sendPushes } from '../supabase/functions/_shared/push';
import { isQuietHours } from '../supabase/functions/_shared/quietHours';
import { cleanTasteEntry } from '../supabase/functions/_shared/recommendations';

jest.mock('@/data/supabase', () => ({ supabase: {}, supabaseConfigured: false }));

describe('incoming links', () => {
  it('drops malformed encoding that would freeze the router', () => {
    expect(safeSystemPath('cliffhanger://search?q=' + '%ff'.repeat(1000), false)).toBeNull();
    expect(safeSystemPath('cliffhanger://search?q=' + '%ff'.repeat(1000), true)).toBe('/');
    expect(safeSystemPath('cliffhanger://search?q=' + 'a'.repeat(5000), false)).toBeNull();
  });

  it('keeps credentials out of navigation state', () => {
    expect(safeSystemPath('cliffhanger://auth-callback?code=secret', false)).toBe('/auth-callback');
    expect(safeSystemPath('cliffhanger://anilist-auth#access_token=secret', false)).toBeNull();
  });

  it('leaves ordinary links alone', () => {
    const link = 'cliffhanger://search-results?q=%E9%80%B2%E6%92%83%20100%25';
    expect(safeSystemPath(link, false)).toBe(link);
  });

  it('ignores search filters of the wrong shape', () => {
    expect(parseFilters({ genres: null, sort: 5, studio: 'x', season: {}, yearFrom: '1' })).toEqual(EMPTY_FILTERS);
    expect(parseFilters(null)).toEqual(EMPTY_FILTERS);
    const real = { ...EMPTY_FILTERS, type: 'MANGA' as const, genres: ['Action'], studio: { id: 1, name: 'A' } };
    expect(parseFilters(JSON.parse(JSON.stringify(real)))).toEqual(real);
  });
});

describe('content from other services', () => {
  it('opens only web pages from streaming links', () => {
    const link = (url: string) => [{ id: 1, site: 'Netflix', type: 'STREAMING', url }] as never;
    expect(streamingOptions(link('intent://x#Intent;end'), 'US')).toEqual([]);
    expect(streamingOptions(link('https://netflix.com@evil.example/'), 'US')).toEqual([]);
    expect(streamingOptions(link('https://www.netflix.com/title/1'), 'US')).toHaveLength(1);
    expect(mergeStreamingSources([], [{ platform: 'netflix', name: 'Netflix', url: 'tel:1' }], 'US')).toEqual([]);
  });

  it('does not let notes inject XML into an export', () => {
    const entry = emptyEntry(1, {
      title: { romaji: 'A', english: null, native: null }, coverImage: null, bannerImage: null, totalEpisodes: 1,
      format: null, airingStatus: null, genres: [], averageScore: null,
    });
    const xml = buildMalXmlExport([{ ...entry, notes: ']]></my_comments><injected/>' }]);
    expect(xml).toContain('<![CDATA[]]]]><![CDATA[></my_comments><injected/>]]>');
  });
});

describe('scheduled functions with hostile account data', () => {
  it('survives malformed quiet hours', () => {
    for (const quiet of [{ start: 1, end: 2 }, { start: {}, end: [] }, 'x', 5, null, { start: '99:99', end: '1:00' }]) {
      expect(isQuietHours(quiet, 0, 0)).toBe(false);
    }
    expect(isQuietHours({ start: '22:00', end: '07:00' }, 0, 0)).toBe(true);
    expect(isQuietHours({ start: '22:00', end: '07:00' }, 720, 0)).toBe(false);
  });

  it('strips library fields that would break the shared catalogue query', () => {
    const entry = cleanTasteEntry(
      { status: 'WATCHING', snapshot: { genres: ['Action', {}, 5, 'x'.repeat(100)], title: 'bad' }, notes: 'x' }, 7,
    );
    expect(entry).toMatchObject({ anilistId: 7, snapshot: { genres: ['Action'], title: { english: null } } });
    expect(entry).not.toHaveProperty('notes');
    expect(cleanTasteEntry('text', 7)).toBeNull();
    expect(cleanTasteEntry({ status: {}, snapshot: {} }, 7)).toBeNull();
  });

  it('delivers to everyone else when one token makes Expo reject the batch', async () => {
    const send = jest.fn(async (_url: unknown, init?: RequestInit) => {
      const batch = JSON.parse(String(init?.body)) as Array<{ to: string }>;
      const mixed = batch.length > 1 && batch.some(({ to }) => to === 'foreign');
      return {
        ok: !mixed, status: mixed ? 400 : 200,
        json: async () => ({ data: batch.map(({ to }) => ({ status: to === 'foreign' ? 'error' : 'ok' })) }),
      } as Response;
    });
    const messages = Array.from({ length: 100 }, (_, index) => ({ to: index === 37 ? 'foreign' : 'user-' + index }));
    const tickets = await sendPushes(messages, undefined, send as unknown as typeof fetch);
    expect(tickets).toHaveLength(100);
    expect(tickets.map((ticket) => ticket?.status === 'ok')).toEqual(messages.map(({ to }) => to !== 'foreign'));
    expect(send.mock.calls.length).toBeLessThan(20);
  });

  it('reports an unanswered request as unconfirmed', async () => {
    const send = jest.fn().mockRejectedValue(new Error('timeout'));
    await expect(sendPushes([1, 2], undefined, send)).resolves.toEqual([null, null]);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('accepts only the exact cron secret', async () => {
    await expect(isCronRequest('Bearer right', 'right')).resolves.toBe(true);
    await expect(isCronRequest('Bearer wrong', 'right')).resolves.toBe(false);
    await expect(isCronRequest(null, 'right')).resolves.toBe(false);
    await expect(isCronRequest('Bearer undefined', undefined)).resolves.toBe(false);
  });
});
