// Points the mobile app at the already-live dev backend -- the exact same
// backend the patient web app, clinician console, and admin console all
// call. Nothing new is being stood up on AWS for this; mobile is just a
// fourth client against an API that already works.
//
// Values below (region, Cognito user pool, app client) were pulled live
// from the real deployed config at
// https://patient-dev.matildawellness.com/config.json on 2026-12-15 --
// the exact same pool/client the web app's own Login.tsx authenticates
// against. If that pool/client is ever rotated, update here too.

export const API_BASE_URL = 'https://patient-dev.matildawellness.com';

export const COGNITO_REGION = 'us-east-1';
export const COGNITO_USER_POOL_ID = 'us-east-1_LZ9itg2mo';
export const COGNITO_CLIENT_ID = '753jf2tutmrr1op02ve8s9h94c';

export const COGNITO_IDP_ENDPOINT = `https://cognito-idp.${COGNITO_REGION}.amazonaws.com/`;
