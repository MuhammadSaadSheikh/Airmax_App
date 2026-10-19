import type { ViewStyle } from 'react-native';
import { colors } from './colors';

// boxShadow blurs evenly on every side (iOS and Android); elevation and
// shadowOffset only cast a shadow below the element.
export const shadows = {
  none: {},
  subtle: { boxShadow: '0px 2px 12px rgba(11, 27, 63, 0.07)' },
  card: { boxShadow: '0px 4px 22px rgba(11, 27, 63, 0.08)' },
  glow: {
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.28,
    shadowRadius: 20,
    elevation: 6,
  },
} satisfies Record<string, ViewStyle>;
