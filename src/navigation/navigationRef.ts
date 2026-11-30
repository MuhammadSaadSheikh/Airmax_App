import { createNavigationContainerRef } from '@react-navigation/native';
import type { RootStackParamList } from './types';

export const navigationRef = createNavigationContainerRef<RootStackParamList>();

function reset(name: 'Auth' | 'Customer' | 'Admin') {
  if (!navigationRef.isReady()) return;
  navigationRef.resetRoot({ index: 0, routes: [{ name }] });
}

/** The root remounts on sign-in, so wait briefly for it to be ready. */
function openCustomerNotifications(attempt = 0) {
  if (navigationRef.isReady()) {
    navigationRef.navigate('Customer', { screen: 'Notifications' });
  } else if (attempt < 20) {
    setTimeout(() => openCustomerNotifications(attempt + 1), 250);
  }
}

export const navigationActions = {
  showAuth: () => reset('Auth'),
  openCustomerNotifications: () => openCustomerNotifications(),
};
