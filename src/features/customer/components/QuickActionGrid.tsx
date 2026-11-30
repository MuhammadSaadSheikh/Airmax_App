import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInUp, ReduceMotion } from 'react-native-reanimated';
import { AppIcon, AppText, type AppIconName } from '@/components';
import {
  animation,
  colors,
  radius,
  shadows,
  spacing,
  typography,
} from '@/theme';
import { AnimatedPressable } from '@/utils/animations';

export interface QuickAction {
  id: string;
  label: string;
  icon: AppIconName;
  onPress: () => void;
}

// Each tile gets its own tint so actions are recognisable at a glance.
const TONES = [
  { tile: colors.tintBlue, icon: colors.primary },
  { tile: colors.tintAmber, icon: colors.warning },
  { tile: colors.tintPurple, icon: colors.purple },
  { tile: colors.tintGreen, icon: colors.success },
] as const;

function QuickActionGridComponent({ actions }: { actions: QuickAction[] }) {
  return (
    <View accessibilityRole="toolbar" style={styles.grid}>
      {actions.map((action, index) => {
        const tone = TONES[index % TONES.length]!;
        return (
          <Animated.View
            key={action.id}
            style={styles.cell}
            entering={FadeInUp.delay(index * animation.duration.instant)
              .springify()
              .reduceMotion(ReduceMotion.System)}
          >
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel={action.label}
              onPress={action.onPress}
              style={styles.action}
            >
              <View style={[styles.icon, { backgroundColor: tone.tile }]}>
                <AppIcon name={action.icon} color={tone.icon} size={24} />
              </View>
              <AppText numberOfLines={2} style={styles.label}>
                {action.label}
              </AppText>
            </AnimatedPressable>
          </Animated.View>
        );
      })}
    </View>
  );
}

export const QuickActionGrid = memo(QuickActionGridComponent);

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', gap: spacing.sm },
  cell: { flex: 1 },
  action: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    ...shadows.subtle,
  },
  icon: {
    width: spacing.huge + spacing.md,
    height: spacing.huge + spacing.md,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    ...typography.small,
    color: colors.text,
    fontFamily: typography.label.fontFamily,
    textAlign: 'center',
  },
});
