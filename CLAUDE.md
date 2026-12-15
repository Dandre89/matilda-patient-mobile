# Project Notes for Claude

Working notes carried across sessions for this repo. Keep this short -- it's a backlog, not documentation.

## New repo, 2026-12-15: scaffolded, real Cognito login, real authenticated home screen

Darren's direction: build the iOS patient app via React Native + Expo
(decided after a head-to-head comparison against native Swift and
Flutter -- RN won because the team already knows React/TypeScript, it
gets Android "down the line" largely for free, and it minimizes how
often a Mac/EC2-Mac-instance is actually needed, since Expo's own EAS
cloud build service compiles and submits iOS builds without requiring a
locally-owned Mac at all -- see the full reasoning in `healthcare-ai-main`'s
own CLAUDE.md, same date, under the mobile-planning thread).

**Where this repo lives, and why it's NOT in OneDrive like the other
three**: every other MATILDA repo sits inside Darren's OneDrive-synced
`MATILDA` folder tree. This one deliberately doesn't -- `C:\MatildaMobile\
matilda-patient-mobile`, a plain local folder outside OneDrive sync
entirely. Confirmed live, not guessed: a first attempt to scaffold
directly inside the OneDrive `MATILDA` folder failed mid-`npm install`
with `EACCES: permission denied, rename ...` -- OneDrive's real-time sync
actively fights Node's install-time temp-file-rename pattern on
`node_modules`, a well-known bad combination for any Node project kept
in a OneDrive-synced folder. Since this repo (unlike the three web
consoles) needs frequent native `npx expo start` runs directly on
Windows -- not just occasional edits + a Docker rebuild -- that friction
would have been a recurring, worsening problem rather than a one-time
annoyance. **This does NOT reduce backup safety** -- the real redundancy
for every repo in this project was always the two GitHub remotes
(`origin` + `peterorigin`), never OneDrive; OneDrive sync was always just
incidental local convenience for the other three repos, not a backup
mechanism. Confirmed this reasoning with Darren directly after he raised
the concern.

**Built so far, this session:**
- Scaffolded via `npx create-expo-app@latest matilda-patient-mobile
  --template default` (SDK 58, TypeScript, Expo Router with the native
  tabs starter). The actual `npm install` had to run in a scratch
  directory on the device-bridge VM first (`~/mobile-scaffold/`, NOT a
  connected/synced folder) -- copying node_modules (500+ packages,
  thousands of files) directly into a Windows-connected folder through
  the device bridge was too slow to finish even with the tool's max
  timeout. Source files (excluding `node_modules`/`.git`) are rsync'd
  between the scratch copy (used here for fast `tsc --noEmit` checks,
  since it has a full `node_modules`) and the real `C:\MatildaMobile\...`
  working copy after every change -- the scratch copy is a verification
  tool, not the source of truth; `C:\MatildaMobile\...` is.
- `src/api/config.ts` -- points the app at the already-live `patient-dev`
  backend and the real Cognito pool/client (`us-east-1_LZ9itg2mo` /
  `753jf2tutmrr1op02ve8s9h94c`), pulled live from
  `https://patient-dev.matildawellness.com/config.json` on 2026-12-15 --
  the exact same pool the web app authenticates against. If that pool/
  client is ever rotated, update here too.
