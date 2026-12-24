import React, { useEffect } from 'react';
import { Modal, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BurstCanvas } from '@/fx/burst';
import { SpeedLines } from '@/fx/SpeedLines';
import { FoilCard } from '@/fx/tilt';
import { Enter, haptics, timing, useReducedMotion } from '@/motion';
import { radii, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { Button } from './Button';
import { Cover } from './Cover';
import { ledgeShape } from './ledgeShape';
import { Text } from './Text';

/**
 * §9 "Completing a series: an orchestrated moment". The cover is slammed
 * down in front of speed lines, and the ledge under it is laid block by block
 * until nothing hangs. Reduced motion gets the same card, standing still.
 */
export interface CelebrationProps {
  visible: boolean;
  title: string;
  coverUri: string | null;
  /** Episodes or chapters in the series. */
  total: number;
  /** "episodes" or "chapters". */
  unit: string;
  /** Shown when the completion closed out a rewatch (F-17). */
  rewatchCount?: number;
  onDismiss: () => void;
  onRate?: () => void;
  /** Offered when the story continues and the next part is not tracked yet. */
  sequel?: { title: string; added: boolean; onAdd: () => void };
}

const COVER_WIDTH = 220;
const COVER_HEIGHT = 310;

export function Celebration({
  visible,
  title,
  coverUri,
  total,
  unit,
  rewatchCount = 0,
  onDismiss,
  onRate,
  sequel,
}: CelebrationProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const cover = useSharedValue(0);
  const ground = useSharedValue(0);

  useEffect(() => {
    if (!visible) {
      cover.value = 0;
      ground.value = 0;
      return;
    }
    haptics.celebrate();
    if (reduced) {
      cover.value = withTiming(1, timing.reduced);
      return;
    }
    // The cover is thrown at the page, and the page shakes when it lands.
    cover.value = withDelay(120, withSpring(1, { damping: 13, stiffness: 150, mass: 1.1 }));
    ground.value = withDelay(330, withSequence(withTiming(1, { duration: 50 }), withSpring(0, { damping: 6, stiffness: 420, mass: 0.6 })));
  }, [visible, reduced, cover, ground]);

  const coverStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, cover.value * 2),
    transform: [
      { perspective: 700 },
      { scale: 1 + (1 - cover.value) * 1.6 },
      { rotateZ: `${(1 - cover.value) * -22}deg` },
      { rotateX: `${(1 - cover.value) * 40}deg` },
    ],
  }));
  const shake = useAnimatedStyle(() => ({
    transform: reduced ? [] : [{ translateY: ground.value * 14 }, { rotate: `${ground.value * -1.2}deg` }],
  }));

  // Short screens shrink the art rather than push the actions off.
  const scale = Math.min(1, Math.max(0.6, (height - 420) / COVER_HEIGHT));

  return (
    <Modal visible={visible} transparent={false} animationType="fade" onRequestClose={onDismiss} statusBarTranslucent>
      <View style={[styles.root, { backgroundColor: colors.background, paddingTop: insets.top + 70 }]}>
        {reduced || !visible ? null : <SpeedLines centreY={insets.top + 70 + (COVER_HEIGHT * scale) / 2} />}
        <Animated.View style={[{ flex: 1 }, shake]}>
        <Animated.View style={[{ alignItems: 'center' }, coverStyle]}>
          <FoilCard width={COVER_WIDTH * scale} height={COVER_HEIGHT * scale} radius={radii.lg + 8}>
            <Cover uri={coverUri} width={COVER_WIDTH * scale} height={COVER_HEIGHT * scale} radius={radii.lg + 8} />
          </FoilCard>
        </Animated.View>
        <SolidLedge total={total} width={width - 80} />

        <View style={styles.copy} accessible accessibilityLiveRegion="assertive">
          <Enter key={title} from="left" delay={620}>
            <Text variant="display" numberOfLines={3}>{title}</Text>
          </Enter>
          <Text variant="body" colour="onSurfaceVariant">
            {rewatchCount > 0
              ? `Rewatch ${rewatchCount} finished. Nothing left hanging.`
              : `Finished. All ${total} ${unit}, nothing left hanging.`}
          </Text>
        </View>

        <View style={{ flex: 1 }} />
        {sequel ? (
          <View style={styles.sequel}>
            <Text variant="small" colour="onSurfaceVariant" numberOfLines={2} accessibilityLiveRegion="polite">
              {sequel.added ? `${sequel.title} is on your planning list.` : `Next: ${sequel.title}`}
            </Text>
            {sequel.added ? null : (
              <Button label="Plan the sequel" icon="plus" variant="secondary" fullWidth onPress={sequel.onAdd} />
            )}
          </View>
        ) : null}
        <View style={[styles.actions, { paddingBottom: Math.max(insets.bottom + 12, 34) }]}>
          {onRate ? <Button label="Rate it" onPress={onRate} style={{ flex: 1 }} /> : null}
          <Button label="Done" variant="secondary" onPress={onDismiss} style={{ flex: 1 }} />
        </View>
        </Animated.View>
        {reduced || !visible ? null : FINALE.map((shot, index) => (
          <BurstCanvas
            key={index}
            burst={{ id: index, x: width * shot.x, y: height * shot.y, count: shot.count, power: shot.power }}
            delay={shot.delay}
          />
        ))}
      </View>
    </Modal>
  );
}

/** Thrown as the cover lands, then once from each side. */
const FINALE = [
  { x: 0.5, y: 0.34, count: 60, power: 1.5, delay: 330 },
  { x: 0.05, y: 0.62, count: 34, power: 1.35, delay: 760 },
  { x: 0.95, y: 0.62, count: 34, power: 1.35, delay: 980 },
];

/** Every episode as solid ground, slammed down one after another. */
function SolidLedge({ total, width }: { total: number; width: number }) {
  const { blocks } = ledgeShape(total, total);
  const gap = blocks > 16 ? 2 : 3;
  const block = (width - gap * (blocks - 1)) / blocks;
  const { colors } = useTheme();
  // However long the series, the row finishes in about the same time.
  const step = Math.min(70, 700 / Math.max(1, blocks));
  return (
    <View style={{ flexDirection: 'row', alignSelf: 'center', gap, marginTop: 30, height: 34 }}>
      {Array.from({ length: blocks }, (_, index) => (
        <Enter
          key={index}
          from="drop"
          delay={430 + index * step}
          style={{ width: block, height: 22, borderRadius: Math.min(3, block / 3), backgroundColor: colors.watched }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  copy: { paddingHorizontal: spacing.gutter, paddingTop: 32, gap: 8 },
  sequel: { gap: 8, paddingHorizontal: spacing.gutter, paddingBottom: 10 },
  actions: { flexDirection: 'row', gap: 10, paddingHorizontal: spacing.gutter },
});
