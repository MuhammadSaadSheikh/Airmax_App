import { PermissionsAndroid, Platform } from 'react-native';
import { getApps } from '@react-native-firebase/app';
import {
  deleteToken,
  getMessaging,
  getToken,
  onTokenRefresh,
} from '@react-native-firebase/messaging';
import { apiRequest } from '@/services/api/client';
import {
  forgetPushToken,
  registerPushDevice,
  unregisterPushDevice,
  watchPushToken,
} from '@/services/push/pushDevice';

jest.mock('@/config/environment', () => ({
  environment: { useMockApi: false },
}));
jest.mock('@/services/api/client', () => ({
  apiRequest: jest.fn(() => Promise.resolve(undefined)),
}));
jest.mock('@react-native-firebase/app', () => ({ getApps: jest.fn() }));

const TOKEN = 'fcm-token:APA91b-test_token';
const mockedApi = apiRequest as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  (getApps as jest.Mock).mockReturnValue([{ name: '[DEFAULT]' }]);
  (getMessaging as jest.Mock).mockReturnValue({});
  (getToken as jest.Mock).mockResolvedValue(TOKEN);
  (deleteToken as jest.Mock).mockResolvedValue(undefined);
  Object.defineProperty(Platform, 'OS', { value: 'android' });
  Object.defineProperty(Platform, 'Version', { value: 34 });
  jest
    .spyOn(PermissionsAndroid, 'request')
    .mockResolvedValue(PermissionsAndroid.RESULTS.GRANTED);
});

it('registers the install with the API once permission is granted', async () => {
  await expect(registerPushDevice()).resolves.toBe(TOKEN);
  expect(PermissionsAndroid.request).toHaveBeenCalledWith(
    PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
  );
  expect(mockedApi).toHaveBeenCalledWith('/notifications/devices', {
    method: 'POST',
    body: JSON.stringify({ token: TOKEN, platform: 'android' }),
  });
});

it('does nothing without permission or without Firebase config', async () => {
  (PermissionsAndroid.request as jest.Mock).mockResolvedValueOnce(
    PermissionsAndroid.RESULTS.DENIED,
  );
  await expect(registerPushDevice()).resolves.toBeNull();
  (getApps as jest.Mock).mockReturnValue([]);
  await expect(registerPushDevice()).resolves.toBeNull();
  expect(mockedApi).not.toHaveBeenCalled();
  expect(watchPushToken()).toEqual(expect.any(Function));
  expect(onTokenRefresh).not.toHaveBeenCalled();
});

it('never lets a push failure reach sign-in', async () => {
  mockedApi.mockRejectedValueOnce(new Error('offline'));
  await expect(registerPushDevice()).resolves.toBeNull();
});

it('re-registers a rotated token', async () => {
  watchPushToken();
  const listener = (onTokenRefresh as jest.Mock).mock.calls[0][1];
  listener('rotated-token-abcdefgh');
  expect(mockedApi).toHaveBeenCalledWith(
    '/notifications/devices',
    expect.objectContaining({
      body: JSON.stringify({
        token: 'rotated-token-abcdefgh',
        platform: 'android',
      }),
    }),
  );
});

it('logout removes the device from the API, and only once', async () => {
  await registerPushDevice();
  mockedApi.mockClear();
  await unregisterPushDevice();
  await unregisterPushDevice();
  expect(mockedApi).toHaveBeenCalledTimes(1);
  expect(mockedApi).toHaveBeenCalledWith(
    `/notifications/devices/${encodeURIComponent(TOKEN)}`,
    { method: 'DELETE' },
  );
});

it('a lost session invalidates the token on the device', async () => {
  await forgetPushToken();
  expect(deleteToken).toHaveBeenCalled();
});
