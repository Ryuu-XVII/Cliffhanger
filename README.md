# Cliffhanger

An anime tracker built to the spec in `../cliffhanger-spec.md`, with the visual
system from `../UI EXAMPLES/DESIGN.md` ("Obsidian Kinetic").

The differentiator is not the data. It is how fast you can log an episode and
how the app feels while you do it.

---

## Resolved decisions (§2)

| # | Decision | Resolved as |
|---|---|---|
| D-1 | Platform | Native mobile first |
| D-2 | Framework | React Native + Expo (SDK 57), TypeScript strict |
| D-3 | Accounts | All three: anonymous, app account, AniList linked |
| D-4 | Data source | AniList primary · AnimeSchedule for airing · Jikan for MAL scores |
| D-5 | Name | Cliffhanger (working title — trademark check still outstanding) |
| D-6 | Monetisation | Free, no ads |
| D-7 | 3D scope | Dimensional UI motion only |

---

## Running it

```bash
npm install
npx expo start
```

### Motion

`npm run motion:generate` regenerates the spring curves from Motion. Reanimated
plays them on the UI thread. The Android app requests a high refresh rate and
iOS enables ProMotion. Sustained 120 fps is measured on a 120 Hz device using
a release build.

The Cliffhanger logo, launcher icons, and splash mark are generated with
`npm run brand:generate` from the artwork in `scripts/generate-brand.mjs`.

The backend is **Supabase** (project `sturyqkojzjlxmnxmvud`, eu-west-1).
Copy `.env.example` to `.env` and fill in the two `EXPO_PUBLIC_SUPABASE_*`
values; the Google and AniList client ids are optional and their features
switch themselves off when absent.

Firebase is still in the picture for exactly one thing: `google-services.json`
is what lets Android register for FCM, which is how Expo delivers a push. It is
gitignored because it carries a project API key - restore it with
`npm run fetch:google-services`. Nothing else in the app touches Firebase.

**Expo Go is not a supported way to run this.** MMKV v4 is a Nitro module and
push notifications need a native build, and MMKV is not an optional cache here:
the device id, the library, settings and the sync queue all live in it, so
under Expo Go's in-memory fallback a guest gets a fresh empty library on every
cold start. Build a development client:

```bash
npx eas build --profile development --platform android
```

Authentication is live: email/password plus Google and Apple when their client
ids are set. There is no anonymous *account* - a signed-out user gets a
device-local `local-` uid whose library never leaves the device until they sign
in, at which point it is migrated and queued for upload in full.

```bash
npm run check:live    # signs in, exercises RLS, cleans up after itself
```

### Builds

The project is linked to EAS (`ryuuxviis-team/cliffhanger`) and the Android
credentials live on the Expo server.
For cloud Android builds, upload `google-services.json` as a secret file
named `GOOGLE_SERVICES_JSON` in the EAS development, preview and production
environments. Local builds use the file at the project root.

```bash
npx eas build --platform android --profile preview      # APK, sideloadable
npx eas build --platform android --profile production   # AAB, for the Play Store
```

**`.env` is gitignored, so EAS Build never receives it.** The
`EXPO_PUBLIC_SUPABASE_*` values are stored as EAS environment variables in the
production, preview and development environments instead. Change one in
`.env` and you must push it again, or the build silently ships without a
backend config and the app falls back to local-only:

```bash
grep -E "^EXPO_PUBLIC_[A-Z_]+=.+$" .env > .env.eas.tmp
npx eas env:push --environment production --environment preview   --environment development --path .env.eas.tmp --force
rm .env.eas.tmp
```

(The filter matters: `env:push` rejects empty values, and `.env` carries
empty placeholders for the Google and AniList client ids.)

### Backend

Everything server-side lives in `supabase/`:

```bash
# 1. schema.sql in the SQL editor (idempotent, re-runnable)
# 2. then each file in supabase/migrations/ in filename order
# 3. deploy the notification function
npx supabase functions deploy airing-notifications
# 4. set its CRON_SECRET, then run supabase/cron.sql to schedule it
```

`supabase/cron.sql` reads that same secret out of Supabase Vault to authenticate
its hourly request - see the header of that file for the one-time
`vault.create_secret` call. Both halves have to be set or the job is rejected
with a 401 and no push is ever delivered.

---

## Verified

- `npm run typecheck` — clean, strict mode, no `any` without a reason.
- `npm test` — 236 tests, 30 suites, all passing. Covers the API layer
  (timeouts, retries, 429 handling, cache tiers, rate limiting), the data
  transforms, the offline write queue, import/export round-trips including the
  JSON restore path, the §12 critical path (add → increment → complete → undo),
  request cancellation (a superseded search must cost neither a rate-limiter
  token nor a round trip), and `__tests__/regressions.test.ts`, which pins a set
  of bugs that all typechecked cleanly while still being wrong at runtime.
- `npm run check:live` — signs in against the real project, writes and reads its
  own row, confirms RLS rejects another user's entry and any client write to
  `notification_receipts`, then deletes its throwaway account.

**Not verified from here:**

