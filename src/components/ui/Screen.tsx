import { Colors, Layout } from '@/constants/design-tokens';
import { useState } from 'react';
import { RefreshControl, ScrollView, ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAboveTabBar } from './TabBarContext';

interface ScreenProps {
  children: React.ReactNode;
  scrollable?: boolean;
  backgroundColor?: string;
  horizontalPadding?: number;
  padding?: 'md' | 'lg'; // adds matching vertical padding (12px or 16px)
  testID?: string;
  /** Pull down to refresh (scrollable screens). */
  onRefresh?: () => unknown;
}

const verticalPaddingValues: Record<'md' | 'lg', number> = {
  md: 12,
  lg: 16,
};

/**
 * Screen: pageBg background, screenPaddingHorizontal (20px), safe area wrapper
 */
export function Screen({
  children,
  scrollable = false,
  backgroundColor = Colors.pageBg,
  horizontalPadding = Layout.screenPaddingHorizontal,
  padding,
  testID,
  onRefresh,
}: ScreenProps) {
  const [refreshing, setRefreshing] = useState(false);
  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh?.();
    } finally {
      setRefreshing(false);
    }
  };
  // Above the tab bar, the tab bar owns the bottom safe area (see TabBarContext).
  const edges = useAboveTabBar() ? (['top', 'left', 'right'] as const) : undefined;

  const containerStyle: ViewStyle = {
    flex: 1,
    backgroundColor,
  };

  const innerStyle: ViewStyle = {
    paddingHorizontal: horizontalPadding,
    ...(padding ? { paddingVertical: verticalPaddingValues[padding] } : null),
  };

  if (scrollable) {
    return (
      <SafeAreaView style={containerStyle} edges={edges} testID={testID}>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={innerStyle}
          showsVerticalScrollIndicator={false}
          // Tapping a card while the keyboard is up should open it, not just
          // close the keyboard; dragging the list closes the keyboard.
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshControl={
            onRefresh ? (
              <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={Colors.primary} colors={[Colors.primary]} />
            ) : undefined
          }
        >
          {children}
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[containerStyle, innerStyle]} edges={edges} testID={testID}>
      {children}
    </SafeAreaView>
  );
}
