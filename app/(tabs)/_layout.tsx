import { Tabs } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { markNavigationReady } from '@/features/notifications/notifications';
import { haptics, spring, useReducedMotion } from '@/motion';
import { useTheme } from '@/theme/ThemeProvider';
import { Glyph, type GlyphName } from '@/ui/Icon';
import { setTabDirection, TAB_BAR_CONTENT, useTabBarHeight } from '@/ui/Screen';
import { Text } from '@/ui/Text';

/**
 * "Tab bar" in Figma: four labelled tabs across the full width. The active one
 * is ink with a filled icon; the rest are muted outlines.
 */
const TABS: ReadonlyArray<{ name: string; label: string; icon: GlyphName; fills: boolean; trick: Trick }> = [
  { name: 'index', label: 'Home', icon: 'home', fills: true, trick: 'hop' },
  // A filled compass would swallow its own needle, so it stays an outline.
  { name: 'discover', label: 'Discover', icon: 'compass', fills: false, trick: 'spin' },
  { name: 'library', label: 'Library', icon: 'bookmark', fills: true, trick: 'slam' },
  { name: 'profile', label: 'You', icon: 'user', fills: true, trick: 'nod' },
];

export default function TabsLayout() {
  /*
   * Reaching this layout is the app's own proof that a navigator is mounted and
   * that the entry redirect in app/index.tsx has already run. A notification
   * tapped from a cold start is opened here rather than during startup, where
   * the push had nothing to push onto - see markNavigationReady.
   */
  useEffect(() => {
    markNavigationReady();
  }, []);

  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      // Keep the native screen stationary. The shared Screen animates its content.
      screenOptions={{ headerShown: false, animation: 'none' }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.label }} />
      ))}
    </Tabs>
  );
}

type TabBarProps = {
  state: { index: number; routes: Array<{ key: string; name: string }> };
  navigation: {
    navigate: (name: string) => void;
    emit: (event: { type: 'tabPress'; target: string; canPreventDefault: true }) => {
      defaultPrevented: boolean;
    };
  };
};

function TabBar({ state, navigation }: TabBarProps) {
  const { colors } = useTheme();
  const height = useTabBarHeight();
  const { width } = useWindowDimensions();
  const current = TABS.findIndex((tab) => tab.name === state.routes[state.index]?.name);

  return (
    <View
      accessibilityRole="tablist"
      style={[styles.bar, { height, backgroundColor: colors.surfaceContainerLow }]}
    >
      <Slider position={current} width={width} />
      {TABS.map((tab, position) => {
        // Tabs render in the Figma order regardless of file-system order.
        const index = state.routes.findIndex((route) => route.name === tab.name);
        const route = state.routes[index];
        if (!route) return null;
        const focused = state.index === index;
        const tint = focused ? colors.onSurface : colors.onSurfaceVariant;
        return (
          <Pressable
            key={route.key}
            onPress={() => {
              const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
              if (event.defaultPrevented) return;
              if (!focused) {
                haptics.press();
                setTabDirection(current, position);
              }
              navigation.navigate(route.name);
            }}
            accessibilityRole="tab"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected: focused }}
            style={styles.item}
          >
            <TabIcon trick={tab.trick} focused={focused}>
              <Glyph name={tab.icon} size={24} color={tint} filled={focused && tab.fills} />
            </TabIcon>
            <Text variant="tab" colour={tint}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

type Trick = 'hop' | 'spin' | 'slam' | 'nod';

/** Each tab has its own small stunt when it is chosen. */
function TabIcon({ trick, focused, children }: { trick: Trick; focused: boolean; children: React.ReactNode }) {
  const reduced = useReducedMotion();
  const play = useSharedValue(0);
  const wasFocused = useRef(focused);
  useEffect(() => {
    if (focused && !wasFocused.current && !reduced) {
      play.value = 1;
      play.value = withSpring(0, trick === 'spin' ? spring.gentle : { damping: 7, stiffness: 190, mass: 0.7 });
    }
    wasFocused.current = focused;
  }, [focused, reduced, trick, play]);

  const animated = useAnimatedStyle(() => {
    const amount = play.value;
    if (trick === 'spin') return { transform: [{ rotate: `${-360 * amount}deg` }, { scale: 1 - amount * 0.3 }] };
    if (trick === 'slam') return { transform: [{ translateY: -22 * amount }, { scaleY: 1 + amount * 0.4 }] };
    if (trick === 'nod') return { transform: [{ rotate: `${26 * amount}deg` }, { scale: 1 + amount * 0.2 }] };
    return { transform: [{ translateY: -12 * amount }, { scale: 1 + amount * 0.25 }] };
  });
  return <Animated.View style={animated}>{children}</Animated.View>;
}

const SLIDER = 30;

/** The ink mark that runs along the top of the bar, stretching as it goes. */
function Slider({ position, width }: { position: number; width: number }) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const item = (width - 24) / TABS.length;
  const target = 12 + item * position + (item - SLIDER) / 2;
  const lead = useSharedValue(target);
  const trail = useSharedValue(target);
  useEffect(() => {
    if (reduced) {
      lead.value = target;
      trail.value = target;
      return;
    }
    lead.value = withSpring(target, { damping: 20, stiffness: 300, mass: 0.7 });
    trail.value = withSpring(target, { damping: 20, stiffness: 150, mass: 0.8 });
  }, [target, reduced, lead, trail]);
  const animated = useAnimatedStyle(() => {
    const stretch = Math.abs(lead.value - trail.value);
    return {
      transform: [{ translateX: (lead.value + trail.value) / 2 }, { scaleX: 1 + stretch / SLIDER }],
    };
  });
  return (
    <Animated.View
      style={[
        { position: 'absolute', left: 0, top: 0, width: SLIDER, height: 3, borderRadius: 2, backgroundColor: colors.onSurface },
        animated,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', paddingHorizontal: 12, paddingTop: 10 },
  item: {
    flex: 1,
    height: TAB_BAR_CONTENT - 10,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
});
