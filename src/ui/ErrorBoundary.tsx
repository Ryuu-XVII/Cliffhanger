import { Ionicons } from '@expo/vector-icons';
import type { ErrorBoundaryProps } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { captureException } from '@/observability/crashReporter';
import { palette, radii, spacing } from '@/theme/tokens';

/**
 * The last line of defence, wrapped around the whole app in the root layout.
 * Without this, one thrown error during render blanks the app to a white screen
 * with no way back - and in a release build, with no trace either.
 *
 * Individual screens get their own boundary via `ScreenErrorBoundary` below, so
 * this only catches what happens above them: a provider, or the layout itself.
 */

interface Props {
  children: React.ReactNode;
  /** Distinguishes a whole-app boundary from a screen-level one in reports. */
  boundary?: string;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends React.Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo): void {
    captureException(error, {
      severity: 'fatal',
      source: 'error-boundary',
      context: {
        boundary: this.props.boundary ?? 'root',
        componentStack: (info.componentStack ?? '').slice(0, 2000),
      },
    });
  }

  private reset = (): void => {
    this.setState({ error: null });
  };

  override render(): React.ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;
    return <ErrorFallback error={error} retry={this.reset} />;
  }
}

/**
 * The route-level fallback. Expo Router mounts whatever a route file exports as
 * `ErrorBoundary`, and a route-level boundary is what keeps a single screen
 * throwing from taking the whole app down with it: the navigator, its history
 * and every other screen stay mounted, so backing out actually works.
 *
 * Every route re-exports this, which is why it reports which one failed.
 */
export function ScreenErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  React.useEffect(() => {
    captureException(error, {
      severity: 'error',
      source: 'error-boundary',
      context: { boundary: 'screen' },
    });
  }, [error]);

  return <ErrorFallback error={error} retry={() => void retry()} />;
}

/**
 * Deliberately context-free: plain `react-native` primitives and the static
 * palette rather than the app's themed components, because the thing that broke
 * may well *be* the theme provider. A fallback that depends on the system it is
 * catching for is not a fallback.
 */
function ErrorFallback({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <View style={{ flex: 1, backgroundColor: palette.background, justifyContent: 'center', padding: spacing.gutter }}>
      <View style={{ alignItems: 'center', marginBottom: spacing.xl }}>
        <Ionicons name="warning-outline" size={44} color={palette.primary} />
      </View>

      <Text
        style={{
          color: palette.onSurface,
          fontSize: 24,
          fontWeight: '700',
          textAlign: 'center',
          marginBottom: spacing.sm,
        }}
      >
        Something broke
      </Text>

      <Text
        style={{
          color: palette.onSurfaceVariant,
          fontSize: 15,
          lineHeight: 22,
          textAlign: 'center',
          marginBottom: spacing.xl,
        }}
      >
        Your library is safe - it is stored on this device and nothing was lost. The report has
        been logged so this can be fixed.
      </Text>

      {__DEV__ ? (
        <ScrollView
          style={{
            maxHeight: 180,
            backgroundColor: palette.surfaceContainerLow,
            borderRadius: radii.md,
            padding: spacing.md,
            marginBottom: spacing.xl,
          }}
        >
          <Text style={{ color: palette.error, fontSize: 12, fontFamily: 'monospace' }}>
            {`${error.message}\n\n${error.stack ?? ''}`}
          </Text>
        </ScrollView>
      ) : null}

      <Pressable
        onPress={retry}
        accessibilityRole="button"
        accessibilityLabel="Try again"
        style={{
          height: 52,
          borderRadius: radii.full,
          backgroundColor: palette.primary,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ color: palette.onPrimary, fontSize: 16, fontWeight: '600' }}>Try again</Text>
      </Pressable>
    </View>
  );
}
