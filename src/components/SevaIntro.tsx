// The SEVA story: marigold logo, SEVA / सेवा / "selfless service", and the
// four pillars. Shown on the landing screen (signed out) and the About page
// (tap the logo next to SEVA once signed in).

import { View, Text } from 'react-native';
import { Image } from 'expo-image';
import { HeartHandshake, Zap, Users, Rocket } from 'lucide-react-native';

import { Colors, BorderRadius } from '@/constants/design-tokens';

const pillars = [
  {
    word: 'Support',
    description: 'Help causes you believe in',
    icon: HeartHandshake,
    color: Colors.category.teal.text,
    bgColor: Colors.category.teal.bg,
  },
  {
    word: 'Empower',
    description: 'Make real impact',
    icon: Zap,
    color: Colors.category.amber.icon,
    bgColor: Colors.category.amber.bg,
  },
  {
    word: 'Volunteer',
    description: 'Find opportunities',
    icon: Users,
    color: Colors.category.coral.icon,
    bgColor: Colors.category.coral.bg,
  },
  {
    word: 'Act',
    description: 'Start helping today',
    icon: Rocket,
    color: Colors.category.purple.text,
    bgColor: Colors.category.purple.bg,
  },
];

export function SevaIntro({ topPadding = 80 }: { topPadding?: number }) {
  return (
    <>
        {/* Top section: Logo and branding - moved down to 1/4 of page */}
        <View style={{ alignItems: 'center', gap: 4, paddingTop: topPadding }}>
          {/* Logo mark: the marigold (assets/images/logo.png, from assets/App icon.png) */}
          <Image
            source={require('../../assets/images/logo.png')}
            style={{ width: 84, height: 84, borderRadius: BorderRadius.xl }}
            accessibilityLabel="SEVA marigold logo"
          />

          {/* SEVA wordmark and Sanskrit */}
          <View style={{ alignItems: 'center', gap: 0 }}>
            <Text style={{ fontSize: 44, fontWeight: '700', color: Colors.textPrimary, letterSpacing: -1 }}>
              SEVA
            </Text>

            {/* Devanagari: Much larger. The line is tall enough for the "े"
                stroke above the letters (iOS clips it otherwise, showing "सवा");
                the negative margins keep the spacing as tight as before. */}
            <Text
              style={{
                fontSize: 42,
                fontWeight: '600',
                color: Colors.primary,
                lineHeight: 66,
                marginTop: -10,
                marginBottom: -8,
              }}
            >
              सेवा
            </Text>

            {/* Tagline */}
            <Text
              style={{
                fontSize: 13,
                fontWeight: '400',
                color: Colors.textTertiary,
                marginTop: 1,
              }}
            >
              selfless service
            </Text>
          </View>
        </View>

        {/* Middle section: Pillars with emphasized first letters */}
        <View style={{ gap: 6, marginTop: 16 }}>
          {pillars.map((pillar, idx) => {
            const IconComponent = pillar.icon;
            const firstLetter = pillar.word[0];
            const restOfWord = pillar.word.slice(1);

            return (
              <View key={idx} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingTop: 2 }}>
                {/* Icon badge: 44px */}
                <View
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: BorderRadius.md,
                    backgroundColor: pillar.bgColor,
                    justifyContent: 'center',
                    alignItems: 'center',
                    flexShrink: 0,
                    marginTop: 2,
                  }}
                >
                  <IconComponent size={22} color={pillar.color} strokeWidth={1.5} />
                </View>

                {/* Text block */}
                <View style={{ flex: 1, paddingTop: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 2 }}>
                    <Text style={{ fontSize: 28, fontWeight: '700', color: Colors.primary, lineHeight: 32 }}>
                      {firstLetter}
                    </Text>
                    <Text style={{ fontSize: 26, fontWeight: '600', color: Colors.textPrimary, lineHeight: 30 }}>
                      {restOfWord}
                    </Text>
                  </View>
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: '400',
                      color: Colors.textSecondary,
                      marginTop: 1,
                      lineHeight: 16,
                    }}
                  >
                    {pillar.description}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>

    </>
  );
}
