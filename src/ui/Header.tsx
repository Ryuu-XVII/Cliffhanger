import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { KineticTitle } from '@/fx/KineticTitle';
import { radii, spacing } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { IconButton } from './Button';
import { Text } from './Text';

/**
 * Tab screens open on a large title; pushed screens get a back control and a
 * medium one ("Back header" in Figma).
 */
export interface ScreenHeaderProps {
  title: string;
  /** Home's title is a time of day, not a place, so it is set smaller. */
  size?: 'large' | 'medium';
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
  size = 'large',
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

  return (
    <View style={[styles.header, { paddingTop: insets.top + 6, gap: showBack ? 14 : 10 }, style ?? {}]}>
      {showBack ? (
        <IconButton icon="back" accessibilityLabel="Go back" onPress={() => router.back()} />
      ) : null}
      <View style={{ flex: 1 }}>
        <KineticTitle variant={showBack || size === 'medium' ? 'displayMd' : 'display'}>{title}</KineticTitle>
      </View>
      {right}
      {onNotificationsPress ? (
        <IconButton
          icon="bell"
          dot={hasUnreadNotifications}
          accessibilityLabel={hasUnreadNotifications ? 'Notifications, unread alerts' : 'Notifications'}
          onPress={onNotificationsPress}
        />
      ) : null}
      {onAvatarPress ? (
        <Pressable
          onPress={onAvatarPress}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel="Open profile"
          style={[styles.avatar, { backgroundColor: colors.primary }]}
        >
          <Text variant="button" colour={colors.onPrimary}>
            {avatarLabel.slice(0, 1).toUpperCase()}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function SectionHeader({
  title,
  meta,
  hint,
  actionLabel,
  onAction,
  inset = true,
  style,
}: {
  title: string;
  /** Quiet caption on the right when there is nothing to tap, e.g. a count. */
  meta?: string;
  /** One line of explanation under the title. */
  hint?: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Applies the page gutter. Off when the parent already has it. */
  inset?: boolean;
  style?: ViewStyle;
}) {
  return (
    <View style={[inset ? { paddingHorizontal: spacing.gutter } : null, { gap: 2 }, style ?? {}]}>
      <View style={styles.section}>
        <Text variant="section" accessibilityRole="header" style={{ flex: 1 }} numberOfLines={1}>
          {title}
        </Text>
        {actionLabel && onAction ? (
          <Pressable
            onPress={onAction}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={`${actionLabel}, ${title}`}
          >
            <Text variant="label" colour="onSurfaceVariant">{actionLabel}</Text>
          </Pressable>
        ) : meta ? (
          // A hair of slack: Android can measure this a subpixel short and wrap it.
          <Text variant="label" colour="onSurfaceVariant" style={{ flexShrink: 0, paddingRight: 1 }}>{meta}</Text>
        ) : null}
      </View>
      {hint ? <Text variant="small" colour="onSurfaceVariant">{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.gutter,
    paddingBottom: 14,
    minHeight: 64,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: radii.art,
    alignItems: 'center',
    justifyContent: 'center',
  },
  section: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
});
