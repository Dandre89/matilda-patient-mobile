# MATILDA (patient mobile app)

React Native app for iOS (and eventually Android), built with Expo. The
patient-facing companion to the MATILDA web app -- same backend, same
Cognito accounts, same data.

## Setup

This repo lives outside OneDrive on purpose -- see `CLAUDE.md` for why.
Working copy: `C:\MatildaMobile\matilda-patient-mobile`.

```bash
npm install
```

## Running it

```bash
npx expo start
```

Scan the QR code with the **Expo Go** app (free, App Store) on your
iPhone. If it hangs on "Opening project..." your phone and PC likely
can't reach each other on the local network -- use tunnel mode instead:

```bash
npx expo start --tunnel
```

## What's real right now

- Sign in with your actual MATILDA patient account (same Cognito pool
  the web app uses)
- Home screen pulls your real profile from the live backend

See `CLAUDE.md` for the full build log, architecture decisions, and
what's still ahead.
