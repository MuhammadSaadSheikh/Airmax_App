import { StyleSheet, View } from 'react-native';
import { colors, radius, spacing, typography } from '@/theme';
import { AppText } from '@/components/foundation/AppText';

export type StatusTone = 'info' | 'success' | 'warning' | 'danger';

export function StatusBadge({
  label,
  tone = 'info',
  onAccent = false,
}: {
  label: string;
  tone?: StatusTone;
  /** On a blue gradient: white label on a frosted pill, tone kept in the dot. */
  onAccent?: boolean;
}) {
  const color =
    tone === 'success'
      ? colors.success
      : tone === 'warning'
        ? colors.warning
        : tone === 'danger'
          ? colors.danger
          : colors.primary;
  return (
    <View
      style={[
        styles.badge,
        onAccent
          ? {
              backgroundColor: colors.borderOnAccent,
              borderColor: colors.borderOnAccent,
            }
          : { backgroundColor: `${color}1A`, borderColor: `${color}55` },
      ]}
    >
      <View style={[styles.dot, { backgroundColor: color }]} />
      <AppText
        style={[styles.label, { color: onAccent ? colors.white : color }]}
      >
        {label.toUpperCase().replaceAll('_', ' ')}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.sm - 2,
    paddingHorizontal: spacing.sm + spacing.xxs,
    paddingVertical: spacing.xs + 1,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  dot: { width: 7, height: 7, borderRadius: radius.pill },
  label: {
    ...typography.small,
    fontFamily: typography.label.fontFamily,
    fontSize: 10,
  },
});