- Nothing has run on a physical device. The §16 device checklist (Galaxy S25
  Ultra, a mid-range Android, cold start under 2s, screen-reader pass) is still
  yours to run; `npm run smoke:android` automates the crash/ANR half of it
  against an attached device, but its tap coordinates assume a 1344x2992 screen.
- The push pipeline end to end. It needs the FCM V1 service account uploaded to
  EAS (see RELEASE.md), a deployed edge function, `CRON_SECRET` set in both the
  function environment and Vault, and a real device registered in `devices`.

---

## Where things live

Feature-based, per §3.3 — not `/components`, `/hooks`, `/screens`.

```
app/                        Expo Router routes only; no logic
  (tabs)/                   Home, Library, Discover, Profile
  title/[id].tsx            Detail (F-02)
  entry/[id].tsx            Edit entry modal
  settings/                 index, notifications, data, account
src/
  api/                      The ONLY place a network call happens (§3.3)
    http.ts                 Timeout, backoff, 429, offline short-circuit
    rateLimiter.ts          Token bucket: 30/min AniList, 1/sec MAL
    cache.ts                §4.5.2 tiers, stale-on-failure degradation
    anilist/                Client, queries, types, service functions
    animeschedule/          Airing times, delays, streaming links
    jikan/                  MAL scores; never breaks a screen when it fails
    hooks.ts                TanStack Query hooks — the React-facing surface
  data/                     Models, transforms, Supabase, sync, auth
  stores/                   Zustand: library, settings, auth, toasts
  features/                 One folder per feature area
  ui/                       The design system (Obsidian Kinetic)
  theme/                    Tokens straight from DESIGN.md
supabase/                   schema.sql, migrations/, cron.sql, and the
                            airing-notifications edge function (§11)
```

## Data sources

| Service | Role | Auth | Notes |
|---|---|---|---|
| **AniList** | Catalogue, search, metadata, relations, recommendations | None for reads | Canonical id for everything (§4.6) |
| **AnimeSchedule.net** | Airing times, **delays and breaks**, streaming links | None (public endpoints) | Looked up by `?anilist-ids=`, never by title |
| **Jikan** | MAL community score and rank | None | Read-only MAL mirror, fallback only |

Filler-tracking APIs were deliberately skipped — none are reliable enough yet.

**Why AnimeSchedule earns its place:** AniList's `nextAiringEpisode` keeps
counting down to a slot even when nothing will air in it. Checked live while
building this, AniList said Re:Zero season 4 had episode 15 inbound;
AnimeSchedule reported `"Break"`, and One Piece `"Delayed"`. The detail
screen now demotes the countdown and leads with the delay.

Three traps that layer handles, all observed in real responses:
- A null datetime is the sentinel `0001-01-01T00:00:00Z`, not `null` — parsing
  it naively puts unaired shows in the year 1.
- `delayedTimetable` is sometimes absent entirely rather than an empty string.
- `episodes` can be `undefined` on long-runners like One Piece.

`/timetables` needs an OAuth token and returns 401 without one. A token in the
client bundle would break §3.3, so only the public endpoints are used; if the
full weekly timetable is ever wanted it belongs behind a Cloud Function, per
§4.5.1.

## Feature coverage

**Phase 1** — F-01 search (300ms debounce, filters, recents) · F-02 detail
(synopsis, tags, studio, relations, characters, MAL score) · F-03 six list
states · F-04 progress with auto-complete and undo · F-05 one-tap logging from
Home, library cards and rows · F-06 scoring in 10/100/5-star · F-07 library
with filter, sort, grid and list · F-08 seasonal browse with a correct season
stepper · F-09 discover shelves · F-10 offline library with a queued,
coalescing write log · F-11 title language applied everywhere including
notifications · F-12 three-screen skippable onboarding that never asks for an
account.

**Phase 2** — F-13 airing notifications (device scheduler that arms itself on
launch, on resume and whenever the watched set changes, plus the Cloud
Functions pipeline for push) · F-14 countdowns · F-16 notes · F-17 rewatch tracking · F-18 custom
lists · F-19 stats with charts · F-20 import from AniList and MAL XML ·
F-21 export as JSON and MAL XML · F-22 streaming availability merged from
AniList and AnimeSchedule, filtered to official licensors only.

