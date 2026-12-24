import { Image, type ImageContentFit, type ImageProps } from 'expo-image';
import React from 'react';
import { StyleSheet, View, type DimensionValue, type ViewStyle } from 'react-native';
import Animated, {
  interpolate,
  useAnimatedStyle,
  type SharedValue,
} from 'react-native-reanimated';

import { useReducedMotion } from '@/motion';
import { radii } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';

const AnimatedImage = Animated.createAnimatedComponent(Image);

/**
 * A tiny blurhash stands in while the real art decodes, so a grid never flashes
 * grey boxes. expo-image handles the disk cache (§3.1).
 */
const PLACEHOLDER_BLURHASH = 'L03[xY00~q00_3M{ofofj[ayj[ay';

/** Scroll distance either side of the card over which the drift reaches its extreme. */
const PARALLAX_SCROLL_SPAN = 600;

export interface CoverProps {
  uri: string | null | undefined;
  width?: DimensionValue;
  height?: DimensionValue;
  radius?: number;
  contentFit?: ImageContentFit;
  style?: ViewStyle;
  /** Scroll offset driving the parallax; omit for a static cover. */
  scrollY?: SharedValue<number>;
  /** This card's y position in the scroll container. */
  itemOffset?: number;
  /** Pixels of drift at the extremes. Subtle by design (§9). */
  parallaxRange?: number;
  accessibilityLabel?: string;
  priority?: 'low' | 'normal' | 'high';
  /** High-density scrolling surfaces use the native background and memory cache. */
  thumbnail?: boolean;
}

/**
 * §9 "Library scroll: parallax on cover art within cards. Subtle - enough to
 * read as depth, not enough to distract." The image is oversized by the
 * parallax range so drifting never exposes an edge.
 */
export function Cover({
  uri,
  width = '100%',
  height = '100%',
  radius = radii.art,
  contentFit = 'cover',
  style,
  scrollY,
  itemOffset = 0,
  parallaxRange = 12,
  accessibilityLabel,
  priority = 'normal',
  thumbnail = false,
}: CoverProps) {
  const { colors } = useTheme();

  const imageProps = {
    source: uri ? { uri } : undefined,
    contentFit,
    priority,
    recyclingKey: uri ?? 'empty',
    accessible: accessibilityLabel !== undefined,
    accessibilityLabel,
  };

  return (
    <View
      style={[
        {
          width,
          height,
          borderRadius: radius,
          overflow: 'hidden',
          backgroundColor: colors.surfaceContainerHigh,
        },
        style ?? {},
      ]}
    >
      {thumbnail ? (
        <Image {...imageProps} style={StyleSheet.absoluteFill} cachePolicy="memory-disk" transition={0} />
      ) : (
        <StandardCoverImage
          {...imageProps}
          scrollY={scrollY}
          itemOffset={itemOffset}
          range={parallaxRange}
        />
      )}
    </View>
  );
}

function StandardCoverImage({ scrollY, itemOffset, range, ...imageProps }: ImageProps & {
  scrollY?: SharedValue<number>;
  itemOffset: number;
  range: number;
}) {
  const reduced = useReducedMotion();
  const props: ImageProps = {
    ...imageProps,
    placeholder: { blurhash: PLACEHOLDER_BLURHASH },
    placeholderContentFit: 'cover',
    transition: reduced ? 0 : 160,
    cachePolicy: 'disk',
  };
  if (!scrollY || reduced) return <Image {...props} style={StyleSheet.absoluteFill} />;
  return <ParallaxImage {...props} scrollY={scrollY} itemOffset={itemOffset} range={range} />;
}

function ParallaxImage({ scrollY, itemOffset, range, ...props }: ImageProps & {
  scrollY: SharedValue<number>;
  itemOffset: number;
  range: number;
}) {
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{
      translateY: interpolate(
        scrollY.value - itemOffset,
        [-PARALLAX_SCROLL_SPAN, 0, PARALLAX_SCROLL_SPAN],
        [range, 0, -range],
        'clamp',
      ),
    }],
  }));

  return (
    <AnimatedImage
      {...props}
      style={[StyleSheet.absoluteFill, { top: -range, bottom: -range, height: undefined }, animatedStyle]}
    />
  );
}
