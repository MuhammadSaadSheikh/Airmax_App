import { PermissionsAndroid, Platform } from 'react-native';
import { getApps } from '@react-native-firebase/app';
import {
  AuthorizationStatus,
  deleteToken,
  getMessaging,
  getToken,
  onTokenRefresh,
  requestPermission,
} from '@react-native-firebase/messaging';
import { environment } from '@/config/environment';
import { apiRequest } from '@/services/api/client';

type Messaging = ReturnType<typeof getMessaging>;

let registeredToken: string | null = null;

/**
 * Null when push is unavailable: mock mode, or a build without the Firebase
 * config files (google-services.json / GoogleService-Info.plist).
 */
export function pushMessaging(): Messaging | null {
  if (environment.useMockApi) return null;
  try {
    return getApps().length ? getMessaging() : null;
  } catch {
    return null;
  }
}

async function permitted(messaging: Messaging) {
  if (Platform.OS === 'android') {
    if (Number(Platform.Version) < 33) return true;
    const result = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
    );
    return result === PermissionsAndroid.RESULTS.GRANTED;
  }
  const status = await requestPermission(messaging);
  return (
    status === AuthorizationStatus.AUTHORIZED ||
    status === AuthorizationStatus.PROVISIONAL
  );
}

async function sendToken(token: string) {
  await apiRequest<void>('/notifications/devices', {
    method: 'POST',
    body: JSON.stringify({
      token,
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
    }),
  });
  registeredToken = token;
}

/**
 * Asks for permission and registers this install with the API. Best effort:
 * push failing must never block sign-in, so every error resolves to null.
 */
export async function registerPushDevice(): Promise<string | null> {
  const messaging = pushMessaging();
  if (!messaging) return null;
  try {
    if (!(await permitted(messaging))) return null;
    const token = await getToken(messaging);
    await sendToken(token);
    return token;
  } catch {
    return null;
  }
}

/** FCM rotates tokens; keep the API pointing at the current one. */
export function watchPushToken(): () => void {
  const messaging = pushMessaging();
  if (!messaging) return () => undefined;
  return onTokenRefresh(messaging, token => {
    sendToken(token).catch(() => undefined);
  });
}

/** Call before the session is cleared, while the access token still works. */
export async function unregisterPushDevice(): Promise<void> {
  const token = registeredToken;
  registeredToken = null;
  if (!token) return;
  await Promise.race([
    apiRequest<void>(`/notifications/devices/${encodeURIComponent(token)}`, {
      method: 'DELETE',
    }),
    new Promise<void>(resolve => setTimeout(resolve, 3000)),
  ]).catch(() => undefined);
}

/**
 * Invalidates this install's token on the device itself, so even when the
 * session ended without reaching the API (expiry, offline logout) the API's
 * next push gets UNREGISTERED and drops the device.
 */
export async function forgetPushToken(): Promise<void> {
  registeredToken = null;
  const messaging = pushMessaging();
  if (messaging) await deleteToken(messaging).catch(() => undefined);
}
