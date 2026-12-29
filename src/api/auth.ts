// Direct, unauthenticated calls to Cognito's own regional identity-
// provider endpoint -- the exact same approach the patient web app's
// Login.tsx uses (see that file's own extensive comment history on why:
// Cognito's OAuth2 /oauth2/token endpoint has no "password" grant, but
// the native InitiateAuth action, reached here, supports
// USER_PASSWORD_AUTH directly). No AWS SDK needed, just fetch -- fully
// portable from the web app to React Native with no new dependency.
//
// Tokens are stored in expo-secure-store (the OS keychain/keystore),
// not AsyncStorage -- these are real auth credentials, not UI prefs.

import * as SecureStore from 'expo-secure-store';
import { API_BASE_URL, COGNITO_CLIENT_ID, COGNITO_IDP_ENDPOINT } from './config';

const KEY_ACCESS_TOKEN = 'matilda_access_token';
const KEY_ID_TOKEN = 'matilda_id_token';
const KEY_REFRESH_TOKEN = 'matilda_refresh_token';
const KEY_EXPIRES_AT = 'matilda_expires_at';

// In-memory access-token cache, 2026-12-15 (Darren's live report: the
// Dashboard's red "Unauthenticated" banner after a refocus-refetch, with
// everything else on the page loading fine). Root cause: getAccessToken()
// previously hit SecureStore (the OS keychain/keystore) independently on
// EVERY call with no caching at all -- and Dashboard's loadDashboard()
// fires 7 API calls at once via Promise.allSettled, each starting its own
// concurrent SecureStore read for the exact same token. Concurrent
// keychain reads can occasionally flake under load (one read returning
// null/throwing while the others around it succeed), which exactly
// matches the reported symptom: one request in the batch 401ing with
// "Unauthenticated" while its 6 siblings -- same token, same instant --
// all succeeded. cachedToken/inFlightRead collapse every concurrent call
// for the current token into exactly one real SecureStore read, shared
// by all of them -- the same outcome a web app gets for free by holding
// the token in memory/context instead of re-reading storage per request.
// Invalidated on every real token change (storeTokens/logout below) so a
// stale cached value can never survive a sign-out/sign-in.
let cachedToken: string | null | undefined;
let inFlightRead: Promise<string | null> | null = null;

function invalidateTokenCache() {
  cachedToken = undefined;
  inFlightRead = null;
}

export interface IdTokenClaims {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  [key: string]: unknown;
}

export interface LoginResult {
  status: 'success' | 'mfa_required' | 'challenge' | 'error';
  claims?: IdTokenClaims;
  mfaSession?: string;
  challengeName?: string;
  message?: string;
}

// Self-contained base64 decode (no atob/Buffer dependency, so it works
// the same on every RN/Hermes version without relying on a polyfill
// being present) -- used only to read the ID token's JWT payload.
const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function base64Decode(input: string): string {
  let output = '';
  let buffer = 0;
  let bits = 0;
  for (const char of input.replace(/[^A-Za-z0-9+/]/g, '')) {
    const value = BASE64_CHARS.indexOf(char);
    if (value === -1) continue;
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      output += String.fromCharCode((buffer >> bits) & 0xff);
    }
  }
  return output;
}

function decodeIdTokenClaims(idToken: string): IdTokenClaims {
  try {
    const payload = idToken.split('.')[1];
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const binary = base64Decode(base64);
    const json = decodeURIComponent(
      binary
        .split('')
        .map((c: string) => '%' + c.charCodeAt(0).toString(16).padStart(2, '0'))
        .join(''),
    );
    return JSON.parse(json);
  } catch {
    // Malformed/unexpected token shape -- fail soft to an empty profile
    // rather than blocking sign-in over a cosmetic field.
    return {};
  }
}

async function storeTokens(result: {
  AccessToken: string;
  IdToken: string;
  RefreshToken?: string;
  ExpiresIn: number;
}): Promise<IdTokenClaims> {
  const expiresAt = Math.floor(Date.now() / 1000) + result.ExpiresIn;
  await SecureStore.setItemAsync(KEY_ACCESS_TOKEN, result.AccessToken);
  await SecureStore.setItemAsync(KEY_ID_TOKEN, result.IdToken);
  if (result.RefreshToken) {
    await SecureStore.setItemAsync(KEY_REFRESH_TOKEN, result.RefreshToken);
  }
  await SecureStore.setItemAsync(KEY_EXPIRES_AT, String(expiresAt));
  invalidateTokenCache();
  return decodeIdTokenClaims(result.IdToken);
}

