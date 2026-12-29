// A sponsorship item, for volunteers: photos, what's needed, why it helps,
// how much is raised and still needed, then "Sponsor this" (the same pledge
// sheet as the Donate tab).

import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AvatarDisplay } from '@/components/AvatarDisplay';
import { PhotoGallery } from '@/components/OpportunityPhotos';
import { PledgeModal, PledgeableItem } from '@/components/PledgeModal';
import { BackButton, Button, Card } from '@/components/ui';
import { withRoleGuard } from '@/components/auth/RoleGate';
import { BorderRadius, Colors, Spacing, Typography } from '@/constants/design-tokens';
import { labelForCategory } from '@/constants/sponsorship-categories';
import { formatQuantity, formatMoney } from '@/lib/sponsorship-math';
import { supabase } from '@/lib/supabase';
import { requestTabRefresh } from '@/lib/tab-refresh';

interface Item {
  id: string;
  charity_id: string;
  title: string;
  description: string | null;
  impact: string | null;
  photos: string[] | null;
  quantity_needed: number;
  unit_label: string;
  total_cost: number;
  period_end: string;
  status: string;
  category: string;
  charities: { id: string; name: string; avatar_url: string | null } | null;
}

interface Progress {
  amount_pledged: number;
  amount_remaining: number;
  quantity_pledged: number;
  quantity_remaining: number;
}

const endsLabel = (dateString: string) => {
  const end = new Date(`${dateString}T23:59:59`);
  const days = Math.ceil((end.getTime() - Date.now()) / 86_400_000);
  const date = end.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  if (days <= 0) return `Ends today (${date})`;
  if (days === 1) return `Ends tomorrow (${date})`;
  return `Ends ${date} · ${days} days left`;
};

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <View>
    <Text style={{ color: Colors.textSecondary, fontSize: 12, fontWeight: '600', marginBottom: Spacing.sm }}>{title}</Text>
    {children}
  </View>
);

function DonationItemScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [item, setItem] = useState<Item | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showPledge, setShowPledge] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      // Fold in any pledges that have expired, so "still needed" is right.
      await supabase.rpc('expire_stale_pledges');
      const [{ data: itemData, error: itemError }, { data: progressData }] = await Promise.all([
        supabase
          .from('sponsorship_items')
          .select('id, charity_id, title, description, impact, photos, quantity_needed, unit_label, total_cost, period_end, status, category, charities(id, name, avatar_url)')
          .eq('id', id)
          .single(),
        supabase.from('sponsorship_item_progress').select('*').eq('item_id', id).maybeSingle(),
      ]);
      if (itemError) throw itemError;
      setItem(itemData as unknown as Item);
      setProgress(
        progressData
          ? {
              amount_pledged: Number(progressData.amount_pledged),
              amount_remaining: Number(progressData.amount_remaining),
              quantity_pledged: Number(progressData.quantity_pledged),
              quantity_remaining: Number(progressData.quantity_remaining),
            }
          : null
      );
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Could not load this item');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: Colors.pageBg, justifyContent: 'center' }}>
        <ActivityIndicator color={Colors.primary} />
      </SafeAreaView>
    );
  }

  if (error || !item) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: Colors.pageBg, padding: Spacing.lg }}>
        <BackButton />
        <Text style={[Typography.body, { color: Colors.textSecondary, marginTop: Spacing.xl }]}>
          {error || 'This item is no longer available.'}
        </Text>
      </SafeAreaView>
    );
  }

  const total = Number(item.total_cost);
  const raised = progress?.amount_pledged ?? 0;
  const left = progress?.amount_remaining ?? total;
  const pct = total > 0 ? Math.min(1, raised / total) : 0;
  const open = item.status === 'open' && left > 0;
  const covered = progress?.quantity_pledged ?? 0;

  const pledgeItem: PledgeableItem = {
    id: item.id,
    charity_id: item.charity_id,
    charity_name: item.charities?.name || 'the charity',
    title: item.title,
    unit_label: item.unit_label,
    quantity_needed: item.quantity_needed,
    total_cost: total,
    quantity_remaining: progress?.quantity_remaining ?? item.quantity_needed,
    amount_remaining: left,
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: Colors.pageBg }}>
      <View style={{ paddingHorizontal: Spacing.lg, paddingTop: Spacing.md }}>
        <BackButton />
      </View>

      <ScrollView contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.xl, paddingBottom: Spacing.xxl }}>
        {/* Title and charity */}
        <View style={{ gap: Spacing.md }}>
          <View
            style={{
              alignSelf: 'flex-start',
              backgroundColor: Colors.category.teal.bg,
              paddingHorizontal: Spacing.md,
              paddingVertical: Spacing.xs,
              borderRadius: BorderRadius.pill,
            }}
          >
            <Text style={[Typography.badge, { color: Colors.category.teal.text }]}>
              {`${labelForCategory(item.category)} · ${endsLabel(item.period_end)}`}
            </Text>
          </View>
          <Text style={[Typography.screenTitle, { color: Colors.textPrimary }]}>{item.title}</Text>
          <TouchableOpacity
            onPress={() => item.charities?.id && router.push(`/charity/${item.charities.id}`)}
            activeOpacity={0.7}
            accessibilityRole="link"
            style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md }}
          >
            <AvatarDisplay avatarUrl={item.charities?.avatar_url} fullName={item.charities?.name} size="sm" />
            <View style={{ flex: 1 }}>
              <Text style={{ color: Colors.textSecondary, fontSize: 12 }}>Requested by</Text>
              <Text style={{ color: Colors.primary, fontSize: 16, fontWeight: '600' }} numberOfLines={1}>
                {`${item.charities?.name || 'Charity'} ›`}
              </Text>
            </View>
          </TouchableOpacity>
        </View>

        {/* Progress */}
        <Card padding="lg">
          <Text style={{ color: Colors.textPrimary, fontSize: 20, fontWeight: '700' }}>
            {`${formatMoney(raised)} `}
            <Text style={{ color: Colors.textSecondary, fontSize: 15, fontWeight: '400' }}>{`raised of ${formatMoney(total)}`}</Text>
          </Text>
          <View
            style={{
              height: 8,
              borderRadius: BorderRadius.pill,
              backgroundColor: Colors.ringTrack,
              overflow: 'hidden',
              marginVertical: Spacing.md,
            }}
          >
            <View
              style={{
                width: `${pct * 100}%`,
                height: '100%',
                backgroundColor: open ? Colors.accent : Colors.textTertiary,
                borderRadius: BorderRadius.pill,
              }}
            />
          </View>
          <Text style={[Typography.body, { color: Colors.textSecondary }]}>
            {open
              ? `${formatMoney(left)} still needed · about ${formatQuantity(covered)} of ${item.quantity_needed} ${item.unit_label} covered so far`
              : 'Fully sponsored. Thank you to everyone who helped! 🎉'}
          </Text>
        </Card>

        <PhotoGallery photos={item.photos} />

        {!!item.description?.trim() && (
          <Section title="WHAT'S NEEDED">
            <Text style={[Typography.body, { color: Colors.textPrimary, fontSize: 15, lineHeight: 22 }]}>{item.description}</Text>
          </Section>
        )}

        {!!item.impact?.trim() && (
          <Section title="WHY IT HELPS">
            <Text style={[Typography.body, { color: Colors.textPrimary, fontSize: 15, lineHeight: 22 }]}>{item.impact}</Text>
          </Section>
        )}

        <Section title="HOW SPONSORING WORKS">
          <Text style={[Typography.body, { color: Colors.textSecondary, lineHeight: 20 }]}>
            {`Choose an amount, then send it to ${item.charities?.name || 'the charity'} by bank transfer with your pledge reference. Each of the ${item.unit_label} costs about ${formatMoney((total / item.quantity_needed))}, and any amount from £1 helps.`}
          </Text>
        </Section>
      </ScrollView>

      {/* Sponsor */}
      <View
        style={{
          padding: Spacing.lg,
          backgroundColor: Colors.cardBg,
          borderTopWidth: 1,
          borderTopColor: Colors.surfaceMuted,
        }}
      >
        <Button
          label={open ? 'Sponsor this' : 'Fully sponsored'}
          onPress={() => setShowPledge(true)}
          disabled={!open}
          variant="primary"
          size="lg"
        />
      </View>

      <PledgeModal
        visible={showPledge}
        item={pledgeItem}
        onClose={() => setShowPledge(false)}
        onSuccess={() => {
          setShowPledge(false);
          // Back to Donate, on "My pledges", where the new pledge now is.
          requestTabRefresh('donate:mine');
          router.back();
        }}
      />
    </SafeAreaView>
  );
}

export default withRoleGuard(DonationItemScreen, 'volunteer');
