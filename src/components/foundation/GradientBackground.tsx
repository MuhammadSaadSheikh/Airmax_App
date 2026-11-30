import { StyleSheet, View, type ViewStyle } from 'react-native';
import LinearGradient, {
  type LinearGradientProps,
} from 'react-native-linear-gradient';
import { gradients } from '@/theme';

const RADIUS_KEYS = [
  'borderRadius',
  'borderTopLeftRadius',
  'borderTopRightRadius',
  'borderBottomLeftRadius',
  'borderBottomRightRadius',
] as const;

/**
 * A View painted with a gradient. Layout (padding, size, flex) belongs to the
 * plain View; the gradient is an absolutely filled layer behind the children.
 * react-native-linear-gradient laid its own children out wrongly on iOS's new
 * architecture (padding shifted them without shrinking their width, so card
 * content was clipped on the right).
 */
export function GradientBackground({
  colors = [...gradients.primary],
  start = { x: 0, y: 0 },
  end = { x: 1, y: 1 },
  locations,
  useAngle,
  angle,
  angleCenter,
  style,
  children,
  ...props
}: LinearGradientProps) {
  const flat = (StyleSheet.flatten(style) ?? {}) as ViewStyle;
  const corners = Object.fromEntries(
    RADIUS_KEYS.filter(key => flat[key] !== undefined).map(key => [
      key,
      flat[key],
    ]),
  );
  return (
    <View {...props} style={style}>
      <LinearGradient
        pointerEvents="none"
        colors={colors}
        start={start}
        end={end}
        locations={locations}
        useAngle={useAngle}
        angle={angle}
        angleCenter={angleCenter}
        style={[StyleSheet.absoluteFill, corners]}
      />
      {children}
    </View>
  );
}
