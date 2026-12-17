// Push-notification registration -- mobile-only plumbing (2026-12-16,
// Darren's explicit scope call: just the registration side for now,
// not a full server-side send pipeline). Web has no native push at
// all (its Settings toggles are all email, sent via SES), so this is
// a genuinely new mobile capability, not a parity port.
//
// Requests permission, obtains this device's real Expo push token, and
// saves it against the authenticated patient via the new
// `POST /api/user/push-token` (healthcare-ai-main,
// 2026-12-16-add-expo-push-token-to-users.js). Nothing server-side
// reads this column yet -- no insight/reminder/alert is wired to
// actually SEND a push through it. That's real, separate follow-up
// work; this file's only job is making sure a real token is captured
// and stored, ready for whenever that trigger gets built.

import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { apiPost } from '../api/client';

export interface RegisterPushResult {
  status: 'registered' | 'denied' | 'error';
  message?: string;
}

export async function registerForPushNotifications(): Promise<RegisterPushResult> {
  try {
    const existing = await Notifications.getPermissionsAsync();
    let granted = existing.granted;
    if (!granted) {
      const requested = await Notifications.requestPermissionsAsync();
      granted = requested.granted;
    }
    if (!granted) {
      return { status: 'denied', message: 'Notification permission was not granted.' };
    }

    const projectId = Constants.expoConfig?.extra?.eas?.projectId;
    const tokenResponse = await Notifications.getExpoPushTokenAsync(
      projectId ? { projectId } : undefined,
    );
    await apiPost('/api/user/push-token', { expoPushToken: tokenResponse.data });
    return { status: 'registered' };
  } catch (err: any) {
    return { status: 'error', message: err?.message || 'Could not register for push notifications.' };
  }
}
