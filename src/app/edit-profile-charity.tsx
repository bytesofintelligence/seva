import { useEffect, useState } from 'react';
import { View, ScrollView, TouchableOpacity, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Screen, Button, Input, Card, BackButton } from '@/components/ui';
import { AvatarUpload } from '@/components/AvatarUpload';
import { ThemedText } from '@/components/themed-text';
import { Spacing, Colors, BorderRadius } from '@/constants/design-tokens';
import { useAuth } from '@/context/auth-context';
import { haptics } from '@/lib/haptics';
import { supabase } from '@/lib/supabase';
import { withRoleGuard } from '@/components/auth/RoleGate';
import { SUPPORT_EMAIL } from '@/constants/support';
import { useAutoSave, useSaveBeforeLeaving } from '@/hooks/use-auto-save';
import { AutoSaveStatus } from '@/components/AutoSaveStatus';
import { BlockedVolunteersList } from '@/components/BlockControls';

interface CharityProfile {
  id: string;
  name: string;
  avatar_url: string | null;
  mission: string | null;
  description: string | null;
  website: string | null;
  contact_name: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  operating_areas?: string | null;
  how_it_works?: string | null;
  key_services?: string | null;
  volunteer_requirements?: string | null;
  charity_reg_status?: string | null;
  charity_number?: string | null;
  charity_country?: string | null;
  instagram_handle?: string | null;
  twitter_handle?: string | null;
  facebook_url?: string | null;
}

function formatSortCode(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 6);
  const parts = [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 6)].filter(Boolean);
  return parts.join('-');
}

type CharityRegStatus = 'uk-registered' | 'international' | 'not-registered' | null;

interface CharityForm {
  name: string;
  mission: string;
  description: string;
  website: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  operatingAreas: string;
  howItWorks: string;
  keyServices: string;
  volunteerRequirements: string;
  charityRegStatus: CharityRegStatus;
  charityNumber: string;
  charityCountry: string;
  instagramHandle: string;
  twitterHandle: string;
  facebookUrl: string;
}

interface BankForm {
  accountName: string;
  sortCode: string;
  accountNumber: string;
}

const validateCharity = (f: CharityForm) => (!f.name.trim() ? 'add your organisation name' : null);

// Bank details save only when complete, or when all three are cleared
// (which removes them). Half-typed numbers are never stored.
const bankIsEmpty = (b: BankForm) => !b.accountName.trim() && !b.sortCode.trim() && !b.accountNumber.trim();
const validateBank = (b: BankForm) => {
  if (bankIsEmpty(b)) return null;
  if (!b.accountName.trim()) return 'add the bank account name';
  if (!/^\d{2}-\d{2}-\d{2}$/.test(b.sortCode)) return 'the sort code needs 6 digits';
  if (!/^\d{8}$/.test(b.accountNumber)) return 'the account number needs 8 digits';
  return null;
};

