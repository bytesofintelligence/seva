import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, ScrollView, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { AvatarUpload } from "@/components/AvatarUpload";
import { SevaIdModal } from "@/components/SevaIdModal";
import { ThemedText } from "@/components/themed-text";
import { Button, Card, Input, Screen, BackButton } from "@/components/ui";
import { BorderRadius, Colors, Spacing } from "@/constants/design-tokens";
import { useAuth } from "@/context/auth-context";
import { haptics } from "@/lib/haptics";
import { supabase } from "@/lib/supabase";
import { isValidPhone } from "@/lib/phone";
import { SkillsPicker } from "@/components/Requirements";
import { MAX_CUSTOM_SKILLS } from "@/constants/requirements";
import { useAutoSave, useSaveBeforeLeaving } from "@/hooks/use-auto-save";
import { AutoSaveStatus } from "@/components/AutoSaveStatus";
import { HiddenCharitiesList } from "@/components/BlockControls";

interface VolunteerForm {
  fullName: string;
  phone: string;
  bio: string;
  location: string;
  skills: string[];
  customSkills: string[];
}

// Why the form can't be saved yet, or null when it can.
const validateVolunteer = (f: VolunteerForm) =>
  !f.fullName.trim()
    ? "add your full name"
    : !isValidPhone(f.phone)
      ? "add a valid phone number so charities can reach you"
      : !f.location.trim()
        ? "add your location, e.g. Harrow, London"
        : null;

interface VolunteerProfile {
  id: string;
  full_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  location: string | null;
  skills: string[] | null;
  custom_skills: string[] | null;
}

