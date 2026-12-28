// Waiting for approval: shown to someone who signed up as a charity
// coordinator until the SEVA team approves (or rejects) the application.
// They can't reach volunteer onboarding or Browse from here.

import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, ScrollView, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, Card } from '@/components/ui';
import { BorderRadius, Colors, Spacing, Typography } from '@/constants/design-tokens';
import { SUPPORT_EMAIL } from '@/constants/support';
import { useAuth } from '@/context/auth-context';
import { useAutoRefresh } from '@/hooks/use-auto-refresh';
import { CharityApplication, acknowledgeRejection, latestCharityApplication } from '@/lib/charity-application';
import { haptics } from '@/lib/haptics';

export default function CharityPendingScreen() {
  const router = useRouter();
  const { user, signOut, refreshRole } = useAuth();
  const [application, setApplication] = useState<CharityApplication | null>(null);
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Going to /landing re-runs the app's sign-in routing, which now sends an
  // approved account on to charity setup (or a volunteer to onboarding).
  const continueIntoApp = () => router.replace('/landing');

  // Look up the application; move on once it's approved. State is only set
  // after the answer arrives, so this is safe to run from effects.
  const runCheck = async (): Promise<'pending' | 'moved-on' | 'rejected' | 'error'> => {
    if (!user?.id) return 'error';
    try {
      const app = await latestCharityApplication(user.id);
      setApplication(app);
      if (!app || app.status === 'approved') {
        await refreshRole();
        await haptics.success();
        continueIntoApp();
        return 'moved-on';
      }
      return app.status;
    } catch {
      return 'error';
    }
  };

  // First check when the screen opens (started from a callback, so state
  // only changes once the answer is back).
  useEffect(() => {
    const timer = setTimeout(runCheck, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);
  // Also when the app comes back to the screen, and every few minutes.
  useAutoRefresh(runCheck);

  const checkAgain = async () => {
    setChecking(true);
    setNotice(null);
    const result = await runCheck();
    setChecking(false);
    if (result === 'pending') setNotice('Not approved yet. We’ll let you in as soon as it is.');
    if (result === 'error') setNotice('Couldn’t check just now. Please try again in a moment.');
  };

  const contactUs = () =>
    Linking.openURL(
      `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
        `Charity account: ${application?.requested_org_name || 'my application'}`
      )}`
    );

  const logOut = async () => {
    await signOut();
    router.replace('/login');
  };

  const continueAsVolunteer = async () => {
    if (!user?.id) return;
    await acknowledgeRejection(user.id);
    continueIntoApp();
  };

  const org = application?.requested_org_name?.trim();
  const rejected = application?.status === 'rejected';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: Colors.pageBg }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, padding: Spacing.lg, justifyContent: 'center', gap: Spacing.lg }}>
        <View style={{ alignItems: 'center', gap: Spacing.md }}>
          <Image
            source={require('../../assets/images/logo.png')}
            style={{ width: 72, height: 72, borderRadius: BorderRadius.xl }}
            accessibilityLabel="SEVA marigold logo"
          />
          <Text style={[Typography.screenTitle, { color: Colors.textPrimary, textAlign: 'center' }]}>
            {rejected ? 'We couldn’t approve this charity account' : 'Thanks for applying!'}
          </Text>
        </View>

        {!application ? (
          <ActivityIndicator color={Colors.primary} />
        ) : (
          <Card padding="lg">
            {rejected ? (
              <>
                <Text style={[Typography.body, { color: Colors.textSecondary, lineHeight: 20 }]}>
                  {`We weren’t able to approve ${org || 'this charity'} as a charity account on SEVA.`}
                </Text>
                {!!application.review_note && (
                  <Text style={[Typography.body, { color: Colors.textPrimary, lineHeight: 20, marginTop: Spacing.md }]}>
                    {application.review_note}
                  </Text>
                )}
                <Text style={[Typography.body, { color: Colors.textSecondary, lineHeight: 20, marginTop: Spacing.md }]}>
                  {'If you think this is a mistake, email us and we’ll take another look. You’re also welcome to use SEVA as a volunteer.'}
                </Text>
              </>
            ) : (
              <>
                <Text style={[Typography.body, { color: Colors.textSecondary, lineHeight: 20 }]}>
                  {`We’re checking ${org || 'your charity'}’s details before your coordinator account goes live. This usually takes a day or two.`}
                </Text>
                <Text style={[Typography.body, { color: Colors.textSecondary, lineHeight: 20, marginTop: Spacing.md }]}>
                  {'Once it’s approved, open SEVA and you’ll go straight to setting up your charity’s page. Nothing else to do until then.'}
                </Text>
                {!!user?.email && (
                  <Text style={[Typography.meta, { color: Colors.textTertiary, marginTop: Spacing.md }]}>
                    {`Signed in as ${user.email}`}
                  </Text>
                )}
              </>
            )}
          </Card>
        )}

        {!!notice && (
          <Text style={[Typography.meta, { color: Colors.textSecondary, textAlign: 'center' }]}>{notice}</Text>
        )}

        <View style={{ gap: Spacing.sm }}>
          {rejected ? (
            <Button label="Use SEVA as a volunteer" onPress={continueAsVolunteer} variant="primary" size="lg" />
          ) : (
            <Button
              label={checking ? 'Checking…' : 'Check again'}
              onPress={checkAgain}
              disabled={checking}
              variant="primary"
              size="lg"
            />
          )}
          <Button label="Contact us" onPress={contactUs} variant="ghost" size="lg" />
          <Button label="Log out" onPress={logOut} variant="ghost" size="lg" />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
