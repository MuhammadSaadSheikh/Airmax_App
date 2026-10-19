import type { PropsWithChildren } from 'react';
import {
  ScrollView,
  type ScrollViewProps,
  StyleSheet,
  useWindowDimensions,
  type ViewStyle,
} from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated';
import { animation, colors } from '@/theme';
import { getScreenMetrics } from '@/utils/responsive';

type AppScreenProps = PropsWithChildren<{
  scroll?: boolean;
  contentContainerStyle?: ViewStyle | ViewStyle[];
  keyboardShouldPersistTaps?: ScrollViewProps['keyboardShouldPersistTaps'];
}>;

export function AppScreen({
  children,
  scroll = true,
  contentContainerStyle,
  keyboardShouldPersistTaps = 'handled',
}: AppScreenProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const metrics = getScreenMetrics(width, insets.bottom);
  const responsiveStyle: ViewStyle = {
    width: '100%',
    maxWidth: metrics.maxWidth,
    alignSelf: 'center',
    paddingHorizontal: metrics.horizontalPadding,
    paddingBottom: metrics.bottomPadding,
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      {scroll ? (
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps={keyboardShouldPersistTaps}
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={[styles.content, responsiveStyle]}
        >
          {/* Screen styles (gap, padding) apply to the animated wrapper. */}
          <Animated.View
            entering={screenEntering}
            style={[styles.content, contentContainerStyle]}
          >
            {children}
          </Animated.View>
        </ScrollView>
      ) : (
        <Animated.View
          entering={screenEntering}
          style={[styles.content, responsiveStyle, contentContainerStyle]}
        >
          {children}
        </Animated.View>
      )}
    </SafeAreaView>
  );
}

// One gentle slide-up as each screen opens; skipped when the OS reduces motion.
const screenEntering = FadeInDown.duration(animation.duration.normal)
  .springify()
  .damping(animation.spring.gentle.damping)
  .reduceMotion(ReduceMotion.System);

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1 },
});