export default function EditProfileVolunteerScreen() {
  const router = useRouter();
  const { session, signOut } = useAuth();
  const [profile, setProfile] = useState<VolunteerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Form fields
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [bio, setBio] = useState("");
  const [location, setLocation] = useState("");
  const [skills, setSkills] = useState<string[]>([]);
  const [customSkills, setCustomSkills] = useState<string[]>([]);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [showSevaId, setShowSevaId] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Every change saves itself a moment later (no Save button).
  const auto = useAutoSave<VolunteerForm>({
    value: { fullName, phone, bio, location, skills, customSkills },
    validate: validateVolunteer,
    save: async (f) => {
      if (!session?.user.id) throw new Error("You're signed out");
      const { error: updateError } = await supabase
        .from("profiles")
        .update({
          full_name: f.fullName.trim(),
          phone: f.phone.trim(),
          bio: f.bio.trim() || null,
          location: f.location.trim() || null,
          skills: f.skills,
          custom_skills: f.customSkills,
          // Kept in step for the older app build that still reads these.
          can_drive: f.skills.includes("own_car"),
          can_drive_van: f.skills.includes("van"),
          profile_completed: true,
        })
        .eq("id", session.user.id);
      if (updateError) throw updateError;
    },
  });
  // Back / swipe / Done: save anything pending, or ask if it can't be saved.
  const allowLeave = useSaveBeforeLeaving([auto]);

  useEffect(() => {
    if (!session?.user.id) {
      return;
    }

    fetchProfile();
  }, [session?.user.id]);

  const fetchProfile = async () => {
    if (!session?.user.id) return;

    try {
      setLoading(true);
      setError(null);

      const { data, error: fetchError } = await supabase
        .from("profiles")
        .select(
          "id, full_name, phone, avatar_url, bio, location, skills, custom_skills",
        )
        .eq("id", session.user.id)
        .single();

      if (fetchError) throw fetchError;

      setProfile(data);
      setFullName(data.full_name || "");
      setPhone(data.phone || "");
      setBio(data.bio || "");
      setLocation(data.location || "");
      setSkills(data.skills ?? []);
      setCustomSkills(data.custom_skills ?? []);
      setAvatarUrl(data.avatar_url);
      auto.reset({
        fullName: data.full_name || "",
        phone: data.phone || "",
        bio: data.bio || "",
        location: data.location || "",
        skills: data.skills ?? [],
        customSkills: data.custom_skills ?? [],
      });
    } catch (err: any) {
      console.error("Error fetching profile:", err);
      setError(err?.message || "Failed to load profile");
    } finally {
      setLoading(false);
    }
  };

  const handleAvatarUpdated = (newUrl: string) => {
    setAvatarUrl(newUrl);
  };

  const handleSignOut = async () => {
    await haptics.medium();
    await auto.flush();
    allowLeave();
    await signOut();
    router.replace('/login');
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete Account',
      'This will permanently delete your account and all your data. This action cannot be undone.\n\nAll your applications and signups will be automatically withdrawn.',
      [
        {
          text: 'Cancel',
          onPress: () => {},
          style: 'cancel',
        },
        {
          text: 'Delete My Account',
          onPress: confirmDeleteAccount,
          style: 'destructive',
        },
      ]
    );
  };

  const confirmDeleteAccount = async () => {
    try {
      setIsDeleting(true);
      await haptics.medium();

      if (!session?.user.id) {
        Alert.alert('Error', 'Unable to delete account');
        setIsDeleting(false);
        return;
      }

      // Remove the user's photos first. Storage files can only be deleted
      // through the Storage API, and delete_volunteer_account refuses to run
      // while any remain (migration 030) -- so a failure here stops the
      // deletion rather than leaving a photo behind an account that is gone.
      const userId = session.user.id;
      const { data: photos, error: listError } = await supabase.storage
        .from('avatars')
        .list(userId, { limit: 1000 });
      if (listError) throw listError;

      if (photos && photos.length > 0) {
        const { error: removeError } = await supabase.storage
          .from('avatars')
          .remove(photos.map((photo) => `${userId}/${photo.name}`));
        if (removeError) throw removeError;
      }

      // Call the RPC function to delete the account completely
      // This function withdraws all applications, deletes the profile, and deletes the auth user
      const { data, error: rpcError } = await supabase.rpc('delete_volunteer_account');

      if (rpcError) {
        throw rpcError;
      }

      if (data && !data.success) {
        throw new Error(data.error || 'Failed to delete account');
      }

      // Sign out and redirect (nothing left to save)
      await haptics.success();
      allowLeave();
      await signOut();
      router.replace('/login');

      Alert.alert('Account Deleted', 'Your account and all associated data have been permanently deleted.');
    } catch (err: any) {
      console.error('Error deleting account:', err);
      setIsDeleting(false);
      await haptics.warning();
      Alert.alert(
        'Error',
        err?.message || 'Failed to delete account. Please try again.'
      );
    }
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
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            marginBottom: Spacing.lg,
          }}
        >
          <BackButton />
          <ThemedText
            type="h3"
            style={{
              flex: 1,
              marginLeft: Spacing.md,
              color: Colors.textPrimary,
            }}
          >
            Edit Profile
          </ThemedText>
        </View>

        {/* Auto-save status: there's no Save button */}
        <View style={{ marginTop: -Spacing.lg }}>
          <AutoSaveStatus auto={auto} />
        </View>

        {/* Avatar Upload */}
        <Card shadow="md" padding="lg">
          <AvatarUpload
            currentAvatarUrl={avatarUrl}
            fullName={fullName || "Volunteer"}
            userId={session?.user.id || ""}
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

        {/* Error Message */}
        {error && (
          <View
            style={{
              backgroundColor: Colors.category.coral.text,
              paddingHorizontal: Spacing.md,
              paddingVertical: Spacing.sm,
              borderRadius: BorderRadius.md,
            }}
          >
            <ThemedText style={{ color: Colors.cardBg, fontSize: 12 }}>
              {error}
            </ThemedText>
          </View>
        )}

        {/* Done: changes are already saved (or saved now on the way out) */}
        <View style={{ gap: Spacing.sm }}>
          <Button
            label={auto.status === "saving" || auto.status === "pending" ? "Saving…" : "Done"}
            onPress={() => router.back()}
            variant="primary"
            size="lg"
          />
          <AutoSaveStatus auto={auto} align="center" />
        </View>

        {/* View SEVA ID Button */}
        <Button
          label="View SEVA ID"
          onPress={() => setShowSevaId(true)}
          variant="ghost"
          size="lg"
        />

        {/* Friendly walkthrough of the app */}
        <Button
          label="How to use SEVA"
          onPress={() => router.push('/volunteer-guide')}
          variant="ghost"
          size="lg"
        />

        {/* Charities they've hidden, with "Show again" (043) */}
        <HiddenCharitiesList />

        {/* Change Password */}
        <Button
          label="Change Password"
          onPress={() => router.push('/change-password')}
          variant="ghost"
          size="lg"
        />

        {/* Sign Out Button */}
        <Button
          label="Sign Out"
          onPress={handleSignOut}
          variant="danger"
          size="lg"
        />

        {/* Delete Account Button - Small text link style */}
        <View style={{ marginTop: Spacing.lg, paddingTop: Spacing.lg, borderTopWidth: 1, borderTopColor: '#FFE5E5' }}>
          <TouchableOpacity
            onPress={handleDeleteAccount}
            disabled={isDeleting}
            style={{ paddingVertical: Spacing.md }}
          >
            <ThemedText
              style={{
                textAlign: 'center',
                color: '#D85A30',
                fontSize: 13,
                fontWeight: '500',
              }}
            >
              {isDeleting ? 'Deleting account...' : 'Delete account'}
            </ThemedText>
          </TouchableOpacity>
        </View>

        <View style={{ height: Spacing.xl }} />
      </ScrollView>

      {/* SEVA ID Modal */}
      <SevaIdModal
        visible={showSevaId}
        userId={session?.user.id || ""}
        fullName={fullName}
        avatarUrl={avatarUrl}
        onClose={() => setShowSevaId(false)}
      />
    </SafeAreaView>
  );
}
