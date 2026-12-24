import React from 'react';
import { View, type ViewStyle } from 'react-native';

import { describeError } from '@/api/errors';
import { MotionReveal } from '@/motion/MotionReveal';
import { spacing } from '@/theme/tokens';
import { Button } from './Button';
import { Text } from './Text';

/**
 * §7 - every screen needs an empty state with a clear next action and an error
 * state that says what went wrong and how to fix it. "An empty screen is an
 * invitation to act, not an apology", so the copy here never says sorry.
 */
function StateBlock({
  title,
  message,
  compact,
  children,
  style,
}: {
  title: string;
  message: string;
  compact: boolean;
  children?: React.ReactNode;
  style?: ViewStyle;
}) {
  return (
    <MotionReveal
      style={[
        { paddingHorizontal: spacing.gutter, paddingTop: compact ? 8 : 70, paddingBottom: spacing.lg },
        style ?? {},
      ]}
    >
      <View accessible accessibilityLabel={`${title}. ${message}`} style={{ gap: 8 }}>
        <Text variant={compact ? 'row' : 'displayMd'}>{title}</Text>
        <Text variant="body" colour="onSurfaceVariant">{message}</Text>
      </View>
      {children}
    </MotionReveal>
  );
}

export interface EmptyStateProps {
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  style?: ViewStyle;
  compact?: boolean;
}

export function EmptyState({ title, message, actionLabel, onAction, style, compact = false }: EmptyStateProps) {
  return (
    <StateBlock title={title} message={message} compact={compact} style={style}>
      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} style={{ marginTop: 18 }} />
      ) : null}
    </StateBlock>
  );
}

export function ErrorState({
  error,
  onRetry,
  style,
  compact = false,
}: {
  error: unknown;
  onRetry?: () => void;
  style?: ViewStyle;
  compact?: boolean;
}) {
  const described = describeError(error);
  return (
    <StateBlock title={described.title} message={described.detail} compact={compact} style={style}>
      {described.retryable && onRetry ? (
        <Button label="Try again" variant="secondary" onPress={onRetry} style={{ marginTop: 18 }} />
      ) : null}
    </StateBlock>
  );
}
