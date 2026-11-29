import 'react-native-gesture-handler';
import { AppRegistry } from 'react-native';
import { getApps } from '@react-native-firebase/app';
import {
  getMessaging,
  setBackgroundMessageHandler,
} from '@react-native-firebase/messaging';
import App from './App';

// The OS shows notification pushes itself while the app is in the background;
// the handler only has to exist (and be registered before the app mounts).
if (getApps().length) {
  setBackgroundMessageHandler(getMessaging(), async () => undefined);
}
import { name as appName } from './app.json';

AppRegistry.registerComponent(appName, () => App);
