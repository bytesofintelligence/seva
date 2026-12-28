import { useState } from 'react';
import {
  KeyboardAvoidingView,
  ScrollView,
  TouchableOpacity,
  Platform,
  View,
  Linking,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAuth } from '@/context/auth-context';
import { Button, Input, PasswordInput, Card, BackButton } from '@/components/ui';
import { ThemedText } from '@/components/themed-text';
import { Spacing, Colors, BorderRadius } from '@/constants/design-tokens';
import { haptics } from '@/lib/haptics';
import { Check } from 'lucide-react-native';
import { PRIVACY_POLICY_URL, TERMS_URL } from '@/constants/support';
import {
  PASSWORD_MIN_LENGTH,
  isValidEmail,
  logAuthError,
  toFriendlyAuthError,
  validatePassword,
} from '@/lib/auth-errors';

type UserRole = 'volunteer' | 'charity';

export default function SignupScreen() {
  const router = useRouter();
  const { signUp } = useAuth();
  const [role, setRole] = useState<UserRole | null>(null);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  // Apple requires agreeing to the Terms (no tolerance for objectionable content).
  const [agreed, setAgreed] = useState(false);

  const handleSignup = async () => {
    // Second guard against a double-tap creating two signup requests.
    if (loading) return;

    if (!role) {
      setError('Please select your role');
      await haptics.warning();
      return;
    }

    if (!fullName.trim()) {
      setError('Please enter your full name');
      await haptics.warning();
      return;
    }

    if (!email || !password || !confirmPassword) {
      setError('Please fill in all fields');
      await haptics.warning();
      return;
    }

    if (!isValidEmail(email)) {
      setError('Please enter a valid email address');
      await haptics.warning();
      return;
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match');
      await haptics.warning();
      return;
    }

    const passwordCheck = validatePassword(password);
    if (!passwordCheck.ok) {
      setError(passwordCheck.message!);
      await haptics.warning();
      return;
    }

    if (!agreed) {
      setError('Please agree to the Terms of Use and Privacy Policy to continue');
      await haptics.warning();
      return;
    }

    setLoading(true);
    setError('');
    try {
      await haptics.medium();
      const { needsVerification } = await signUp(email, password, {
        // When they agreed, kept with the account.
        data: { role, full_name: fullName.trim(), terms_accepted_at: new Date().toISOString() },
      });
      await haptics.success();

      if (needsVerification) {
        // Supabase withheld the session pending email confirmation — this is
        // the expected path with "Confirm email" on. Nothing in the app marks
        // the account verified; only opening the emailed link can.
        router.replace({ pathname: '/verify-email', params: { email: email.trim() } });
        return;
      }

      // "Confirm email" is disabled on the project, so a session was issued
      // immediately. Let the root layout route onward to onboarding.
    } catch (err) {
      logAuthError('signup', err);
      const friendly = toFriendlyAuthError(err);
      setError(friendly.message);
      await haptics.warning();
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: Colors.cardBg }}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: Spacing.lg,
            paddingVertical: Spacing.sm,
            paddingBottom: Spacing.xxl * 2,
            minHeight: '100%',
          }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Back Button */}
          <View>
            <BackButton style={{ marginBottom: Spacing.sm }} />

            {/* Header */}
            <View style={{ marginBottom: Spacing.md, alignItems: 'center' }}>
              <ThemedText
                type="h1"
                style={{
                  marginBottom: Spacing.xs,
                  color: Colors.primary,
                  fontSize: 28,
                }}
              >
                Join SEVA
              </ThemedText>
              <ThemedText
                style={{
                  color: Colors.textSecondary,
                  fontSize: 12,
                  textAlign: 'center',
                }}
              >
                Start making an impact
              </ThemedText>
            </View>

            {/* Role Selection */}
            <Card padding="md" style={{ marginBottom: Spacing.sm }}>
              <ThemedText
                style={{
                  color: Colors.textSecondary,
                  fontSize: 11,
                  marginBottom: Spacing.sm,
                }}
              >
                WHO ARE YOU?
              </ThemedText>

              <View style={{ gap: Spacing.xs }}>
                <TouchableOpacity
                  onPress={() => {
                    setRole('volunteer');
                    haptics.light();
                  }}
                  style={{
                    paddingVertical: Spacing.sm,
                    paddingHorizontal: Spacing.md,
                    borderRadius: BorderRadius.md,
                    backgroundColor:
                      role === 'volunteer'
                        ? Colors.primary
                        : Colors.surfaceMuted,
                  }}
                >
                  <ThemedText
                    style={{
                      color:
                        role === 'volunteer'
                          ? Colors.cardBg
                          : Colors.textPrimary,
                      fontWeight: '600',
                      textAlign: 'center',
                      fontSize: 13,
                    }}
                  >
                    🌱 I want to volunteer
                  </ThemedText>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => {
                    setRole('charity');
                    haptics.light();
                  }}
                  style={{
                    paddingVertical: Spacing.sm,
                    paddingHorizontal: Spacing.md,
                    borderRadius: BorderRadius.md,
                    backgroundColor:
                      role === 'charity'
                        ? Colors.primary
                        : Colors.surfaceMuted,
                  }}
                >
                  <ThemedText
                    style={{
                      color:
                        role === 'charity'
                          ? Colors.cardBg
                          : Colors.textPrimary,
                      fontWeight: '600',
                      textAlign: 'center',
                      fontSize: 13,
                    }}
                  >
                    🏢 I represent a charity
                  </ThemedText>
                </TouchableOpacity>
              </View>
            </Card>

            {/* Form Card */}
            <Card shadow="md" padding="md" style={{ marginBottom: Spacing.md }}>
              {role === 'charity' && (
                <ThemedText
                  style={{
                    color: Colors.textSecondary,
                    fontSize: 12,
                    marginBottom: Spacing.md,
                    fontStyle: 'italic',
                  }}
                >
                  Please enter your details as the coordinator managing this charity account.
                  {'\n\n'}
                  Coordinator access is approved by the SEVA team, usually within a day or
                  two. After you verify your email you&apos;ll see a waiting screen until then.
                </ThemedText>
              )}

              <Input
                label={role === 'charity' ? 'Your full name *' : 'Full name *'}
                placeholder={role === 'charity' ? 'John Smith' : 'Jane Doe'}
                value={fullName}
                onChangeText={setFullName}
                autoCapitalize="words"
                editable={!loading}
              />

              <Input
                label="Email *"
                placeholder="you@example.com"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                editable={!loading}
              />

              <PasswordInput
                label="Password *"
                placeholder="••••••••"
                value={password}
                onChangeText={setPassword}
                editable={!loading}
                autoCapitalize="none"
                autoComplete="new-password"
                textContentType="newPassword"
                helperText={`At least ${PASSWORD_MIN_LENGTH} characters, with letters and numbers`}
              />

              <PasswordInput
                label="Confirm password *"
                placeholder="••••••••"
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                editable={!loading}
              />

              {error ? (
                <View
                  style={{
                    backgroundColor: Colors.category.coral.text,
                    padding: Spacing.sm,
                    borderRadius: 8,
                    marginTop: Spacing.sm,
                  }}
                >
                  <ThemedText style={{ color: Colors.cardBg, fontSize: 12 }}>
                    {error}
                  </ThemedText>
                </View>
              ) : null}

              {/* Agree to the Terms and Privacy Policy (required) */}
              <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm, marginTop: Spacing.md }}>
                <TouchableOpacity
                  onPress={() => setAgreed((a) => !a)}
                  disabled={loading}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: agreed }}
                  accessibilityLabel="I agree to the Terms of Use and Privacy Policy"
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 6,
                    borderWidth: 2,
                    borderColor: agreed ? Colors.primary : Colors.border,
                    backgroundColor: agreed ? Colors.primary : Colors.cardBg,
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginTop: 1,
                  }}
                >
                  {agreed && <Check size={16} color={Colors.cardBg} strokeWidth={3} />}
                </TouchableOpacity>
                <ThemedText style={{ flex: 1, color: Colors.textSecondary, fontSize: 13, lineHeight: 19 }}>
                  {'I agree to the '}
                  <ThemedText
                    style={{ color: Colors.primary, fontSize: 13, fontWeight: '600', textDecorationLine: 'underline' }}
                    onPress={() => Linking.openURL(TERMS_URL)}
                  >
                    Terms of Use
                  </ThemedText>
                  {' and '}
                  <ThemedText
                    style={{ color: Colors.primary, fontSize: 13, fontWeight: '600', textDecorationLine: 'underline' }}
                    onPress={() => Linking.openURL(PRIVACY_POLICY_URL)}
                  >
                    Privacy Policy
                  </ThemedText>
                  {'. SEVA has no tolerance for offensive content or abusive behaviour.'}
                </ThemedText>
              </View>
            </Card>
          </View>

          {/* Bottom section: Sign up button and login link */}
          <View style={{ gap: Spacing.sm }}>
            <Button
              label={loading ? 'Creating...' : 'Sign Up'}
              onPress={handleSignup}
              disabled={loading || !agreed}
              variant="primary"
              size="lg"
            />

            <TouchableOpacity
              onPress={() => router.push('/login')}
              disabled={loading}
              style={{ alignItems: 'center' }}
            >
              <ThemedText style={{ color: Colors.textSecondary, fontSize: 12, textAlign: 'center' }}>
                Have an account?{' '}
                <ThemedText
                  style={{
                    color: Colors.primary,
                    fontSize: 12,
                    fontWeight: '600',
                  }}
                >
                  Log in
                </ThemedText>
              </ThemedText>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
