// About SEVA: the same logo, सेवा and four pillars as the landing screen,
// for signed-in volunteers and coordinators (tap the logo next to "SEVA").

import { Linking, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackButton, Card } from '@/components/ui';
import { SevaIntro } from '@/components/SevaIntro';
import { Colors, Spacing, Typography } from '@/constants/design-tokens';
import { PRIVACY_POLICY_URL, SUPPORT_EMAIL, TERMS_URL } from '@/constants/support';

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
