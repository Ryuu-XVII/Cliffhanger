/** Live Supabase smoke test. Run with: npm run check:live */
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';

function env(name) {
  if (process.env[name]) return process.env[name];
  try {
    const line = readFileSync('.env', 'utf8').split(/\r?\n/).find((value) => value.startsWith(name + '='));
    return line?.slice(name.length + 1).trim().replace(/^['"]|['"]$/g, '');
  } catch { return undefined; }
}

const url = env('EXPO_PUBLIC_SUPABASE_URL') ?? env('VITE_SUPABASE_URL');
const key = env('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY') ?? env('VITE_SUPABASE_PUBLISHABLE_KEY');
if (!url || !key) throw new Error('Supabase environment variables are missing');
const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const results = [];
const record = (name, passed, detail = '') => { results.push({ passed }); console.log((passed ? 'PASS  ' : 'FAIL  ') + name + (detail ? ' -- ' + detail : '')); };
async function expectDenied(name, run) {
  const { error } = await run();
  record(name, Boolean(error), error?.message ?? 'write was allowed');
}

let uid;
let throwaway = false;
try {
  const email = env('LIVE_CHECK_EMAIL');
  const password = env('LIVE_CHECK_PASSWORD');
  const signedIn = email && password
    ? await supabase.auth.signInWithPassword({ email, password })
    : await supabase.auth.signUp({ email: `cliffhanger.livecheck.${Date.now()}@gmail.com`, password: 'Correct-horse-battery-42!' });
  if (signedIn.error) throw signedIn.error;
  if (!signedIn.data.user || !signedIn.data.session) throw new Error('Email signup requires email confirmation; disable confirmation for test accounts or use a verified test account');
  uid = signedIn.data.user.id;
  throwaway = !email;
  record('email account sign-up works', Boolean(uid), uid);
  const entry = { user_id: uid, anilist_id: 21, data: { anilistId: 21, status: 'WATCHING', progress: 3 }, updated_at: Date.now() };
  let result = await supabase.from('entries').upsert(entry);
  record('can write own entry', !result.error, result.error?.message);
  result = await supabase.from('entries').select('data').eq('user_id', uid).eq('anilist_id', 21).single();
  record('can read own entry', !result.error && result.data?.data?.progress === 3, result.error?.message);
  await expectDenied('rejects another user entry', () => supabase.from('entries').insert({ ...entry, user_id: '00000000-0000-0000-0000-000000000000', anilist_id: 22 }));
  await expectDenied('rejects client notification receipt', () => supabase.from('notification_receipts').insert({ id: 'client-test', user_id: uid, anilist_id: 21, episode: 1 }));
  if (throwaway) {
    // delete_my_account() takes no arguments - it reads the caller from the JWT
    // so there is no id to tamper with. Passing one made PostgREST fail to
    // resolve the function at all, so this check could never pass and the
    // throwaway account was never cleaned up.
    result = await supabase.rpc('delete_my_account');
    record('account deletion RPC works', !result.error, result.error?.message);
    uid = undefined;
  } else {
    record('account deletion RPC works', true, 'skipped for configured test account');
  }
} catch (error) {
  record('unexpected failure', false, error?.message ?? String(error));
} finally {
  if (uid && throwaway) await supabase.rpc('delete_my_account');
  await supabase.auth.signOut();
}
const failed = results.filter((result) => !result.passed).length;
console.log(`\n${results.length - failed}/${results.length} checks passed`);
process.exit(failed ? 1 : 0);
