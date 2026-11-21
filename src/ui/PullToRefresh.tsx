import React, { useCallback, useRef, useState } from 'react';
import { RefreshControl, ScrollView, type ScrollViewProps } from 'react-native';

import { haptics } from '@/motion';
import { useTheme } from '@/theme/ThemeProvider';

export interface PullToRefreshProps extends Omit<ScrollViewProps, 'refreshControl'> {
  onRefresh?: () => Promise<unknown> | void;
  children: React.ReactNode;
}

/** Share the native refresh control between scroll views and virtualized lists. */
export function useRefreshControl(onRefresh: PullToRefreshProps['onRefresh']) {
  const { colors } = useTheme();
  const [refreshing, setRefreshing] = useState(false);
  const busy = useRef(false);

  const trigger = useCallback(() => {
    if (busy.current || !onRefresh) return;
    busy.current = true;
    setRefreshing(true);
    haptics.bump();
    void Promise.resolve().then(onRefresh).catch(() => undefined).finally(() => {
      busy.current = false;
      setRefreshing(false);
    });
  }, [onRefresh]);

  if (!onRefresh) return undefined;
  return (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={trigger}
      tintColor={colors.primary}
      colors={[colors.primary]}
      progressBackgroundColor={colors.surfaceContainerHigh}
    />
  );
}

export function PullToRefresh({ onRefresh, style, ...rest }: PullToRefreshProps) {
  const refreshControl = useRefreshControl(onRefresh);
  return <ScrollView {...rest} style={[{ flex: 1 }, style]} refreshControl={refreshControl} />;
}
