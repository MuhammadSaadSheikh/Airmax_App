import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  getInitialNotification,
  onMessage,
  onNotificationOpenedApp,
} from '@react-native-firebase/messaging';
import { navigationActions } from '@/navigation/navigationRef';
import { useAuthStore } from '@/store/auth.store';
import {
  forgetPushToken,
  pushMessaging,
  registerPushDevice,
  watchPushToken,
} from './pushDevice';

/**
 * Registers the device for push while someone is signed in, opens the
 * notifications screen when a push is tapped, and refreshes the app's
 * data when one arrives in the foreground (the OS only shows it in the background).
 */
export function usePushNotifications() {
  const status = useAuthStore(state => state.status);
  const role = useAuthStore(state => state.user?.role);
  const queryClient = useQueryClient();
  const wasSignedIn = useRef(false);

  useEffect(() => {
    if (status === 'anonymous' && wasSignedIn.current) {
      wasSignedIn.current = false;
      forgetPushToken();
    }
    if (status !== 'authenticated') return;
    wasSignedIn.current = true;

    registerPushDevice();
    const stopRefresh = watchPushToken();
    const messaging = pushMessaging();
    if (!messaging) return stopRefresh;

    // A push means server state changed (bill paid, service suspended...),
    // so every screen refetches rather than showing what it cached earlier.
    const refresh = () => queryClient.invalidateQueries();
    const open = () => {
      refresh();
      if (role === 'customer') navigationActions.openCustomerNotifications();
    };
    getInitialNotification(messaging)
      .then(message => message && open())
      .catch(() => undefined);
    const stopOpened = onNotificationOpenedApp(messaging, open);
    const stopMessage = onMessage(messaging, refresh);
    return () => {
      stopRefresh();
      stopOpened();
      stopMessage();
    };
  }, [status, role, queryClient]);
}

/** Mounted once inside the providers, beside the navigator. */
export function PushNotifications() {
  usePushNotifications();
  return null;
}
