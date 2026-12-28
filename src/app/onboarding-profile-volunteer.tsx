import { useEffect, useState } from 'react';
import { View, ScrollView, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Screen, Button, Input, Card } from '@/components/ui';
import { AvatarUpload } from '@/components/AvatarUpload';
import { ThemedText } from '@/components/themed-text';
import { Spacing, Colors, BorderRadius } from '@/constants/design-tokens';
import { useAuth } from '@/context/auth-context';
import { haptics } from '@/lib/haptics';
import { supabase } from '@/lib/supabase';
import { isValidPhone } from '@/lib/phone';
import { SkillsPicker } from '@/components/Requirements';
import { MAX_CUSTOM_SKILLS } from '@/constants/requirements';

interface VolunteerProfile {
  id: string;
  full_name: string | null;
  phone: string | null;
  avatar_url: string | null;
  bio: string | null;
  location: string | null;
  skills: string[] | null;
  custom_skills: string[] | null;
  profile_completed: boolean;
}

export default function OnboardingProfileVolunteerScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const [profile, setProfile] = useState<VolunteerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Form fields
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [bio, setBio] = useState('');
  const [location, setLocation] = useState('');
  const [skills, setSkills] = useState<string[]>([]);
  const [customSkills, setCustomSkills] = useState<string[]>([]);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);

  useEffect(() => {
    fetchProfile();
  }, []);

  const fetchProfile = async () => {
    if (!session?.user.id) return;

    try {
      setLoading(true);
      const { data } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', session.user.id)
        .single();

      if (data) {
        setProfile(data);
        setFullName(data.full_name || '');
        setPhone(data.phone || '');
        setBio(data.bio || '');
        setLocation(data.location || '');
        setSkills(data.skills ?? []);
        setCustomSkills(data.custom_skills ?? []);
        setAvatarUrl(data.avatar_url);
      }
    } catch (err) {
      console.error('Error fetching profile:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSkip = async () => {
    await haptics.light();
    // Mark onboarding as done so the root layout doesn't send them back here
    // on every launch (same as the charity onboarding's skip).
    const { error: skipError } = await supabase
      .from('profiles')
      .update({ profile_completed: true })
      .eq('id', session?.user.id);
    if (skipError) console.error('Error marking profile completed:', skipError);

    router.replace('/(tabs)');
  };

  const handleSaveAndContinue = async () => {
    if (!session?.user.id || !fullName.trim()) {
      Alert.alert('Required', 'Please enter your full name');
      return;
    }

    if (!isValidPhone(phone)) {
      Alert.alert('Required', 'Please enter a valid phone number so charities can reach you');
      return;
    }

    if (!location.trim()) {
      Alert.alert('Required', 'Please enter your location, e.g. Harrow, London');
      return;
    }

    try {
      setSaving(true);
      await haptics.medium();

      const { error: updateError } = await supabase
        .from('profiles')
        .update({
          full_name: fullName.trim(),
          phone: phone.trim(),
          bio: bio.trim() || null,
          location: location.trim() || null,
          skills,
          custom_skills: customSkills,
          // Kept in step for the older app build that still reads these.
          can_drive: skills.includes('own_car'),
          can_drive_van: skills.includes('van'),
          profile_completed: true, // Mark onboarding as complete
        })
        .eq('id', session.user.id);

      if (updateError) throw updateError;

      await haptics.success();
      router.replace('/(tabs)');
    } catch (err: any) {
      console.error('Error saving profile:', err);
      await haptics.warning();
      Alert.alert('Error', err?.message || 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarUpdated = (newUrl: string) => {
    setAvatarUrl(newUrl);
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: Colors.cardBg }}>
        <Screen padding="lg">
          <ThemedText type="h2" style={{ color: Colors.textSecondary }}>
            Loading...
          </ThemedText>
        </Screen>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: Colors.cardBg }}>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: Spacing.lg,
          paddingVertical: Spacing.lg,
          gap: Spacing.xl,
        }}
      >
        {/* Header */}
        <View>
          <ThemedText
            type="h1"
            style={{
              marginBottom: Spacing.sm,
              color: Colors.textPrimary,
            }}
          >
            Welcome! 🌱
          </ThemedText>
          <ThemedText
            style={{
              color: Colors.textSecondary,
              fontSize: 14,
              lineHeight: 20,
            }}
          >
            Let's set up your volunteer profile. Your name and phone number are needed before you sign up for anything; the rest is optional.
          </ThemedText>
        </View>

        {/* Progress indicator */}
        <View
          style={{
            flexDirection: 'row',
            gap: Spacing.sm,
            alignItems: 'center',
          }}
        >
          <View
            style={{
              flex: 1,
              height: 4,
              backgroundColor: Colors.primary,
              borderRadius: 2,
            }}
          />
          <View
            style={{
              flex: 1,
              height: 4,
              backgroundColor: Colors.border,
              borderRadius: 2,
            }}
          />
        </View>

        {/* Avatar Upload */}
        <Card shadow="md" padding="lg">
          <ThemedText
            type="h3"
            style={{
              marginBottom: Spacing.lg,
              textAlign: 'center',
              color: Colors.textPrimary,
            }}
          >
            Your photo (optional)
          </ThemedText>
          <AvatarUpload
            currentAvatarUrl={avatarUrl}
            fullName={fullName || 'Volunteer'}
            userId={session?.user.id || ''}
            onAvatarUpdated={handleAvatarUpdated}
          />
        </Card>

        {/* Form Fields */}
        <View style={{ gap: Spacing.lg }}>
          {/* Full Name */}
          <Input
            label="Full name *"
            placeholder="Your name"
            value={fullName}
            onChangeText={setFullName}
          />

          {/* Phone */}
          <Input
            label="Phone number *"
            placeholder="e.g. 07700 900123"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
          />

          {/* Bio */}
          <Input
            label="Bio (optional)"
            placeholder="Tell charities about yourself"
            value={bio}
            onChangeText={setBio}
            multiline
            numberOfLines={3}
          />

          {/* Location */}
          <Input
            label="Location *"
            placeholder="e.g. Harrow, London"
            helperText="Your area, so charities nearby know where you are."
            value={location}
            onChangeText={setLocation}
          />
        </View>

        {/* Skills */}
        <Card shadow="sm" padding="lg">
          <ThemedText
            type="h3"
            style={{
              marginBottom: Spacing.lg,
              color: Colors.textPrimary,
            }}
          >
            Skills (optional)
          </ThemedText>

          <SkillsPicker
            skills={skills}
            onChangeSkills={setSkills}
            customSkills={customSkills}
            onChangeCustomSkills={setCustomSkills}
            maxCustom={MAX_CUSTOM_SKILLS}
          />
        </Card>

        {/* Action Buttons */}
        <View style={{ gap: Spacing.md }}>
          <Button
            label={saving ? 'Saving...' : 'Save and Continue'}
            onPress={handleSaveAndContinue}
            disabled={saving}
            variant="primary"
            size="lg"
          />
          <Button
            label="Skip for now"
            onPress={handleSkip}
            variant="ghost"
            size="lg"
          />
        </View>

        <View style={{ height: Spacing.xl }} />
      </ScrollView>
    </SafeAreaView>
  );
}
