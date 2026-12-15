// Native Cognito TOTP (device-authenticator) MFA -- AssociateSoftwareToken
// / VerifySoftwareToken / SetUserMFAPreference, called directly against
// the regional identity-provider endpoint. Ported from the web app's
// utils/cognitoMfa.ts: plain fetch, no AWS SDK, fully portable. Cognito
// stores the TOTP secret and enrollment state itself, so there's no
// mobile backend work needed here either.
//
// Same real prerequisite as web: the Cognito User Pool's own MFA setting
// has to be "Optional" or "Required" (AWS Console -> User pools -> Sign-in
// -> Multi-factor authentication) for SetUserMFAPreference to actually
// take -- a one-time AWS-console setting, not something this code can
// change.

import { COGNITO_IDP_ENDPOINT } from './config';

async function callIdp(target: string, body: Record<string, unknown>): Promise<any> {
  const response = await fetch(COGNITO_IDP_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-amz-json-1.1',
      'X-Amz-Target': `AWSCognitoIdentityProviderService.${target}`,
    },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || data.__type || `${target} failed`);
  }
  return data;
}

/** Step 1 of enrollment: asks Cognito for a fresh TOTP secret tied to
 *  this user's current session. */
export async function associateSoftwareToken(accessToken: string): Promise<string> {
  const data = await callIdp('AssociateSoftwareToken', { AccessToken: accessToken });
  return data.SecretCode as string;
}

/** Step 2: proves the user actually entered the secret by submitting one
 *  real code from their authenticator app. Does NOT yet make TOTP the
 *  active MFA method. */
export async function verifySoftwareToken(accessToken: string, code: string): Promise<'SUCCESS' | 'ERROR'> {
  const data = await callIdp('VerifySoftwareToken', { AccessToken: accessToken, UserCode: code });
  return data.Status as 'SUCCESS' | 'ERROR';
}

/** Step 3: actually turns TOTP on (or off) as this user's preferred MFA
 *  method. Disabling needs no code, same as web -- Cognito's own API
 *  doesn't offer a code-gated disable. */
export async function setTotpMfaPreference(accessToken: string, enabled: boolean): Promise<void> {
  await callIdp('SetUserMFAPreference', {
    AccessToken: accessToken,
    SoftwareTokenMfaSettings: { Enabled: enabled, PreferredMfa: enabled },
  });
}

/** Builds the standard otpauth:// URI an authenticator app's QR scanner
 *  expects -- same shape as web's own utils/cognitoMfa.ts#buildOtpAuthUri. */
export function buildOtpAuthUri(secret: string, accountEmail: string, issuer = 'MATILDA'): string {
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(accountEmail)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}`;
}