- `src/api/auth.ts` -- direct, unauthenticated `InitiateAuth`/
  `USER_PASSWORD_AUTH` calls against Cognito's regional identity-provider
  endpoint, the exact same approach `front-end/src/components/Login/
  Login.tsx` in `healthcare-ai-main` already uses and already explains in
  detail (its own extensive comment history is worth reading before
  touching this file) -- no AWS SDK needed, just `fetch`, fully portable
  from web to React Native with zero new native dependency. Tokens are
  stored in `expo-secure-store` (the OS keychain/keystore), not
  AsyncStorage -- these are real credentials. ID-token JWT-claim decoding
  uses a small hand-written base64 decoder (not `atob`/`Buffer`) so it
  works identically across every RN/Hermes version with no polyfill
  dependency. **Deliberately out of v1 scope**: MFA code entry (the login
  function returns an `mfa_required` status with a session token so this
  can be added later without touching the core flow), forgot-password,
  and refresh-token-based silent renewal (a session just expires today
  and asks the user to sign in again -- the simplest safe behavior, not a
  gap anyone's hit yet).
- `src/api/client.ts` -- shared authenticated `fetch` wrapper
  (`apiGet`/`apiPost`/`apiFetch`), attaches the stored access token as a
  Bearer header, talks to the exact same backend every other MATILDA
  client already calls. Same pattern as the web app's `api-wrapper.ts`.
- `src/context/AuthContext.tsx` -- app-wide auth state (`isAuthenticated`,
  `isLoading`, `claims`, `signIn`, `signOut`), checks SecureStore once on
  launch for a still-valid session.
- `src/components/login-screen.tsx` + `src/app/_layout.tsx` -- a real,
  working login screen (plain email/password against the live Cognito
  pool), and the root layout now gates between it and the main app based
  on live auth state (`Gate` component inside `_layout.tsx`).
- `src/app/index.tsx` -- replaced the default Expo demo content with a
  **real authenticated screen**: calls `GET /api/user/active` with the
  stored token and shows the signed-in patient's actual name/email, plus
  a working sign-out button. This is the actual proof-of-concept
  milestone -- not just that the login form renders, but that the full
  sign-in -> authenticated API call -> real backend data loop works end
  to end against the live AWS deployment.
- `src/components/app-tabs.tsx` simplified to a single real "Home" tab --
  the default template's second "Explore" tab was unmodified demo
  content with nothing real behind it, and leaving it next to the real
  Home screen would read as unfinished. Add tabs back as real screens
  (Chat, Log, Account, etc.) get built -- `src/app/explore.tsx` is still
  there, just not wired to a tab trigger right now.
- `app.json` -- renamed the display name to "MATILDA", set
  `bundleIdentifier`/`package` to `com.activatedmobilesolutions.matilda`
  (iOS and Android both, so Android needs no re-decision when it's
  picked up later), and recolored the splash screen background from
  Expo's default blue to the brand's navy (`#0a1826`). **No real icon/
  logo asset swapped in yet** -- still the default Expo icon/splash
  images; the real MATILDA logo exists at
  `healthcare-ai-main/front-end/src/assets/matilda-logo.png` but hasn't
  been checked for resolution/copied in yet. Quick follow-up, not
  blocking.
- `eas.json` -- added development/preview/production build profiles,
  ready to use once an Expo account is linked (`eas login`/`eas init`,
  needs Darren's own credentials, not done yet).
- `src/constants/theme.ts` -- light/dark color tokens replaced with
  MATILDA's real navy/teal brand palette (same values used across the
  patient web app's Ocean theme, the clinician console, and the admin
  console), kept in the same shape the Expo starter already used so
  `ThemeProvider`/`useColorScheme` keep working unchanged.

**Verified so far**: `npx tsc --noEmit` clean (checked in the scratch
copy, which has a full `node_modules` -- the two pre-existing errors it
reports, `animated-icon.web.tsx`'s CSS-module import and `global.css`'s
side-effect import, are both from the unmodified default template's
web-only files and unrelated to anything built here; neither affects an
iOS/Android build). **Not yet run live** -- `npm install` hadn't finished
on Darren's actual machine as of this entry (first attempt failed
outright: plain Windows Command Prompt had no Node.js/npm on PATH at
all, separate from whatever Node runs inside Docker containers -- fixed
by having him run `winget install OpenJS.NodeJS.LTS` and reopen the
terminal). Once `npm install` completes for real,
`npx expo start` + Expo Go on his phone is the next real test -- should
show the real login screen, and a real signed-in Home screen on success.

## Standing conventions for this repo (read before making changes)

- **Working copy lives at `C:\MatildaMobile\matilda-patient-mobile` on
  Darren's machine -- NOT inside any OneDrive-connected folder.** Don't
  move it back into OneDrive to "match" the other three repos; that
  reintroduces the exact `npm install` failure documented above. If
  Claude's device-bridge session needs to touch this repo and
  `C:\MatildaMobile` isn't yet a connected folder in that session, call
  `device_request_folder_access` for it directly -- it's fine to request
  a folder outside the three standard OneDrive-connected ones.
- **`node_modules` never goes through the device bridge.** It's too slow
  (thousands of small files) and Windows-connected-folder writes are
  already documented as slow for bulk operations. Any change to
  `package.json` needs `npm install` run by Darren himself, natively, in
  his own Command Prompt -- same as the initial setup above.
- **Dual-remote backup applies here too, same as every other repo**:
  push every real commit to both `origin` (Darren's own GitHub,
  `matilda-patient-mobile`) and `peterorigin` (`myoolala/matilda`, on its
  own branch -- e.g. `mobile-app`, matching the pattern `clinician-ui`
  already uses on that same remote for a different app sharing one
  upstream repo). Not yet actually pushed anywhere as of this entry --
  `origin` doesn't exist on GitHub yet, waiting on Darren to create it.
- **A fast local `tsc --noEmit` check exists via the scratch copy**
  (`~/mobile-scaffold/matilda-patient-mobile` on the device-bridge VM,
  which keeps a full `node_modules` install) -- `rsync -a --exclude
  node_modules --exclude .git` the real working copy's source files over
  before running `npx tsc --noEmit` there. Keep doing this for every
  change until Darren's own `npm install` on `C:\MatildaMobile\...`
  finishes, at which point typechecking can happen directly on his
  machine instead and the scratch copy becomes optional.