function EditProfileCharityScreen() {
  const router = useRouter();
  const { session, signOut } = useAuth();
  const [charity, setCharity] = useState<CharityProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Form fields
  const [name, setName] = useState('');
  const [mission, setMission] = useState('');
  const [description, setDescription] = useState('');
  const [website, setWebsite] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [operatingAreas, setOperatingAreas] = useState('');
  const [howItWorks, setHowItWorks] = useState('');
  const [keyServices, setKeyServices] = useState('');
  const [volunteerRequirements, setVolunteerRequirements] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [charityRegStatus, setCharityRegStatus] = useState<CharityRegStatus>(null);
  const [charityNumber, setCharityNumber] = useState('');
  const [charityCountry, setCharityCountry] = useState('');
  const [instagramHandle, setInstagramHandle] = useState('');
  const [twitterHandle, setTwitterHandle] = useState('');
  const [facebookUrl, setFacebookUrl] = useState('');
  const [bankAccountName, setBankAccountName] = useState('');
  const [bankSortCode, setBankSortCode] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');

  // Changes save themselves a moment later (no Save button).
  const auto = useAutoSave<CharityForm>({
    value: {
      name, mission, description, website, contactName, contactEmail, contactPhone,
      operatingAreas, howItWorks, keyServices, volunteerRequirements,
      charityRegStatus, charityNumber, charityCountry, instagramHandle, twitterHandle, facebookUrl,
    },
    validate: validateCharity,
    save: async (f) => {
      if (!session?.user.id || !charity?.id) throw new Error('missing charity information');
      const { error: updateError } = await supabase
        .from('charities')
        .update({
          name: f.name.trim(),
          mission: f.mission.trim() || null,
          description: f.description.trim() || null,
          website: f.website.trim() || null,
          contact_name: f.contactName.trim() || null,
          contact_email: f.contactEmail.trim() || null,
          contact_phone: f.contactPhone.trim() || null,
          operating_areas: f.operatingAreas.trim() || null,
          how_it_works: f.howItWorks.trim() || null,
          key_services: f.keyServices.trim() || null,
          volunteer_requirements: f.volunteerRequirements.trim() || null,
          charity_reg_status: f.charityRegStatus || null,
          charity_number: f.charityRegStatus && f.charityNumber.trim() ? f.charityNumber.trim() : null,
          charity_country:
            f.charityRegStatus === 'international' && f.charityCountry.trim() ? f.charityCountry.trim() : null,
          instagram_handle: f.instagramHandle.trim() || null,
          twitter_handle: f.twitterHandle.trim() || null,
          facebook_url: f.facebookUrl.trim() || null,
        })
        .eq('id', charity.id)
        .eq('owner_id', session.user.id);
      if (updateError) throw updateError;

      await supabase.from('profiles').update({ profile_completed: true }).eq('id', session.user.id);
    },
  });

  const bankAuto = useAutoSave<BankForm>({
    value: { accountName: bankAccountName, sortCode: bankSortCode, accountNumber: bankAccountNumber },
    validate: validateBank,
    save: async (b) => {
      if (!charity?.id) throw new Error('missing charity information');
      const { error: bankError } = bankIsEmpty(b)
        ? await supabase.from('charity_bank_details').delete().eq('charity_id', charity.id)
        : await supabase.from('charity_bank_details').upsert({
            charity_id: charity.id,
            bank_account_name: b.accountName.trim(),
            bank_sort_code: b.sortCode.trim(),
            bank_account_number: b.accountNumber.trim(),
            updated_at: new Date().toISOString(),
          });
      if (bankError) throw bankError;
    },
  });

  // Back / swipe / Done: save anything pending, or ask if it can't be saved.
  const allowLeave = useSaveBeforeLeaving([auto, bankAuto]);

  useEffect(() => {
    fetchCharity();
  }, []);

  const fetchCharity = async () => {
    if (!session?.user.id) return;

    try {
      setLoading(true);
      setError(null);

      // Fetch charity owned by this user
      const { data, error: fetchError } = await supabase
        .from('charities')
        .select('id, name, avatar_url, mission, description, website, contact_name, contact_email, contact_phone, operating_areas, how_it_works, key_services, volunteer_requirements, charity_reg_status, charity_number, charity_country, instagram_handle, twitter_handle, facebook_url')
        .eq('owner_id', session.user.id)
        .single();

      if (fetchError) throw fetchError;

      if (!data) {
        setError('Charity not found');
        return;
      }

      setCharity(data);
      setName(data.name || '');
      setMission(data.mission || '');
      setDescription(data.description || '');
      setWebsite(data.website || '');
      setContactName(data.contact_name || '');
      setContactEmail(data.contact_email || '');
      setContactPhone(data.contact_phone || '');
      setOperatingAreas(data.operating_areas || '');
      setHowItWorks(data.how_it_works || '');
      setKeyServices(data.key_services || '');
      setVolunteerRequirements(data.volunteer_requirements || '');
      setAvatarUrl(data.avatar_url);
      setCharityRegStatus((data.charity_reg_status || null) as CharityRegStatus);
      setCharityNumber(data.charity_number || '');
      setCharityCountry(data.charity_country || '');
      setInstagramHandle(data.instagram_handle || '');
      setTwitterHandle(data.twitter_handle || '');
      setFacebookUrl(data.facebook_url || '');

      // Bank details live in their own owner-only table (see SECURITY.md).
      const { data: bank, error: bankError } = await supabase
        .from('charity_bank_details')
        .select('bank_account_name, bank_sort_code, bank_account_number')
        .eq('charity_id', data.id)
        .maybeSingle();
      if (bankError) throw bankError;

      setBankAccountName(bank?.bank_account_name || '');
      setBankSortCode(bank?.bank_sort_code || '');
      setBankAccountNumber(bank?.bank_account_number || '');

      // What was loaded counts as saved.
      auto.reset({
        name: data.name || '',
        mission: data.mission || '',
        description: data.description || '',
        website: data.website || '',
        contactName: data.contact_name || '',
        contactEmail: data.contact_email || '',
        contactPhone: data.contact_phone || '',
        operatingAreas: data.operating_areas || '',
        howItWorks: data.how_it_works || '',
        keyServices: data.key_services || '',
        volunteerRequirements: data.volunteer_requirements || '',
        charityRegStatus: (data.charity_reg_status || null) as CharityRegStatus,
        charityNumber: data.charity_number || '',
        charityCountry: data.charity_country || '',
        instagramHandle: data.instagram_handle || '',
        twitterHandle: data.twitter_handle || '',
        facebookUrl: data.facebook_url || '',
      });
      bankAuto.reset({
        accountName: bank?.bank_account_name || '',
        sortCode: bank?.bank_sort_code || '',
        accountNumber: bank?.bank_account_number || '',
      });
    } catch (err: any) {
      console.error('Error fetching charity:', err);
      setError(err?.message || 'Failed to load charity profile');
    } finally {
      setLoading(false);
    }
  };

  const handleAvatarUpdated = async (newUrl: string) => {
    setAvatarUrl(newUrl);
    // Also update the charity's avatar_url in the database
    if (charity?.id && session?.user.id) {
      try {
        await supabase
          .from('charities')
          .update({ avatar_url: newUrl })
          .eq('id', charity.id)
          .eq('owner_id', session.user.id);
      } catch (err) {
        console.error('Error updating avatar in DB:', err);
      }
    }
  };

  const handleSignOut = async () => {
    await haptics.medium();
    await Promise.all([auto.flush(), bankAuto.flush()]);
    allowLeave();
    await signOut();
    router.replace('/login');
  };

  // Delete the charity and this account, in the app (Apple 5.1.1(v)).
  // Two clear warnings first: it can't be undone.
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete your charity account?',
      `This permanently deletes ${charity?.name || 'your charity'} and your login: every session, weekly series, sponsorship item and photo, and every volunteer's sign-up and pledge to them.\n\n` +
        `Volunteers signed up to upcoming sessions won't be told automatically, so let them know first. If you claim Gift Aid, save the donors' declarations from your sponsorship items before deleting.\n\n` +
        'This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Continue',
          style: 'destructive',
          onPress: () =>
            Alert.alert(
              'Are you sure?',
              `${charity?.name || 'Your charity'} and everything in it will be deleted straight away. There's no way to get it back.`,
              [
                { text: 'Keep my account', style: 'cancel' },
                { text: 'Delete permanently', style: 'destructive', onPress: confirmDeleteAccount },
              ]
            ),
        },
      ]
    );
  };

  // Every file under a Storage folder (in pages), so none are left behind.
  const removeFolder = async (bucket: string, folder: string) => {
    for (;;) {
      const { data, error: listError } = await supabase.storage.from(bucket).list(folder, { limit: 100 });
      if (listError) throw listError;
      if (!data || data.length === 0) return;
      const { error: removeError } = await supabase.storage
        .from(bucket)
        .remove(data.map((f) => `${folder}/${f.name}`));
      if (removeError) throw removeError;
      if (data.length < 100) return;
    }
  };

  const confirmDeleteAccount = async () => {
    if (!session?.user.id || !charity?.id) return;
    setIsDeleting(true);
    try {
      await haptics.medium();
      // Photos first: Storage files can only be removed through Storage, and
      // the database refuses to delete the account while any remain (043).
      await removeFolder('avatars', session.user.id);
      await removeFolder('opportunity-photos', charity.id);

      const { data, error: rpcError } = await supabase.rpc('delete_charity_account');
      if (rpcError) throw rpcError;
      if (data && !data.success) throw new Error(data.error || 'Could not delete your account');

      await haptics.success();
      allowLeave();
      await signOut();
      router.replace('/login');
      Alert.alert('Account deleted', 'Your charity and account have been permanently deleted.');
    } catch (err: any) {
      console.error('Error deleting charity account:', err);
      setIsDeleting(false);
      await haptics.warning();
      Alert.alert(
        "Couldn't delete your account",
        `${err?.message || 'Please try again.'}\n\nIf it keeps happening, email ${SUPPORT_EMAIL}.`
      );
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: Colors.pageBg }}>
        <Screen>
          <ThemedText type="h2" style={{ color: Colors.textSecondary }}>
            Loading...
          </ThemedText>
        </Screen>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: Colors.pageBg }}>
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
            flexDirection: 'row',
            alignItems: 'center',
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
        <Card padding="lg">
          <AvatarUpload
            currentAvatarUrl={avatarUrl}
            fullName={name || 'Charity'}
            userId={session?.user.id || ''}
            onAvatarUpdated={handleAvatarUpdated}
          />
        </Card>

        {/* Form Fields */}
        <View style={{ gap: Spacing.lg }}>
          {/* Organisation Name */}
          <Input
            label="Organisation name"
            placeholder="Your charity or organisation"
            value={name}
            onChangeText={setName}
          />

          {/* Mission */}
          <Input
            label="Mission (optional)"
            placeholder="What's your mission?"
            value={mission}
            onChangeText={setMission}
            multiline
            numberOfLines={2}
          />

          {/* Description */}
          <Input
            label="Description (optional)"
            placeholder="Tell volunteers what you do"
            value={description}
            onChangeText={setDescription}
            multiline
            numberOfLines={4}
          />

          {/* Website */}
          <Input
            label="Website (optional)"
            placeholder="https://yourorganisation.org"
            value={website}
            onChangeText={setWebsite}
            keyboardType="url"
          />

          {/* Point of contact */}
          <Input
            label="Point of contact (optional)"
            placeholder="e.g. Priya Desai"
            value={contactName}
            onChangeText={setContactName}
            autoComplete="name"
          />

          {/* Contact Email */}
          <Input
            label="Contact email (optional)"
            placeholder="contact@yourorganisation.org"
            value={contactEmail}
            onChangeText={setContactEmail}
            keyboardType="email-address"
          />

          {/* Contact Phone */}
          <Input
            label="Contact phone (optional)"
            placeholder="Your phone number"
            value={contactPhone}
            onChangeText={setContactPhone}
            keyboardType="phone-pad"
          />

          {/* Operating Areas */}
          <Input
            label="Where you operate (optional)"
            placeholder="e.g., London, UK; Manchester, UK; Online"
            value={operatingAreas}
            onChangeText={setOperatingAreas}
            multiline
            numberOfLines={2}
          />

          {/* How It Works */}
          <Input
            label="How it works (optional)"
            placeholder="Describe your operational process and what volunteers will do"
            value={howItWorks}
            onChangeText={setHowItWorks}
            multiline
            numberOfLines={3}
          />

          {/* Key Services */}
          <Input
            label="Key services (optional)"
            placeholder="e.g., Food distribution, Community support, Mentoring, Training"
            value={keyServices}
            onChangeText={setKeyServices}
            multiline
            numberOfLines={2}
          />

          {/* Volunteer Requirements */}
          <Input
            label="Volunteer requirements (optional)"
            placeholder="Any training, experience, or skills needed? DBS check? Age restrictions?"
            value={volunteerRequirements}
            onChangeText={setVolunteerRequirements}
            multiline
            numberOfLines={3}
          />

          {/* Charity Registration Status */}
          <View>
            <ThemedText
              style={{
                color: Colors.textPrimary,
                fontSize: 13,
                fontWeight: '500',
                marginBottom: Spacing.sm,
              }}
            >
              Are you a registered charity? (optional)
            </ThemedText>
            <View style={{ gap: Spacing.xs }}>
              {(['uk-registered', 'international', 'not-registered'] as const).map((status) => (
                <TouchableOpacity
                  key={status}
                  onPress={() => setCharityRegStatus(status)}
                  style={{
                    paddingVertical: Spacing.sm,
                    paddingHorizontal: Spacing.md,
                    borderRadius: BorderRadius.md,
                    backgroundColor:
                      charityRegStatus === status
                        ? Colors.primary
                        : Colors.surfaceMuted,
                    borderWidth: 1,
                    borderColor:
                      charityRegStatus === status
                        ? Colors.primary
                        : Colors.border,
                  }}
                >
                  <ThemedText
                    style={{
                      color:
                        charityRegStatus === status
                          ? Colors.cardBg
                          : Colors.textPrimary,
                      fontWeight: charityRegStatus === status ? '600' : '500',
                      textAlign: 'center',
                      fontSize: 13,
                    }}
                  >
                    {status === 'uk-registered'
                      ? 'UK Registered'
                      : status === 'international'
                        ? 'International'
                        : 'Not Registered'}
                  </ThemedText>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* Charity Number (conditionally shown) */}
          {charityRegStatus && (
            <Input
              label={
                charityRegStatus === 'uk-registered'
                  ? 'Charity Number (optional)'
                  : 'Charity Registration Number (optional)'
              }
              placeholder={
                charityRegStatus === 'uk-registered'
                  ? 'e.g., 1234567'
                  : 'e.g., ABC123456'
              }
              value={charityNumber}
              onChangeText={setCharityNumber}
            />
          )}

          {/* Country (conditionally shown for international) */}
          {charityRegStatus === 'international' && (
            <Input
              label="Country (optional)"
              placeholder="e.g., Canada, Australia"
              value={charityCountry}
              onChangeText={setCharityCountry}
            />
          )}

          {/* Social Media Section */}
          <View style={{ marginTop: Spacing.lg }}>
            <ThemedText
              style={{
                color: Colors.textSecondary,
                fontSize: 11,
                fontWeight: '600',
                marginBottom: Spacing.md,
                textTransform: 'uppercase',
              }}
            >
              Social Media (optional)
            </ThemedText>

            {/* Instagram */}
            <Input
              label="Instagram Handle"
              placeholder="e.g., oxfam (without @)"
              value={instagramHandle}
              onChangeText={setInstagramHandle}
            />

            {/* Twitter */}
            <Input
              label="Twitter Handle"
              placeholder="e.g., oxfam (without @)"
              value={twitterHandle}
              onChangeText={setTwitterHandle}
            />

            {/* Facebook */}
            <Input
              label="Facebook URL"
              placeholder="e.g., https://facebook.com/oxfam"
              value={facebookUrl}
              onChangeText={setFacebookUrl}
              keyboardType="url"
            />
          </View>

          {/* Bank Details Section */}
          <View style={{ marginTop: Spacing.lg }}>
            <ThemedText
              style={{
                color: Colors.textSecondary,
                fontSize: 11,
                fontWeight: '600',
                marginBottom: Spacing.md,
                textTransform: 'uppercase',
              }}
            >
              Bank details (for sponsorship transfers)
            </ThemedText>

            <Input
              label="Account name"
              placeholder="e.g., Jalaram Kitchen Ltd"
              value={bankAccountName}
              onChangeText={setBankAccountName}
            />

            <Input
              label="Sort code"
              placeholder="00-00-00"
              value={bankSortCode}
              onChangeText={(text) => setBankSortCode(formatSortCode(text))}
              keyboardType="number-pad"
              maxLength={8}
            />

            <Input
              label="Account number"
              placeholder="12345678"
              value={bankAccountNumber}
              onChangeText={(text) => setBankAccountNumber(text.replace(/\D/g, '').slice(0, 8))}
              keyboardType="number-pad"
              maxLength={8}
            />
            <AutoSaveStatus auto={bankAuto} hideIdle />
          </View>
        </View>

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
            label={
              [auto, bankAuto].some((a) => a.status === 'saving' || a.status === 'pending') ? 'Saving…' : 'Done'
            }
            onPress={() => router.back()}
            variant="primary"
            size="lg"
          />
          <AutoSaveStatus auto={auto} align="center" />
        </View>

        {/* Volunteers they've blocked, with "Unblock" (043) */}
        <BlockedVolunteersList charityId={charity?.id} />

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

        {/* Delete account - small text link, matches the volunteer profile */}
        <View style={{ marginTop: Spacing.lg, paddingTop: Spacing.lg, borderTopWidth: 1, borderTopColor: '#FFE5E5' }}>
          <TouchableOpacity onPress={handleDeleteAccount} disabled={isDeleting} style={{ paddingVertical: Spacing.md }}>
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
    </SafeAreaView>
  );
}

// Coordinator-only route. RLS in Postgres is the real boundary; this stops
// the screen rendering at all for a volunteer who reaches it by deep link.
export default withRoleGuard(EditProfileCharityScreen, 'charity');
