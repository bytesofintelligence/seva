import { useEffect, useState } from 'react';
import {
  View,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  ScrollView,
  Alert,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { ThemedText } from '@/components/themed-text';
import { Screen, Button, Input } from '@/components/ui';
import { Spacing, Colors, BorderRadius } from '@/constants/design-tokens';
import { supabase } from '@/lib/supabase';
import { haptics } from '@/lib/haptics';
import { clearOtherFlagships } from '@/lib/flagship';
import { RequirementsPicker } from '@/components/Requirements';
import {
  DeliveryDetailsFields,
  DeliveryMode,
  confirmDeliveryDetails,
  deliveryFields,
  isDeliveryType,
  minutesToHoursText,
} from '@/components/DeliveryDetails';
import { MAX_CUSTOM_TAGS } from '@/constants/requirements';
import {
  CapacityFields,
  CapacityForm,
  capacityColumns,
  capacityFormFrom,
  confirmCapacityChange,
  formLimit,
  validateCapacity,
} from '@/components/CapacityFields';
import { withRoleGuard } from '@/components/auth/RoleGate';
import { FormHeader } from '@/components/FormHeader';
import { PhotosEditor } from '@/components/OpportunityPhotos';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const OPPORTUNITY_TYPES = ['Delivery', 'On-site', 'Remote', 'Hybrid'];

interface SeriesTemplate {
  title: string;
  description: string | null;
  location: string;
  type: string | null;
  target_volunteers: number | null;
  max_volunteers: number | null;
  allow_overflow?: boolean;
  signups_paused?: boolean;
  signup_mode: 'review' | 'auto_confirm';
  featured: boolean;
  requirements?: string[];
  custom_tags?: string[];
  delivery_mode?: DeliveryMode | null;
  pickup_location?: string | null;
  dropoff_location?: string | null;
  duration_minutes?: number | null;
  photos?: string[];
}

function EditSeriesTemplateScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The nearest upcoming active occurrence, used as the target when the
  // coordinator picks "this week only" — since this screen isn't opened
  // from a specific occurrence row, we treat the next one as "this week".
  const [nearestOccurrenceId, setNearestOccurrenceId] = useState<string | null>(null);
  const [charityId, setCharityId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [type, setType] = useState<string | null>(null);
  const [location, setLocation] = useState('');
  const [capacity, setCapacity] = useState<CapacityForm>({ target: '', overflow: false, limit: '' });
  const [paused, setPaused] = useState(false);
  // The template's pause as saved: "This week only" leaves it alone, so
  // pausing one week doesn't pause every week generated after it.
  const [templatePaused, setTemplatePaused] = useState(false);
  // Signed up (app + offline) for the next session, and the most on any
  // upcoming session, to warn before a limit drops below them.
  const [nextCount, setNextCount] = useState(0);
  const [maxFutureCount, setMaxFutureCount] = useState(0);
  const [nextDateLabel, setNextDateLabel] = useState<string | null>(null);
  const [featured, setFeatured] = useState(false);
  const [requirements, setRequirements] = useState<string[]>([]);
  const [customTags, setCustomTags] = useState<string[]>([]);
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode | null>(null);
  const [pickup, setPickup] = useState('');
  const [dropoff, setDropoff] = useState('');
  const [deliveryHours, setDeliveryHours] = useState('');
  const [signupMode, setSignupMode] = useState<'review' | 'auto_confirm'>('review');

  useEffect(() => {
    const load = async () => {
      if (!id) return;
      setLoading(true);

      const { data: seriesData, error: seriesError } = await supabase
        .from('opportunity_series')
        .select('template, charity_id')
        .eq('id', id)
        .single();

      if (seriesError || !seriesData) {
        setError(seriesError?.message || 'Series not found');
        setLoading(false);
        return;
      }

      setCharityId(seriesData.charity_id);
      const template = seriesData.template as SeriesTemplate;
      setTitle(template.title || '');
      setDescription(template.description || '');
      setPhotos(template.photos ?? []);
      setType(template.type ? template.type.charAt(0).toUpperCase() + template.type.slice(1) : null);
      setLocation(template.location || '');
      setCapacity(capacityFormFrom(template));
      setPaused(!!template.signups_paused);
      setTemplatePaused(!!template.signups_paused);
      setFeatured(!!template.featured);
      setRequirements(template.requirements ?? []);
      setCustomTags(template.custom_tags ?? []);
      setDeliveryMode(template.delivery_mode ?? null);
      setPickup(template.pickup_location ?? '');
      setDropoff(template.dropoff_location ?? '');
      setDeliveryHours(minutesToHoursText(template.duration_minutes));
      setSignupMode(template.signup_mode || 'review');

      const { data: futureOccs } = await supabase
        .from('opportunities')
        .select('id, starts_at')
        .eq('series_id', id)
        .eq('status', 'active')
        .gt('starts_at', new Date().toISOString())
        .order('starts_at', { ascending: true });

      const nextOcc = futureOccs?.[0] ?? null;
      setNearestOccurrenceId(nextOcc?.id || null);
      setNextDateLabel(
        nextOcc?.starts_at
          ? new Date(nextOcc.starts_at).toLocaleDateString('en-GB', {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
              timeZone: 'Europe/London',
            })
          : null
      );

      if (futureOccs && futureOccs.length > 0) {
        const { data: counts } = await supabase
          .from('opportunity_volunteer_counts')
          .select('id, volunteers_count')
          .in('id', futureOccs.map((o) => o.id));
        const byId = new Map((counts ?? []).map((c) => [c.id, c.volunteers_count as number]));
        setNextCount(byId.get(futureOccs[0].id) ?? 0);
        setMaxFutureCount(Math.max(0, ...futureOccs.map((o) => byId.get(o.id) ?? 0)));
      }
      setLoading(false);
    };

    load();
  }, [id]);

  const buildFields = () => {
    return {
      title: title.trim(),
      description: description.trim() || null,
      photos,
      type: type ? type.toLowerCase() : null,
      location: location.trim(),
      ...capacityColumns(capacity),
      signups_paused: paused,
      signup_mode: signupMode,
      featured,
      requirements,
      custom_tags: customTags,
      ...deliveryFields(isDeliveryType(type), deliveryMode, pickup, dropoff, deliveryHours),
    };
  };

  const validate = () => {
    if (!title.trim()) return 'Title is required';
    if (!location.trim()) return 'Location is required';
    if (!type) return 'Opportunity type is required';
    return validateCapacity(capacity);
  };

  const applyToThisWeekOnly = async (fields: ReturnType<typeof buildFields>) => {
    if (!nearestOccurrenceId) {
      Alert.alert('No upcoming occurrence', 'There is no upcoming active occurrence to update.');
      return;
    }
    const { error: updateError } = await supabase
      .from('opportunities')
      .update(fields)
      .eq('id', nearestOccurrenceId);

    if (updateError) throw updateError;
  };

  const applyToAllFutureActive = async (fields: ReturnType<typeof buildFields>) => {
    // Only rows that are still upcoming and active are touched — past
    // occurrences and already-cancelled ones are left as historical record.
    const { error: updateError } = await supabase
      .from('opportunities')
      .update(fields)
      .eq('series_id', id)
      .gt('starts_at', new Date().toISOString())
      .eq('status', 'active');

    if (updateError) throw updateError;
  };

  const handleSave = async () => {
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }
    if (!(await confirmDeliveryDetails(isDeliveryType(type), buildFields()))) return;
    setError(null);

    Alert.alert(
      'Apply changes to…',
      'Apply changes to this week only, or update all future active occurrences?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'This week only',
          onPress: () => saveWithScope('this_week'),
        },
        {
          text: 'All future occurrences',
          onPress: () => saveWithScope('all_future'),
        },
      ]
    );
  };

  const saveWithScope = async (scope: 'this_week' | 'all_future') => {
    const signedUp = scope === 'this_week' ? nextCount : maxFutureCount;
    if (!(await confirmCapacityChange(formLimit(capacity), signedUp))) return;

    setSaving(true);
    try {
      const fields = buildFields();

      if (fields.featured && charityId) {
        await clearOtherFlagships(charityId, { seriesId: Array.isArray(id) ? id[0] : id });
      }

      // Always update the series template itself so future generated
      // occurrences (via generate_series_occurrences) pick up the new values.
      const { error: seriesUpdateError } = await supabase
        .from('opportunity_series')
        .update({
          title: fields.title,
          template: { ...fields, signups_paused: scope === 'all_future' ? paused : templatePaused },
        })
        .eq('id', id);

      if (seriesUpdateError) throw seriesUpdateError;

      if (scope === 'this_week') {
        await applyToThisWeekOnly(fields);
      } else {
        await applyToAllFutureActive(fields);
      }

      await haptics.success();
      router.back();
    } catch (err: any) {
      await haptics.warning();
      setError(err?.message || 'Failed to save series template');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Screen>
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <ActivityIndicator size="large" color={Colors.primary} />
        </View>
      </Screen>
    );
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={{ flex: 1, backgroundColor: Colors.cardBg }}
    >
      <FormHeader
        title="Edit weekly series"
        subtitle="When you save, choose this week only or every upcoming week."
        onClose={() => router.back()}
        disabled={saving}
      />

      <ScrollView contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.lg }}>
        <Input label="Opportunity Title *" value={title} onChangeText={setTitle} editable={!saving} />

        <View>
          <ThemedText style={{ color: Colors.textPrimary, fontSize: 14, fontWeight: '600', marginBottom: Spacing.md }}>
            Description
          </ThemedText>
          <TextInput
            style={{
              borderWidth: 1,
              borderColor: Colors.border,
              borderRadius: BorderRadius.md,
              padding: Spacing.md,
              minHeight: 120,
              maxHeight: 180,
              color: Colors.textPrimary,
              fontSize: 14,
              textAlignVertical: 'top',
            }}
            value={description}
            onChangeText={setDescription}
            multiline
            editable={!saving}
          />
        </View>

        <PhotosEditor charityId={charityId} photos={photos} onChange={setPhotos} disabled={saving} />

        <View>
          <ThemedText style={{ color: Colors.textPrimary, fontSize: 14, fontWeight: '600', marginBottom: Spacing.md }}>
            Type of Work *
          </ThemedText>
          <View style={{ flexDirection: 'row', gap: Spacing.sm, flexWrap: 'wrap' }}>
            {OPPORTUNITY_TYPES.map((t) => (
              <TouchableOpacity
                key={t}
                onPress={() => setType(t)}
                disabled={saving}
                style={{
                  paddingHorizontal: Spacing.md,
                  paddingVertical: Spacing.sm,
                  borderRadius: BorderRadius.full,
                  backgroundColor: type === t ? Colors.primary : Colors.surfaceMuted,
                  borderWidth: type === t ? 0 : 1,
                  borderColor: Colors.border,
                }}
              >
                <ThemedText style={{ color: type === t ? Colors.cardBg : Colors.textPrimary, fontWeight: '600', fontSize: 13 }}>
                  {t}
                </ThemedText>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <Input label={isDeliveryType(type) ? 'Area *' : 'Location *'} value={location} onChangeText={setLocation} editable={!saving} />

        {isDeliveryType(type) && (
          <DeliveryDetailsFields
            mode={deliveryMode}
            onChangeMode={setDeliveryMode}
            pickup={pickup}
            onChangePickup={setPickup}
            dropoff={dropoff}
            onChangeDropoff={setDropoff}
            hours={deliveryHours}
            onChangeHours={setDeliveryHours}
            disabled={saving}
          />
        )}
        <CapacityFields
          form={capacity}
          onChange={setCapacity}
          disabled={saving}
          live={{
            appCount: nextCount,
            reviewMode: signupMode === 'review',
            paused,
            onChangePaused: setPaused,
            countLabel: nextDateLabel ? `next session (${nextDateLabel})` : 'no upcoming sessions',
          }}
        />
        <ThemedText style={{ color: Colors.textSecondary, fontSize: 12, marginTop: -Spacing.sm }}>
          To note people who signed up by phone for one week, edit that week from the series page.
        </ThemedText>

        <RequirementsPicker
          selected={requirements}
          onChangeSelected={setRequirements}
          customTags={customTags}
          onChangeCustomTags={setCustomTags}
          maxCustom={MAX_CUSTOM_TAGS}
          disabled={saving}
        />

        <View>
          <ThemedText style={{ color: Colors.textPrimary, fontSize: 14, fontWeight: '600', marginBottom: Spacing.md }}>
            Pin to the top?
          </ThemedText>
          <ThemedText style={{ color: Colors.textSecondary, fontSize: 13, marginBottom: Spacing.md }}>
            A pinned opportunity sits at the top of the Browse page for volunteers and gets the big progress card on your dashboard. You can pin one at a time, so pinning this one unpins any other.
          </ThemedText>
          <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
            <TouchableOpacity
              onPress={() => setFeatured(false)}
              disabled={saving}
              style={{ flex: 1, paddingVertical: Spacing.md, borderRadius: BorderRadius.md, backgroundColor: featured ? Colors.surfaceMuted : Colors.primary, borderWidth: featured ? 1 : 0, borderColor: Colors.border }}
            >
              <ThemedText style={{ color: featured ? Colors.textPrimary : Colors.cardBg, fontWeight: '600', textAlign: 'center' }}>Not pinned</ThemedText>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setFeatured(true)}
              disabled={saving}
              style={{ flex: 1, paddingVertical: Spacing.md, borderRadius: BorderRadius.md, backgroundColor: featured ? Colors.primary : Colors.surfaceMuted, borderWidth: !featured ? 1 : 0, borderColor: Colors.border }}
            >
              <ThemedText style={{ color: featured ? Colors.cardBg : Colors.textPrimary, fontWeight: '600', textAlign: 'center' }}>📌 Pinned</ThemedText>
            </TouchableOpacity>
          </View>
        </View>

        <View>
          <ThemedText style={{ color: Colors.textPrimary, fontSize: 14, fontWeight: '600', marginBottom: Spacing.md }}>
            How Should Signups Work?
          </ThemedText>
          <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
            <TouchableOpacity
              onPress={() => setSignupMode('review')}
              disabled={saving}
              style={{ flex: 1, paddingVertical: Spacing.md, borderRadius: BorderRadius.md, backgroundColor: signupMode === 'review' ? Colors.primary : Colors.surfaceMuted, borderWidth: signupMode === 'review' ? 0 : 1, borderColor: Colors.border }}
            >
              <ThemedText style={{ color: signupMode === 'review' ? Colors.cardBg : Colors.textPrimary, fontWeight: '600', fontSize: 13, textAlign: 'center' }}>You Review</ThemedText>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setSignupMode('auto_confirm')}
              disabled={saving}
              style={{ flex: 1, paddingVertical: Spacing.md, borderRadius: BorderRadius.md, backgroundColor: signupMode === 'auto_confirm' ? Colors.primary : Colors.surfaceMuted, borderWidth: signupMode === 'auto_confirm' ? 0 : 1, borderColor: Colors.border }}
            >
              <ThemedText style={{ color: signupMode === 'auto_confirm' ? Colors.cardBg : Colors.textPrimary, fontWeight: '600', fontSize: 13, textAlign: 'center' }}>Auto-Confirm</ThemedText>
            </TouchableOpacity>
          </View>
        </View>

        {error && (
          <View style={{ backgroundColor: Colors.category.coral.text, padding: Spacing.md, borderRadius: BorderRadius.md }}>
            <ThemedText style={{ color: Colors.cardBg }}>{error}</ThemedText>
          </View>
        )}
      </ScrollView>

      <View style={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg, paddingBottom: insets.bottom + Spacing.lg, borderTopWidth: 1, borderTopColor: Colors.surfaceMuted }}>
        {saving ? (
          <ActivityIndicator size="small" color={Colors.primary} />
        ) : (
          <Button label="Save" onPress={handleSave} variant="primary" size="lg" />
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

// Coordinator-only route. RLS in Postgres is the real boundary; this stops
// the screen rendering at all for a volunteer who reaches it by deep link.
export default withRoleGuard(EditSeriesTemplateScreen, 'charity');
