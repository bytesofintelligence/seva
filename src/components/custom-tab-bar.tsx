import React, { useState, useEffect } from 'react';
import { View, TouchableOpacity, StyleSheet, useColorScheme, Text, Keyboard, Platform } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { requestTabRefresh } from '@/lib/tab-refresh';
import { Colors } from '@/constants/theme';
import { BorderRadius, Colors as Brand, Spacing } from '@/constants/design-tokens';

interface Tab {
  name: string;
  label: string;
  href: string;
  icon: React.ComponentType<{ size: number; color: string; strokeWidth?: number }>;
}

interface CustomTabBarProps {
  tabs: Tab[];
  bottomInset?: number;
}

export default function CustomTabBar({ tabs, bottomInset = 0 }: CustomTabBarProps) {
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  const router = useRouter();
  const pathname = usePathname();
  const [activeTab, setActiveTab] = useState<string>('');
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  // Hide the tab bar while the keyboard is open. On Android the window resizes
  // for the keyboard, which otherwise pushes this bar up on top of it and
  // squeezes the screen above (the Browse search bar got cut off).
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    // Determine active tab based on current pathname
    let activeTabName = tabs[0].name; // default to first tab

    if (pathname === '/(tabs)' || pathname.endsWith('/index')) {
      activeTabName = 'index';
    } else if (pathname.includes('schedule')) {
      activeTabName = 'schedule';
    } else if (pathname.includes('charity-dashboard')) {
      activeTabName = 'charity-dashboard';
    } else if (pathname.includes('sponsors')) {
      activeTabName = 'sponsors';
    } else if (pathname.includes('donate')) {
      activeTabName = 'donate';
    }

    setActiveTab(activeTabName);
  }, [pathname, tabs]);

  if (keyboardVisible) return null;

  return (
    <View
      style={[
        styles.container,
        {
          paddingBottom: Math.max(12, bottomInset),
          backgroundColor: colors.background,
          borderTopWidth: 1,
          borderTopColor: colors.border,
        }
      ]}
    >
      <View style={styles.barWrapper}>
        {tabs.map((tab, index) => {
          const active = activeTab === tab.name;
          const Icon = tab.icon;

          return (
            <TouchableOpacity
              key={tab.name}
              style={[
                styles.tabButton,
                active && [styles.tabButtonActive, { backgroundColor: colors.primary }],
              ]}
              onPress={() =>
                // Same tab: refresh it. Another tab: open it fresh (replace,
                // so switching tabs doesn't pile up copies of each page).
                active ? requestTabRefresh(tab.name) : router.replace(tab.href as never)
              }
              activeOpacity={0.8}
            >
              <Icon
                size={22}
                color={active ? Brand.onPrimary : colors.textTertiary}
                strokeWidth={1.5}
              />
              <Text
                style={[
                  styles.label,
                  {
                    color: active ? Brand.onPrimary : colors.textTertiary,
                    fontWeight: active ? '600' : '500',
                  },
                ]}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  barWrapper: {
    flexDirection: 'row',
    gap: 8,
    borderRadius: BorderRadius.lg,
  },
  tabButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: BorderRadius.lg,
    backgroundColor: 'transparent',
  },
  tabButtonActive: {
    shadowColor: '#0F6E56',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  label: {
    fontSize: 13,
    marginLeft: 6,
  },
});
