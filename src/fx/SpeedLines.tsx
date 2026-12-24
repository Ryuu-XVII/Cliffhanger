import { Canvas, Fill, Shader, Skia } from '@shopify/react-native-skia';
import React, { useEffect } from 'react';
import { StyleSheet, useWindowDimensions } from 'react-native';
import { cancelAnimation, Easing, useDerivedValue, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/theme/ThemeProvider';

/**
 * Manga speed lines converging on a point: the panel a finale gets drawn on.
 * They slam in hard, then settle to a faint flicker behind the content.
 */
const source = Skia.RuntimeEffect.Make(`
uniform float2 size;
uniform float2 centre;
uniform float beat;
uniform float strength;
uniform float4 ground;
uniform float4 line;

float hash(float n) { return fract(sin(n * 91.17) * 43758.5453); }

half4 main(float2 p) {
  float2 d = p - centre;
  float r = length(d) / size.x * 0.6;
  float slot = (atan(d.y, d.x) / 6.2831853 + 0.5) * 110.0;
  float id = floor(slot);
  // Each line redraws itself on its own beat, the way inked frames boil.
  float seed = hash(id + floor(beat + hash(id) * 4.0) * 17.0);
  float across = abs(fract(slot) - 0.5) * 2.0;
  float start = mix(0.62, 0.17, strength) + seed * 0.24;
  float body = smoothstep(start, start + 0.16, r);
  float width = mix(0.15, 0.85, seed) * body;
  float ink = (1.0 - smoothstep(width - 0.12, width, across)) * step(0.35, seed);
  return half4(mix(ground, line, ink * body * mix(0.10, 0.85, strength)));
}`);

function rgba(hex: string): number[] {
  const value = parseInt(hex.slice(1), 16);
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255, 1];
}

export function SpeedLines({ centreY }: { centreY: number }) {
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const beat = useSharedValue(0);
  const strength = useSharedValue(1);

  useEffect(() => {
    // Three redraws a second: faster than that is a flicker risk at full strength.
    beat.value = withRepeat(withTiming(180, { duration: 60_000, easing: Easing.linear }), -1);
    strength.value = withDelay(420, withTiming(0, { duration: 1400, easing: Easing.out(Easing.cubic) }));
    return () => {
      cancelAnimation(beat);
      cancelAnimation(strength);
    };
  }, [beat, strength]);

  const ground = rgba(colors.background);
  const line = rgba(colors.next);
  const uniforms = useDerivedValue(() => ({
    size: [width, height],
    centre: [width / 2, centreY],
    beat: beat.value,
    strength: strength.value,
    ground,
    line,
  }));

  if (!source) return null;
  return (
    <Canvas pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Fill>
        <Shader source={source} uniforms={uniforms} />
      </Fill>
    </Canvas>
  );
}
