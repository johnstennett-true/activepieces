# Workr

Workr is our internal workflow engine, built on the open-source (MIT) Community Edition of Activepieces. Run it with `AP_EDITION=ce`.

## Branding

- Name, logo and primary color come from `defaultTheme` in `packages/server/api/src/app/flags/theme.ts`.
- Logo files live in `packages/web/public/workr/` (`logo.svg`, `full-logo.svg`/`.png`, `favicon.ico`). Swap them there to change the artwork.
- The browser tab title is `AP_TITLE` in `packages/web/vite.config.mts`.
- A platform row stores its logo and color when it is created, so an existing database keeps the old Activepieces artwork until those columns are updated. Fresh installs pick up Workr's defaults.
- Internal package names (`@activepieces/*`) are left alone on purpose, so upstream changes still merge cleanly.

## Firebase sign-in

When Firebase is configured, it is the only way to sign in: the password sign-in and sign-up endpoints answer `403 EMAIL_AUTH_DISABLED`, and the sign-in page shows "Continue with Google" plus a Firebase email/password form. With Firebase unset, the stock password login keeps working, so local development and tests still work.

| Env var | Required | Value |
| --- | --- | --- |
| `AP_FIREBASE_PROJECT_ID` | yes | Firebase project ID |
| `AP_FIREBASE_API_KEY` | yes | Web API key from the Firebase console (a public value) |
| `AP_FIREBASE_AUTH_DOMAIN` | no | Defaults to `<project-id>.firebaseapp.com` |

Firebase console setup:

1. Authentication → Sign-in method: enable **Google** and **Email/Password**.
2. Authentication → Settings → Authorized domains: add the host Workr is served from (for example `localhost` for development).

How it works:

1. The browser signs in with the Firebase JS SDK and receives a Firebase ID token. The SDK uses in-memory persistence, so no Firebase session is kept in the browser.
2. It posts the token to `POST /v1/authentication/firebase/sign-in`.
3. The server checks the token's RS256 signature against Google's published keys, along with its issuer, audience, expiry and `email_verified`. It then signs the user in through the same path as the other federated providers and returns a normal Workr session token.

The first account on a fresh install creates the platform. After that, new users must be invited, as with password sign-up, unless `AP_ALLOW_OPEN_SIGN_UP=true`. Email/password users must click the Firebase verification link before the server will accept them.
