import { Children, isValidElement, type PropsWithChildren } from 'react';
import {
  ScrollView,
  type ScrollViewProps,
  StyleSheet,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated';
import { animation, colors } from '@/theme';
import { AppHeader } from './AppHeader';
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

  // A leading AppHeader stays pinned above the scrolling content, so the back
  // button and title are always reachable.
  const items = Children.toArray(children);
  const first = items[0];
  const header =
    isValidElement(first) && first.type === AppHeader ? first : null;
  const body = header ? items.slice(1) : items;
  const headerStyle: ViewStyle = {
    width: '100%',
    maxWidth: metrics.maxWidth,
    alignSelf: 'center',
    paddingHorizontal: metrics.horizontalPadding,
  };

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      {header ? <View style={headerStyle}>{header}</View> : null}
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
            {body}
          </Animated.View>
        </ScrollView>
      ) : (
        <Animated.View
          entering={screenEntering}
          style={[styles.content, responsiveStyle, contentContainerStyle]}
        >
          {body}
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