Also carried in from Phase 3 where it cost nothing: F-26 recommendations
(AniList's own edges), F-28 OLED mode and accent themes, F-29 characters and
voice actors.

**F-25 manga** is a first-class type rather than just a model shape: Discover
carries trending and popular manga rails, the library filters by type so manga
does not have to share the six status tabs with anime, progress counts chapters
and volumes, and the stats screen counts chapters separately from episodes and
keeps them out of the watch-time estimate.

**Progressive disclosure.** The screens that carry a lot of controls fold the
occasional ones behind a named `Collapsible` row rather than laying everything
out at once: search kept fifteen filter sections permanently open, which made
finding a title by name a scroll past all of them. The active-filter pills still
show what is on, so folding hides chrome, never state.

**Quick actions.** Long-pressing any cover - a search result, a season tile, a
library card, the home roster - opens a sheet to file, move or remove it without
a trip through the detail screen. The gesture is published as an accessibility
action too, so it is reachable with a screen reader.

---

## Deviations from the spec — flagged, not silent (§0.5)

1. **React Native Skia is not installed.** §3.1 lists it for "shader effects,
   blur, custom card treatments". Blur is `expo-blur`, the card treatments are
   Reanimated transforms, and the stats charts are plain `react-native-svg`.
   Nothing left needed a Skia canvas, and an unused native module works against
   the sub-2-second cold start in §12. Add it back the moment a real shader
   surface exists.

2. **The shared-element transition is hand-built.** §9 asks for a shared-element
   transition from the library card cover to the detail hero. Reanimated 4 (the
   version Expo SDK 57 ships) removed `sharedTransitionTag`, and it has no
   replacement on the new architecture. `src/features/title/hero.tsx` measures
   the card's cover rect in window space before navigating and springs a hero
   overlay from that rect to the destination. Same read, no dead API.

3. **F-15 home screen widgets are not built.** WidgetKit and Android App Widgets
   need native target code, an Xcode/Android Studio build, and a device to
   verify on — none of which can be done or checked from here. Everything the
   widget would read (currently-watching entries, progress, the increment
   action) is already in the store layer behind a stable interface.

4. **F-23 two-way sync with AniList is built; F-24 is not.** Every queue drain
   mirrors the local edit outward (`mirrorToAniList` in `src/data/sync.ts`), and
   the conflict strategy is last-write-wins with a visible warning. A mirror
   failure is swallowed on purpose: the write against our own backend already
   succeeded, and rethrowing would replay it forever whenever AniList is rate
   limited. F-24 (importing someone else's public list) was not built.

5. **There is no shared `animeCache` (§8).** The per-device MMKV cache plus the
   rate limiter already keep a session well under the §12 call budget, and a
   shared cache table would be a second source of truth for data AniList already
   serves. If it is ever wanted it belongs behind an edge function, not a
   client-readable table.

6. **Days-watched in stats is an estimate.** AniList does not publish a runtime
   for every entry, so it assumes 24 minutes an episode and 105 for a film. The
   screen says so rather than presenting it as fact.

---

## Things the spec asked for that are easy to break later

- **Never key anything off a title string** (§4.6). `anilistId` is the document
  id, the cache key and the notification idempotency key. The MAL XML importer
  resolves every row to an AniList id before writing and reports what it could
  not resolve rather than guessing.
- **A linked account is optional and must stay optional** (§5). AniList browse
  queries are public; the token rides along only so reads honour the account's
  own preferences. A rejected token is therefore dropped and the call retried
  anonymously - never allowed to fail a request that did not need it. Attaching
  credentials to a public query without that fallback took the whole catalogue
  down once already.
- **Colour pairs are checked, not asserted** (§10). `__tests__/contrast.test.ts`
  computes WCAG contrast for every foreground/background the app renders, across
  both themes and all four accents. A new accent that forgets `onPrimaryContainer`
  fails there rather than shipping a chip with another theme's label colour.
- **Every animation needs a reduced-motion path** (§9). `useReducedMotion()`
  reads both the OS setting and the in-app override; every animated component
  branches on it. New motion must too.
- **The +1 is never on the network's critical path** (F-05). Increment writes to
  the store synchronously, persists locally, and queues a sync. Anything that
  makes it `await` has broken the app's whole premise.
- **Notification titles use the user's title language** (§4.6). Both the device
  scheduler and the edge function resolve titles the same way. A named
  competitor ships this bug; do not inherit it.
- **Only one side may announce an episode** (§11, §15). The device schedules the
  next seven days itself and publishes that horizon to its `devices` row;
  the edge function skips anything already covered. Change one side's window and
  you have to change the other, or users get told twice - which §15 names as the
  top uninstall risk.
- **A guest's writes are never queued** (§5). There is no account to push them
  to, so queueing them only produces a pending badge that can never clear.
  Signing in migrates the library *and* calls `queueFullResync`; drop that call
  and everything logged before signup silently never reaches the backend.
- **Export must keep working** (F-21). Users must be able to leave with their
  data, and come back with it - `importFromJson` reads the app's own export
  back. Both directions are tested; keep it that way.
- **Every field goes through `ui/Input`, every label through `ui/Text`** (§10).
  Both read their size from the theme, which is what applies the OS font scale.
  A `TextInput` with its own `fontSize` silently opts that field out of dynamic
  type, which is how the app ended up scaling everything except the parts you
  type into.
- **A search must not cost a request per keystroke** (§4.1). The query function
  consumes TanStack Query's `AbortSignal`, the AniList client forwards it, and
  the rate limiter drops an aborted waiter without spending a token. Break any
  link in that chain and a twelve-letter title goes back to spending the whole
  minute's AniList budget by itself. `__tests__/searchRateLimit.test.ts` drives
  the real `searchMedia` and mocks nothing below `fetch`, so it fails if the
  signal stops being forwarded anywhere along the way.
