import React, { useCallback, useEffect } from 'react';
import { Platform, Pressable, StyleSheet, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { haptics, motionTiming, timing, useReducedMotion } from '@/motion';
import { radii } from '@/theme/tokens';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface PressableScaleProps extends Omit<PressableProps, 'style'> {
  style?: StyleProp<ViewStyle>;
  /** How far the element scales down on press-in. */
  scaleTo?: number;
  /** Degrees of tilt on press-in - DESIGN.md asks for scale plus subtle rotation. */
  rotateTo?: number;
  /** Radius grows on press so the card reads as squishy (DESIGN.md, Shapes). */
  radiusFrom?: number;
  radiusTo?: number;
  haptic?: boolean;
  /** Use platform feedback in dense lists so cells can mount without worklets. */
  nativeFeedback?: boolean;
}

export function PressableScale({ nativeFeedback, ...props }: PressableScaleProps) {
  return nativeFeedback ? <NativeFeedbackPressable {...props} /> : <AnimatedFeedbackPressable {...props} />;
}

const ripple = { color: 'rgba(241,233,218,0.14)', foreground: true };
const nativePressedStyle = { opacity: 0.94 };

function NativeFeedbackPressable({
  style, radiusFrom, haptic = true, onPress, radiusTo: _radiusTo,
  scaleTo: _scaleTo, rotateTo: _rotateTo, ...rest
}: PressableScaleProps) {
  const base = [{ borderRadius: radiusFrom ?? radii.DEFAULT }, style];
  return (
    <Pressable
      accessibilityRole="button"
      android_ripple={ripple}
      {...rest}
      onPress={onPress && ((event) => {
        if (haptic) haptics.press();
        onPress(event);
      })}
      style={Platform.OS === 'android' ? base : ({ pressed }) => [base, pressed && nativePressedStyle]}
    />
  );
}

/**
 * §9 "Card press: scale + subtle rotation on press-in, spring back on release."
 * Pressable owns the interaction semantics and the UI thread drives the feedback.
 */
function AnimatedFeedbackPressable({
  style,
  scaleTo = 0.96,
  rotateTo = 0.6,
  radiusFrom,
  radiusTo,
  haptic = true,
  onPressIn,
  onPressOut,
  children,
  ...rest
}: PressableScaleProps) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(0);
  const baseStyle = StyleSheet.flatten(style);
  const baseOpacity = typeof baseStyle?.opacity === 'number' ? baseStyle.opacity : 1;
  const baseTransform = baseStyle?.transform;
  const baseRadius = baseStyle?.borderRadius ?? radiusFrom ?? radii.DEFAULT;

  useEffect(() => {
    if (rest.disabled) progress.value = 0;
  }, [progress, rest.disabled]);

  const handlePressIn = useCallback<NonNullable<PressableProps['onPressIn']>>(
    (event) => {
      progress.value = withTiming(1, reduced ? timing.reduced : { ...timing.fast, duration: 80 });
      if (haptic) haptics.press();
      onPressIn?.(event);
    },
    [haptic, onPressIn, progress, reduced],
  );

  const handlePressOut = useCallback<NonNullable<PressableProps['onPressOut']>>(
    (event) => {
      progress.value = withTiming(0, reduced ? timing.reduced : motionTiming.pressRelease);
      onPressOut?.(event);
    },
    [onPressOut, progress, reduced],
  );

  const animatedStyle = useAnimatedStyle((): ViewStyle => {
    const amount = progress.value;
    const opacity = baseOpacity * (1 - 0.06 * Math.max(0, amount));
    if (reduced || amount === 0) {
      return { opacity, transform: baseTransform ?? [], borderRadius: baseRadius };
    }
    const scale = 1 + (scaleTo - 1) * amount;
    const rotation = `${rotateTo * amount}deg`;
    const transform = typeof baseTransform === 'string'
      ? `${baseTransform} scale(${scale}) rotateZ(${rotation})`
      : [...(baseTransform ?? []), { scale }, { rotateZ: rotation }];
    return {
      opacity,
      transform,
      borderRadius: radiusFrom !== undefined && radiusTo !== undefined && typeof baseRadius === 'number'
        ? baseRadius + (radiusTo - baseRadius) * Math.max(0, amount)
        : baseRadius,
    };
  });

  return (
    <AnimatedPressable
      accessibilityRole="button"
      {...rest}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={[{ borderRadius: radiusFrom ?? radii.DEFAULT }, style, animatedStyle]}
    >
      {children}
    </AnimatedPressable>
  );
}
