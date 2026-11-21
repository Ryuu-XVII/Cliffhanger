import { Tabs } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { markNavigationReady } from '@/features/notifications/notifications';
import { haptics, MotionReveal } from '@/motion';
import { useTheme } from '@/theme/ThemeProvider';
import { Glyph, type GlyphName } from '@/ui/Icon';
import { PressableScale } from '@/ui/PressableScale';
import { Text } from '@/ui/Text';

/**
 * The floating pill dock from the Figma redesign. The active tab becomes a
 * cream capsule carrying its label; the rest are quiet icons. Tab switching
 * keeps its own momentum - there is never a full-screen flash (§9).
 */

const TABS: ReadonlyArray<{ name: string; label: string; icon: GlyphName }> = [
  { name: 'index', label: 'Home', icon: 'home' },
  { name: 'discover', label: 'Discover', icon: 'compass' },
  { name: 'library', label: 'Library', icon: 'bookmark' },
  { name: 'profile', label: 'You', icon: 'user' },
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
      tabBar={(props) => <FloatingDock {...props} />}
      // Keep the native screen stationary. The shared Screen animates its content.
      screenOptions={{ headerShown: false, animation: 'none' }}
    >
      {TABS.map((tab) => (
        <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.label }} />
      ))}
    </Tabs>
  );
}

type DockProps = {
  state: { index: number; routes: Array<{ key: string; name: string }> };
  navigation: {
    navigate: (name: string) => void;
    emit: (event: { type: 'tabPress'; target: string; canPreventDefault: true }) => {
      defaultPrevented: boolean;
    };
  };
};

function FloatingDock({ state, navigation }: DockProps) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  // Routes render in the Figma order regardless of file-system order.
  const ordered = TABS.map((tab) => {
    const index = state.routes.findIndex((route) => route.name === tab.name);
    return { tab, index, route: state.routes[index] };
  }).filter((item) => item.route !== undefined);

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrapper, { bottom: insets.bottom + 12 }]}
    >
      <View
        style={[
          styles.dock,
          // Opaque panel: Android elevation draws a grey halo through a
          // translucent fill, and at 94% the difference is invisible anyway.
          { backgroundColor: colors.surfaceContainerLow, borderColor: 'rgba(241,233,218,0.12)' },
        ]}
      >
          {ordered.map(({ tab: config, index, route }) => {
            if (!route) return null;
            return (
              <DockItem
                key={route.key}
                label={config.label}
                icon={config.icon}
                focused={state.index === index}
                onPress={() => {
                  const event = navigation.emit({
                    type: 'tabPress',
                    target: route.key,
                    canPreventDefault: true,
                  });
                  if (event.defaultPrevented) return;
                  if (state.index !== index) haptics.press();
                  navigation.navigate(route.name);
                }}
              />
            );
          })}
      </View>
    </View>
  );
}

function DockItem({
  label,
  icon,
  focused,
  onPress,
}: {
  label: string;
  icon: GlyphName;
  focused: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();

  return (
    <PressableScale
      onPress={onPress}
      haptic={false}
      scaleTo={0.94}
      rotateTo={0}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: focused }}
      style={[
        styles.item,
        focused
          ? { backgroundColor: colors.inverseSurface, paddingLeft: 18, paddingRight: 20 }
          : null,
      ]}
      hitSlop={4}
    >
      <Glyph
        name={icon}
        size={22}
        color={focused ? colors.inverseOnSurface : colors.onSurfaceVariant}
      />
      {focused ? (
        <MotionReveal distance={3} initialOpacity={0.72}>
          <Text variant="labelLg" colour={colors.inverseOnSurface} style={styles.label}>
            {label}
          </Text>
        </MotionReveal>
      ) : null}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  dock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    padding: 8,
    borderRadius: 34,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 12 },
    elevation: 16,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 52,
    borderRadius: 26,
    paddingHorizontal: 16,
  },
  label: { marginLeft: 8, fontSize: 14 },
});
