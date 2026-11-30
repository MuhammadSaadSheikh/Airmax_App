import { StatusBar } from 'react-native';
import { AppProviders } from '@/app/AppProviders';
import { AppNavigator } from '@/navigation';
import { PushNotifications } from '@/services/push/usePushNotifications';
import { colors } from '@/theme';

export default function App() {
  return (
    <AppProviders>
      <StatusBar
        barStyle="dark-content"
        backgroundColor={colors.background}
        translucent={false}
      />
      <AppNavigator />
      <PushNotifications />
    </AppProviders>
  );
}
