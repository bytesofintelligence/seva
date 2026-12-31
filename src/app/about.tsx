// About SEVA: the same logo, सेवा and four pillars as the landing screen,
// for signed-in volunteers and coordinators (tap the logo next to "SEVA").

import { Linking, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Image } from 'expo-image';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackButton, Card } from '@/components/ui';
import { SevaIntro } from '@/components/SevaIntro';
import { Colors, Spacing, Typography } from '@/constants/design-tokens';
import { PRIVACY_POLICY_URL, SUPPORT_EMAIL, TERMS_URL } from '@/constants/support';

// What the marigold in the logo stands for.
const LOGO_MEANING = [
  { mark: '🌼', title: 'A flower that welcomes people', body: 'The marigold is used in garlands to welcome and honour people.' },
  { mark: '✿', title: 'Many petals, one bloom', body: 'Lots of volunteers making one community.' },
  { mark: 'स', title: 'स', body: 'The first letter of सेवा: selfless service, in Sanskrit.' },
];

export default function AboutScreen() {
  const version = Constants.expoConfig?.version;
  const router = useRouter();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: Colors.pageBg }}>
      <View style={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.md }}>
        <BackButton />
      </View>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: Spacing.xxl }}>
        <SevaIntro topPadding={Spacing.lg} />

        <Card padding="lg" style={{ marginTop: Spacing.xl }}>
          <Text style={[Typography.cardTitle, { color: Colors.textPrimary, marginBottom: Spacing.sm }]}>
            What is SEVA?
          </Text>
          <Text style={[Typography.body, { color: Colors.textSecondary, lineHeight: 20 }]}>
            {'Seva means selfless service. SEVA connects volunteers with local charities, so it’s easy to find ways to help, sign up for sessions, and sponsor what a charity needs, all in one place.'}
          </Text>
        </Card>

        {/* The story behind the logo */}
        <Card padding="lg" style={{ marginTop: Spacing.md }}>
          <View style={{ alignItems: 'center', marginBottom: Spacing.md }}>
            <Image
              source={require('../../assets/images/marigold-story.png')}
              style={{ width: 88, height: 88, borderRadius: 20 }}
              accessibilityLabel="The SEVA marigold logo"
            />
            <Text style={[Typography.cardTitle, { color: Colors.textPrimary, marginTop: Spacing.md }]}>
              The marigold in our logo
            </Text>
          </View>
          {LOGO_MEANING.map((row, i) => (
            <View
              key={row.title + i}
              style={{ flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md, marginTop: i === 0 ? 0 : Spacing.md }}
            >
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  backgroundColor: Colors.accentSoft,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ fontSize: row.mark === 'स' ? 20 : 17, lineHeight: 26, color: Colors.primary, fontWeight: '700' }}>
                  {row.mark}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                {row.mark !== 'स' && (
                  <Text style={[Typography.body, { color: Colors.textPrimary, fontWeight: '600' }]}>{row.title}</Text>
                )}
                <Text style={[Typography.body, { color: Colors.textSecondary, lineHeight: 20, marginTop: row.mark === 'स' ? 6 : 2 }]}>
                  {row.body}
                </Text>
              </View>
            </View>
          ))}
        </Card>

        <TouchableOpacity onPress={() => router.push('/volunteer-guide')} accessibilityRole="button">
          <Card padding="lg" style={{ marginTop: Spacing.md }}>
            <Text style={[Typography.cardTitle, { color: Colors.textPrimary, marginBottom: Spacing.xs }]}>
              {'New to volunteering? 🙋'}
            </Text>
            <Text style={[Typography.body, { color: Colors.primary, fontWeight: '600' }]}>
              {'How to use SEVA →'}
            </Text>
          </Card>
        </TouchableOpacity>

        <Card padding="lg" style={{ marginTop: Spacing.md }}>
          <Text style={[Typography.cardTitle, { color: Colors.textPrimary, marginBottom: Spacing.sm }]}>
            Questions or feedback?
          </Text>
          <Text style={[Typography.body, { color: Colors.textSecondary, lineHeight: 20, marginBottom: Spacing.sm }]}>
            {'We’d love to hear from you. Email us and we’ll get back to you.'}
          </Text>
          <TouchableOpacity
            onPress={() => Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('SEVA app')}`)}
            accessibilityRole="link"
          >
            <Text style={[Typography.body, { color: Colors.primary, fontWeight: '600' }]}>{SUPPORT_EMAIL}</Text>
          </TouchableOpacity>
        </Card>

        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: Spacing.lg, marginTop: Spacing.xl }}>
          <TouchableOpacity onPress={() => Linking.openURL(PRIVACY_POLICY_URL)} accessibilityRole="link">
            <Text style={[Typography.body, { color: Colors.primary, fontWeight: '600' }]}>Privacy Policy</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => Linking.openURL(TERMS_URL)} accessibilityRole="link">
            <Text style={[Typography.body, { color: Colors.primary, fontWeight: '600' }]}>Terms of Use</Text>
          </TouchableOpacity>
        </View>

        {!!version && (
          <Text style={[Typography.meta, { color: Colors.textTertiary, textAlign: 'center', marginTop: Spacing.xl }]}>
            {`Version ${version}`}
          </Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
