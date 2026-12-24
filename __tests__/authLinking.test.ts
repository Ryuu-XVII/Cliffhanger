import { applyAuthUrl } from '@/data/auth';

/**
 * signUpWithEmail() creates the account and Supabase mails a link, and the app
 * has to turn that link into a session when it is tapped. Any web page can open
 * the same kind of link, so it must also refuse one the user did not ask for.
 */

const mockExchange = jest.fn();
const mockSetSession = jest.fn();

jest.mock('@/data/supabase', () => ({
  supabase: {
    auth: {
      exchangeCodeForSession: (code: string) => mockExchange(code),
      setSession: (tokens: unknown) => mockSetSession(tokens),
    },
  },
}));

describe('applyAuthUrl', () => {
  beforeEach(() => {
    mockSetSession.mockReset();
    mockExchange.mockReset().mockResolvedValue({ data: { redirectType: null }, error: null });
  });

  it('exchanges the code from an email or OAuth link', async () => {
    await expect(applyAuthUrl('cliffhanger://auth-callback?code=abc123')).resolves.toBe('signed-in');
    expect(mockExchange).toHaveBeenCalledWith('abc123');
  });

  it('refuses a link that carries a ready-made session', async () => {
    await expect(
      applyAuthUrl('cliffhanger://auth-callback#access_token=attacker&refresh_token=attacker&type=signup'),
    ).resolves.toBe('none');
    expect(mockSetSession).not.toHaveBeenCalled();
    expect(mockExchange).not.toHaveBeenCalled();
  });

  it('ignores codes on any other route', async () => {
    await expect(applyAuthUrl('cliffhanger://title/1?next=auth-callback&code=a')).resolves.toBe('none');
    await expect(applyAuthUrl('https://evil.example/auth-callback?code=a')).resolves.toBe('none');
    expect(mockExchange).not.toHaveBeenCalled();
  });

  it('takes the recovery state from the exchange, not from the link', async () => {
    mockExchange.mockResolvedValueOnce({ data: { redirectType: 'recovery' }, error: null });
    await expect(applyAuthUrl('cliffhanger://auth-callback?code=reset')).resolves.toBe('recovery');
    await expect(applyAuthUrl('cliffhanger://auth-callback?type=recovery&code=plain')).resolves.toBe('signed-in');
  });

  it('exchanges a code once when two listeners receive the same redirect', async () => {
    const url = 'cliffhanger://auth-callback?code=shared';
    await expect(Promise.all([applyAuthUrl(url), applyAuthUrl(url)])).resolves.toEqual(['signed-in', 'signed-in']);
    expect(mockExchange).toHaveBeenCalledTimes(1);
  });

  it('throws when Supabase rejects the code, rather than reporting success', async () => {
    mockExchange.mockResolvedValueOnce({ data: null, error: { message: 'invalid grant' } });
    await expect(applyAuthUrl('cliffhanger://auth-callback?code=expired')).rejects.toMatchObject({
      message: 'invalid grant',
    });
  });
});