// Shared Cognito-response-to-LoginResult mapping -- both a plain
// InitiateAuth call (login, below) and a SOFTWARE_TOKEN_MFA challenge
// response (confirmMfaCode, below) can resolve to the same three
// shapes (real tokens, a further challenge Cognito might ask for, or a
// genuine error), so this is the one place that interprets a raw
// Cognito response instead of duplicating that logic per call site.
async function resolveAuthResponse(response: Response, data: any): Promise<LoginResult> {
  if (!response.ok) {
    // Cognito's errors come back as {__type, message} -- e.g.
    // NotAuthorizedException ("Incorrect username or password." / "Invalid
    // code received for user.").
    return { status: 'error', message: data.message || data.__type || 'Authentication failed' };
  }
  const result = data.AuthenticationResult;
  if (result?.AccessToken) {
    const claims = await storeTokens(result);
    return { status: 'success', claims };
  }
  if (data.ChallengeName === 'SOFTWARE_TOKEN_MFA') {
    return { status: 'mfa_required', mfaSession: data.Session };
  }
  if (data.ChallengeName) {
    return {
      status: 'challenge',
      challengeName: data.ChallengeName,
      message: `This account needs an extra step (${data.ChallengeName}) this app can't handle yet. Please contact support.`,
    };
  }
  return { status: 'error', message: 'Unexpected response from sign-in.' };
}

export async function login(email: string, password: string): Promise<LoginResult> {
  try {
    const response = await fetch(COGNITO_IDP_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-amz-json-1.1',
        'X-Amz-Target': 'AWSCognitoIdentityProviderService.InitiateAuth',
      },
      body: JSON.stringify({
        AuthFlow: 'USER_PASSWORD_AUTH',
        ClientId: COGNITO_CLIENT_ID,
        AuthParameters: { USERNAME: email, PASSWORD: password },
      }),
    });
    const data = await response.json();
    return resolveAuthResponse(response, data);
  } catch (err: any) {
    return { status: 'error', message: err?.message || 'Could not reach the sign-in service.' };
  }
}

// Second step of sign-in when login() above returns `mfa_required` --
// submits the device-authenticator code along with the session Cognito
// handed back. Mirrors the web app's own
// utils/cognitoMfa.ts#respondToSoftwareTokenMfaChallenge, just folded in
// here so it can reuse resolveAuthResponse/storeTokens directly.
export async function confirmMfaCode(email: string, session: string, code: string): Promise<LoginResult> {
  try {
    const response = await fetch(COGNITO_IDP_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-amz-json-1.1',
        'X-Amz-Target': 'AWSCognitoIdentityProviderService.RespondToAuthChallenge',
      },
      body: JSON.stringify({
        ChallengeName: 'SOFTWARE_TOKEN_MFA',
        ClientId: COGNITO_CLIENT_ID,
        Session: session,
        ChallengeResponses: { USERNAME: email, SOFTWARE_TOKEN_MFA_CODE: code },
      }),
    });
    const data = await response.json();
    return resolveAuthResponse(response, data);
  } catch (err: any) {
    return { status: 'error', message: err?.message || 'Could not reach the sign-in service.' };
  }
}

// Branded forgot-password flow, 2026-12-16 -- parity with web's
// Login.tsx (same direct, unauthenticated Cognito calls: ForgotPassword
// then ConfirmForgotPassword at the regional identity-provider endpoint,
// no backend involved, no hosted-UI redirect). Two steps: request a code
// by email, then submit that code + a new password.
export interface SimpleResult { status: 'success' | 'error'; message?: string }

export async function requestPasswordResetCode(email: string): Promise<SimpleResult> {
  try {
    const response = await fetch(COGNITO_IDP_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-amz-json-1.1',
        'X-Amz-Target': 'AWSCognitoIdentityProviderService.ForgotPassword',
      },
      body: JSON.stringify({ ClientId: COGNITO_CLIENT_ID, Username: email }),
    });
    const data = await response.json();
    if (!response.ok) {
      return { status: 'error', message: data.message || data.__type || "Could not send a reset code. Please check the email address and try again." };
    }
    return { status: 'success' };
  } catch (err: any) {
    return { status: 'error', message: err?.message || 'Could not reach the sign-in service.' };
  }
}

export async function confirmPasswordReset(email: string, code: string, newPassword: string): Promise<SimpleResult> {
  try {
    const response = await fetch(COGNITO_IDP_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-amz-json-1.1',
        'X-Amz-Target': 'AWSCognitoIdentityProviderService.ConfirmForgotPassword',
      },
      body: JSON.stringify({ ClientId: COGNITO_CLIENT_ID, Username: email, ConfirmationCode: code, Password: newPassword }),
    });
    if (!response.ok) {
      const data = await response.json();
      return { status: 'error', message: data.message || data.__type || "Could not reset the password. Please check the code and try again." };
    }
    // Best-effort branded confirmation email (2026-12-29) -- fires the
    // same backend route web's Login.tsx now calls after its own
    // ConfirmForgotPassword succeeds. Never blocks or fails this
    // function's own success result if it errors. Plain fetch, not the
    // shared apiPost helper in ./client -- client.ts itself imports
    // getAccessToken from this file, so importing apiPost here would be
    // a circular require; this route needs no auth header anyway.
    fetch(`${API_BASE_URL}/api/auth/password-changed-notification`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    }).catch(() => {});
    return { status: 'success' };
  } catch (err: any) {
    return { status: 'error', message: err?.message || 'Could not reach the sign-in service.' };
  }
}

