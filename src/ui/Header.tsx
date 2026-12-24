import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { fontFamily } from '@/theme/typography';
import { CircleButton } from './Button';
import { Glyph } from './Icon';
import { Text } from './Text';

/**
 * The editorial app bar from the Figma redesign: a tracked mono overline over a
 * large Fraunces title, with round 44pt controls on the right. Pushed screens
 * get a round back control and a compact title instead of the big masthead.
 */
export interface ScreenHeaderProps {
  title: string;
  /** Mono caps line above the title, e.g. the date on Home. */
  overline?: string;
  showBack?: boolean;
  onAvatarPress?: () => void;
  avatarLabel?: string;
  onNotificationsPress?: () => void;
  hasUnreadNotifications?: boolean;
  right?: React.ReactNode;
  style?: ViewStyle;
}

export function ScreenHeader({
  title,
  overline,
  showBack = false,
  onAvatarPress,
  avatarLabel = 'A',
  onNotificationsPress,
  hasUnreadNotifications = false,
  right,
  style,
}: ScreenHeaderProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const controls = (
    <View style={styles.right}>
      {right}
      {onNotificationsPress ? (
        <CircleButton
          accessibilityLabel={hasUnreadNotifications ? 'Notifications, unread alerts' : 'Notifications'}
          onPress={onNotificationsPress}
        >
          <Glyph name="bell" size={20} color={colors.onSurface} strokeWidth={1.6} />
          {hasUnreadNotifications ? (
            <View style={{ position: 'absolute', top: 9, right: 9, width: 7, height: 7, borderRadius: 4, backgroundColor: colors.primary }} />
          ) : null}
        </CircleButton>
      ) : null}
      {onAvatarPress ? (
        <Pressable
          onPress={onAvatarPress}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Open profile"
          style={[styles.avatar, { backgroundColor: colors.primary }]}
        >
          <Text variant="headlineSm" colour={colors.onPrimary} style={styles.avatarLabel}>
            {avatarLabel.slice(0, 1).toUpperCase()}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );

  if (showBack) {
    return (
      <View
        style={[
          styles.compact,
          { paddingTop: insets.top + spacing.sm, backgroundColor: colors.background },
          style ?? {},
        ]}
      >
        <CircleButton accessibilityLabel="Go back" onPress={() => router.back()}>
          <Glyph name="arrowLeft" size={20} color={colors.onSurface} />
        </CircleButton>
        <View style={{ flex: 1, marginHorizontal: spacing.sm + 4 }}>
          {overline ? (
            <Text variant="mono" uppercase colour="onSurfaceVariant" numberOfLines={1}>
              {overline}
            </Text>
          ) : null}
          <Text variant="headlineMd" numberOfLines={1}>
            {title}
          </Text>
        </View>
        {controls}
      </View>
    );
  }

  return (
    <View
      style={[
        styles.masthead,
        { paddingTop: insets.top + spacing.sm + 4, backgroundColor: colors.background },
        style ?? {},
      ]}
    >
      <View style={{ flex: 1, gap: 6, marginRight: spacing.md }}>
        {overline ? (
          <Text variant="mono" uppercase colour="onSurfaceVariant" numberOfLines={1}>
            {overline}
          </Text>
        ) : null}
        <Text variant="displayLg">{title}</Text>
      </View>
      {controls}
    </View>
  );
}

export function SectionHeader({
  title,
  meta,
  actionLabel,
  onAction,
  style,
}: {
  title: string;
  /** Quiet mono caption on the right, e.g. "3 EPISODES". */
  meta?: string;
  actionLabel?: string;
  onAction?: () => void;
  style?: ViewStyle;
}) {
  return (
    <View style={[styles.section, style ?? {}]}>
      <Text variant="displayLgMobile" style={{ flex: 1 }} numberOfLines={1}>
        {title}
      </Text>
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={`${actionLabel} ${title}`}
          style={styles.sectionAction}
        >
          <Text variant="mono" uppercase colour="onSurfaceVariant">
            {actionLabel}
          </Text>
        </Pressable>
      ) : meta ? (
        <Text variant="mono" uppercase colour="onSurfaceVariant" style={styles.sectionAction}>
          {meta}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  masthead: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.safeMargin,
    paddingBottom: spacing.safeMargin,
  },
  compact: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.safeMargin,
    paddingBottom: spacing.md,
  },
  right: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLabel: { fontFamily: fontFamily.displaySemibold, lineHeight: 24 },
  section: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.safeMargin,
    marginBottom: 14,
  },
  sectionAction: { marginBottom: 6, marginLeft: spacing.md },
});
