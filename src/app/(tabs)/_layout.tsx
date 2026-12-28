import { Stack } from 'expo-router';
import { View, ActivityIndicator, useColorScheme } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/context/auth-context';
import { Colors } from '@/constants/theme';
import CustomTabBar from '@/components/custom-tab-bar';
import { VOLUNTEER_TABS } from '@/components/volunteer-tabs';
import { CHARITY_TABS } from '@/components/charity-tabs';
import { AboveTabBarContext } from '@/components/ui/TabBarContext';

export default function TabsLayout() {
  const { role, roleLoading } = useAuth();
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  const insets = useSafeAreaInsets();

  // Show loading while fetching role
  if (roleLoading || !role) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background }}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  const tabs = role === 'charity' ? CHARITY_TABS : VOLUNTEER_TABS;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {/* Tells each tab screen the tab bar handles the bottom safe area. */}
      <AboveTabBarContext.Provider value={true}>
        <Stack screenOptions={{ headerShown: false }} />
      </AboveTabBarContext.Provider>
      <CustomTabBar tabs={tabs} bottomInset={insets.bottom} />
    </View>
  );
}