// Checks a password against real Cognito without storing anything or
// changing the current session -- used by Account's "Reset Learning
// Progress" (a destructive action that re-verifies the password first,
// same as web's own AccountManagement.tsx#handleResetLearningProgress,
// which calls this exact same InitiateAuth check via
// utils/cognitoMfa.ts#verifyPassword). A correct password for an
// MFA-enabled account comes back as a challenge rather than a token
// pair -- the password itself still checked out, which is all this
// confirms, so either shape counts as success. Deliberately does NOT
// call storeTokens/resolveAuthResponse (the normal login() above) --
// this must never touch or rotate the actual signed-in session.
export async function verifyPassword(email: string, password: string): Promise<boolean> {
  let response: Response;
  let data: any;
  try {
    response = await fetch(COGNITO_IDP_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-amz-json-1.1',
        'X-Amz-Target': 'AWSCognitoIdentityProviderService.InitiateAuth',
      },
      body: JSON.stringify({
        AuthFlow: 'USER_PASSWORD_AUTH',
        ClientId: COGNITO_CLIENT_ID,
        AuthParameters: { USERNAME: email, PASSWORD: password },
      }),
    });
    data = await response.json();
  } catch (err: any) {
    throw new Error(err?.message || 'Could not reach the sign-in service.');
  }
  if (!response.ok) {
    if (data.__type === 'NotAuthorizedException' || String(data.message || '').includes('Incorrect username or password')) {
      return false;
    }
    throw new Error(data.message || data.__type || 'Could not verify password.');
  }
  return Boolean(data.AuthenticationResult?.AccessToken || data.ChallengeName);
}

// Real "change my password while logged in" (2026-12-22, pre-alpha
// account-workflow audit fix). This app previously had NO way to change
// a known password while signed in -- only forgot-password for a
// logged-OUT user. Cognito's own ChangePassword action is the direct,
// self-service equivalent of verifyPassword above: same AccessToken-
// authorized call, no backend involvement needed at all. Mirrors web's
// own utils/cognitoMfa.ts#changePassword exactly, just using this file's
// own plain-fetch-at-a-fixed-endpoint style instead of web's
// authority-parameterized callIdp helper (this app only ever talks to
// the one fixed COGNITO_IDP_ENDPOINT, so there's nothing to parameterize).
export async function changePassword(
  accessToken: string,
  previousPassword: string,
  proposedPassword: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const response = await fetch(COGNITO_IDP_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-amz-json-1.1',
        'X-Amz-Target': 'AWSCognitoIdentityProviderService.ChangePassword',
      },
      body: JSON.stringify({
        AccessToken: accessToken,
        PreviousPassword: previousPassword,
        ProposedPassword: proposedPassword,
      }),
    });
    if (!response.ok) {
      const data = await response.json();
      const msg = data.message || data.__type || '';
      if (data.__type === 'NotAuthorizedException' || msg.includes('Incorrect username or password')) {
        return { ok: false, error: 'Current password is incorrect.' };
      }
      if (data.__type === 'InvalidPasswordException' || msg.toLowerCase().includes('password did not conform')) {
        return { ok: false, error: 'That new password does not meet the password requirements.' };
      }
      return { ok: false, error: msg || 'Something went wrong changing your password.' };
    }
    return { ok: true };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Could not reach the sign-in service.' };
  }
}

export async function logout(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(KEY_ACCESS_TOKEN),
    SecureStore.deleteItemAsync(KEY_ID_TOKEN),
    SecureStore.deleteItemAsync(KEY_REFRESH_TOKEN),
    SecureStore.deleteItemAsync(KEY_EXPIRES_AT),
  ]);
  invalidateTokenCache();
}

export async function getAccessToken(): Promise<string | null> {
  if (cachedToken !== undefined) return cachedToken;
  if (!inFlightRead) {
    inFlightRead = SecureStore.getItemAsync(KEY_ACCESS_TOKEN)
      .then((t) => {
        cachedToken = t;
        inFlightRead = null;
        return t;
      })
      .catch((err) => {
        inFlightRead = null;
        throw err;
      });
  }
  return inFlightRead;
}

export async function isLoggedIn(): Promise<boolean> {
  const token = await SecureStore.getItemAsync(KEY_ACCESS_TOKEN);
  const expiresAt = await SecureStore.getItemAsync(KEY_EXPIRES_AT);
  if (!token || !expiresAt) return false;
  // Not yet handling silent refresh via the stored refresh token -- v1
  // scope is a plain session that expires and asks the user to sign in
  // again, matching the simplest safe behavior. Refresh-token exchange
  // is a small, separate addition for later once the core app works.
  return Date.now() / 1000 < Number(expiresAt);
}
