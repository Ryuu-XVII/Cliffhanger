#!/usr/bin/env node
/**
 * Restores `google-services.json`, which is gitignored because it carries a
 * Firebase project API key.
 *
 * The file is required for FCM registration on Android: without it,
 * `getExpoPushTokenAsync` fails and the device never receives a push token, so
 * airing notifications silently never arrive. See app.json -> android.googleServicesFile.
 *
 * Requires an authenticated Firebase CLI (`firebase login`).
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, renameSync, rmdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, 'google-services.json');

const PROJECT = 'cliffhanger-anime-tracker';
const ANDROID_APP_ID = '1:105149376492:android:65f7a868388ad90e0e82c9';

function verifyConfig(file) {
  const config = JSON.parse(readFileSync(file, 'utf8'));
  const client = config.client?.find(({ client_info }) =>
    client_info?.android_client_info?.package_name === 'com.adnaan.cliffhanger');
  if (config.project_info?.project_id !== PROJECT ||
      String(config.project_info?.project_number) !== '105149376492' ||
      client?.client_info?.mobilesdk_app_id !== ANDROID_APP_ID ||
      !client?.api_key?.some(({ current_key }) => current_key)) {
    throw new Error('Firebase configuration does not match Cliffhanger Android.');
  }
}

if (existsSync(OUT) && !process.argv.includes('--force')) {
  try {
    verifyConfig(OUT);
    console.log('Production google-services.json is already present.');
    process.exit(0);
  } catch {
    console.error('Restore the production config with npm run fetch:google-services -- --force.');
    process.exit(1);
  }
}

const stagingDir = mkdtempSync(join(tmpdir(), 'cliffhanger-firebase-'));
const download = join(stagingDir, 'google-services.json');
try {
  if (process.platform === 'win32') {
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      '& firebase apps:sdkconfig ANDROID $env:CLIFFHANGER_FIREBASE_APP --project $env:CLIFFHANGER_FIREBASE_PROJECT --out $env:CLIFFHANGER_FIREBASE_OUTPUT --non-interactive; exit $LASTEXITCODE',
    ], { env: {
      ...process.env,
      CLIFFHANGER_FIREBASE_APP: ANDROID_APP_ID,
      CLIFFHANGER_FIREBASE_PROJECT: PROJECT,
      CLIFFHANGER_FIREBASE_OUTPUT: download,
    }, stdio: 'pipe' });
  } else {
    execFileSync('firebase', [
      'apps:sdkconfig', 'ANDROID', ANDROID_APP_ID, '--project', PROJECT, '--out', download, '--non-interactive',
    ], { stdio: 'pipe' });
  }
  verifyConfig(download);
  renameSync(download, OUT);
  console.log('\nWrote the verified production Firebase configuration.');
} catch {
  console.error(
    '\nCould not fetch the config. Check that the Firebase CLI is installed and that\n' +
      '`firebase login` has been run for the account owning ' + PROJECT + '.',
  );
  process.exitCode = 1;
} finally {
  if (existsSync(download)) rmSync(download);
  rmdirSync(stagingDir);
}
