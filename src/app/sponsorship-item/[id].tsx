import { useCallback, useState } from 'react';
import { View, Text, ActivityIndicator, ScrollView, TouchableOpacity, Alert, Linking } from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { Pencil, Phone } from 'lucide-react-native';

import { Screen, Card, Button, BackButton } from '@/components/ui';
import { AvatarDisplay } from '@/components/AvatarDisplay';
import { Spacing, Colors, BorderRadius, Typography } from '@/constants/design-tokens';
import { SponsorshipItemModal } from '@/components/SponsorshipItemModal';
import {
  SPONSORSHIP_ITEM_STATUS_LABEL,
  colorForItemStatus,
} from '@/constants/sponsorship-categories';
import { supabase } from '@/lib/supabase';
import { haptics } from '@/lib/haptics';
import { formatQuantity, formatMoney } from '@/lib/sponsorship-math';
import { PledgeStatus, SponsorshipItemStatus } from '@/types/sponsorship';

interface ItemDetail {
  id: string;
  charity_id: string;
  title: string;
  description: string | null;
  quantity_needed: number;
  unit_label: string;
  total_cost: number;
  period_start: string;
  period_end: string;
  status: SponsorshipItemStatus;
  category: string;
}

interface Progress {
  quantity_pledged: number;
  quantity_received: number;
  amount_pledged: number;
  amount_received: number;
  quantity_remaining: number;
  amount_remaining: number;
}

interface PledgeRow {
  id: string;
  quantity: number;
  amount: number;
  reference: string;
  status: PledgeStatus;
  gift_aid: boolean;
  gift_aid_full_name: string | null;
  gift_aid_address: string | null;
  gift_aid_postcode: string | null;
  created_at: string;
  /** Set when the coordinator marked a claimed transfer "not received" (037). */
  not_received_at: string | null;
  volunteer: { id: string; full_name: string | null; avatar_url: string | null; phone: string | null } | null;
}

const PLEDGE_STATUS_LABEL: Record<PledgeStatus, string> = {
  pledged: 'Pledged',
  transfer_claimed: 'Transfer claimed',
  received: 'Received',
  cancelled: 'Cancelled',
  expired: 'Expired',
};

export default function SponsorshipItemDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [item, setItem] = useState<ItemDetail | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [pledges, setPledges] = useState<PledgeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDuplicateModal, setShowDuplicateModal] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    if (!id) return;
    // No spinner on reloads: the page keeps showing what it has (and
    // its scroll position) and updates in place. The first load still
    // shows the spinner, since `loading` starts true.
    setError(null);

    try {
      await supabase.rpc('expire_stale_pledges');

      const { data: itemData, error: itemError } = await supabase
        .from('sponsorship_items')
        .select('*')
        .eq('id', id)
        .single();
      if (itemError) throw itemError;
      setItem(itemData);

      const { data: progressData, error: progressError } = await supabase
        .from('sponsorship_item_progress')
        .select('*')
        .eq('item_id', id)
        .single();
      if (progressError) throw progressError;
      // Numbers (038: item counts can be fractional, money decides "fully pledged").
      setProgress(
        progressData
          ? {
              quantity_pledged: Number(progressData.quantity_pledged),
              quantity_received: Number(progressData.quantity_received),
              amount_pledged: Number(progressData.amount_pledged),
              amount_received: Number(progressData.amount_received),
              quantity_remaining: Number(progressData.quantity_remaining),
              amount_remaining: Number(progressData.amount_remaining ?? 0),
            }
          : null
      );

      const { data: pledgesData, error: pledgesError } = await supabase
        .from('pledges')
        .select('id, quantity, amount, reference, status, gift_aid, gift_aid_full_name, gift_aid_address, gift_aid_postcode, created_at, not_received_at, volunteer:profiles!pledges_volunteer_id_fkey(id, full_name, avatar_url, phone)')
        .eq('item_id', id)
        .order('created_at', { ascending: false });
      if (pledgesError) throw pledgesError;
      setPledges(((pledgesData as any) || []).map((p: any) => ({ ...p, volunteer: Array.isArray(p.volunteer) ? p.volunteer[0] : p.volunteer })));
    } catch (err: any) {
      console.error('Error loading sponsorship item:', err);
      setError(err?.message || 'Failed to load item');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      fetchData();
    }, [fetchData])
  );

  const confirmReceived = (pledgeId: string) => {
    Alert.alert(
      'Confirm received',
      'Only confirm once the transfer shows in your bank account.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm',
          onPress: async () => {
            setActionLoadingId(pledgeId);
            try {
              await haptics.medium();
              const { error: updateError } = await supabase
                .from('pledges')
                .update({ status: 'received' })
                .eq('id', pledgeId);
              if (updateError) throw updateError;
              await haptics.success();
              fetchData();
            } catch (err: any) {
              Alert.alert('Error', err?.message || 'Failed to confirm receipt');
            } finally {
              setActionLoadingId(null);
            }
          },
        },
      ]
    );
  };

  // The volunteer said they'd sent it but it hasn't arrived: send the pledge
  // back to "pledged" (037). It keeps its share of the item for another 48
  // hours and the volunteer's Donate tab asks them to check and send again.
  const markNotReceived = (pledge: PledgeRow) => {
    const firstName = pledge.volunteer?.full_name?.split(' ')[0] || 'the volunteer';
    Alert.alert(
      'Transfer not received?',
      `Check your bank for reference ${pledge.reference} first. We'll let ${firstName} know it hasn't arrived and ask them to check the details and send it again. Their pledge stays open for another 48 hours.`,
      [
        { text: 'Back', style: 'cancel' },
        {
          text: 'Not received',
          style: 'destructive',
          onPress: async () => {
            setActionLoadingId(pledge.id);
            try {
              await haptics.medium();
              const { data: updated, error: updateError } = await supabase
                .from('pledges')
                .update({ status: 'pledged' })
                .eq('id', pledge.id)
                .select('id');
              if (updateError) throw updateError;
              if (!updated || updated.length === 0) throw new Error('This pledge could not be updated. Please refresh and try again.');
              await haptics.success();
              fetchData();
            } catch (err: any) {
              Alert.alert('Error', err?.message || 'Failed to update the pledge');
            } finally {
              setActionLoadingId(null);
            }
          },
        },
      ]
    );
  };

  const setItemStatus = async (status: SponsorshipItemStatus) => {
    if (!item) return;
    try {
      await haptics.medium();
      const { error: updateError } = await supabase
        .from('sponsorship_items')
        .update({ status })
        .eq('id', item.id);
      if (updateError) throw updateError;
      await haptics.success();
      fetchData();
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to update item');
    }
  };

  const closeItem = () => {
    Alert.alert(
      'Close item',
      'Volunteers will no longer see this item or be able to pledge towards it. Existing pledges stay as they are, and you can still confirm them.',
      [
        { text: 'Back', style: 'cancel' },
        { text: 'Close item', style: 'destructive', onPress: () => setItemStatus('closed') },
      ]
    );
  };

  const deleteItem = () => {
    if (!item) return;
    Alert.alert('Delete item', 'This permanently removes the item. This cannot be undone.', [
      { text: 'Back', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await haptics.medium();
            const { error: deleteError } = await supabase
              .from('sponsorship_items')
              .delete()
              .eq('id', item.id);
            if (deleteError) throw deleteError;
            await haptics.success();
            router.back();
          } catch (err: any) {
            Alert.alert('Error', err?.message || 'Failed to delete item');
          }
        },
      },
    ]);
  };

  const markFulfilled = () => {
    if (!item) return;
    Alert.alert(
      'Mark as fulfilled',
      'This confirms every pledge on this item has been received.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Mark fulfilled',
          onPress: async () => {
            try {
              await haptics.medium();
              const { error: rpcError } = await supabase.rpc('mark_item_fulfilled', {
                p_item_id: item.id,
              });
              if (rpcError) throw rpcError;
              await haptics.success();
              fetchData();
            } catch (err: any) {
              Alert.alert('Cannot mark fulfilled', err?.message || 'Something went wrong');
            }
          },
        },
      ]
    );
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

  if (error || !item || !progress) {
    return (
      <Screen>
        <Text style={[Typography.screenTitle, { color: Colors.textPrimary, marginTop: Spacing.lg }]}>
          Something went wrong
        </Text>
        <Text style={[Typography.body, { color: Colors.textSecondary, marginVertical: Spacing.lg }]}>
          {error || 'Item not found'}
        </Text>
        <Button label="Try again" onPress={fetchData} variant="primary" />
      </Screen>
    );
  }

  const progressPct = item.quantity_needed > 0 ? Math.min(1, progress.quantity_pledged / item.quantity_needed) : 0;
  // One colour for every item: the category colour carried no meaning.
  const barColor = Colors.primary;
  const statusColor = colorForItemStatus(item.status);
  const statusPair = Colors.category[statusColor];
  const canMarkFulfilled =
    (item.status === 'open' || item.status === 'fully_pledged') &&
    progress.amount_remaining <= 0 &&
    pledges.every((p) => ['received', 'cancelled', 'expired'].includes(p.status));
  // Quantity and cost lock once anyone has a live pledge (enforced in 031),
  // and deleting would take those pledge records with it — close instead.
  const hasLivePledges = pledges.some((p) => ['pledged', 'transfer_claimed', 'received'].includes(p.status));
  const canClose = item.status === 'open' || item.status === 'fully_pledged';

  return (
    <Screen scrollable>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: Spacing.md, marginBottom: Spacing.lg }}>
        <BackButton iconOnly style={{ marginRight: Spacing.md }} />
        <Text style={[Typography.screenTitle, { color: Colors.textPrimary, flex: 1 }]} numberOfLines={1}>
          {item.title}
        </Text>
        <TouchableOpacity onPress={() => setShowEditModal(true)}>
          <Pencil size={20} color={Colors.textTertiary} strokeWidth={1.5} />
        </TouchableOpacity>
      </View>

      <View style={{ marginBottom: Spacing.lg }}>
        <Card padding="lg">
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: Spacing.md }}>
            <Text style={[Typography.body, { color: Colors.textSecondary, flex: 1 }]}>
              {item.quantity_needed} {item.unit_label} • {new Date(item.period_start).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} – {new Date(item.period_end).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
            </Text>
            <View style={{ backgroundColor: statusPair.bg, paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs, borderRadius: BorderRadius.pill }}>
              <Text style={[Typography.badge, { color: statusPair.text }]}>{SPONSORSHIP_ITEM_STATUS_LABEL[item.status]}</Text>
            </View>
          </View>

          {item.description && (
            <Text style={[Typography.body, { color: Colors.textSecondary, marginBottom: Spacing.md }]}>
              {item.description}
            </Text>
          )}

          <View style={{ height: 8, borderRadius: BorderRadius.pill, backgroundColor: Colors.ringTrack, overflow: 'hidden', marginBottom: Spacing.sm }}>
            <View style={{ height: '100%', width: `${progressPct * 100}%`, backgroundColor: barColor, borderRadius: BorderRadius.pill }} />
          </View>

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: Spacing.xs }}>
            <Text style={[Typography.meta, { color: Colors.textSecondary }]}>
              {formatMoney(progress.amount_pledged)} of {formatMoney(item.total_cost)} raised
            </Text>
            <Text style={[Typography.meta, { color: Colors.textSecondary }]}>
              {progress.amount_remaining > 0
                ? `${formatMoney(progress.amount_remaining)} left (about ${formatQuantity(progress.quantity_remaining)} ${item.unit_label})`
                : 'Fully pledged'}
            </Text>
          </View>
          <Text style={[Typography.meta, { color: Colors.textTertiary }]}>
            {formatMoney(progress.amount_received)} received so far
          </Text>
        </Card>
      </View>

      {canMarkFulfilled && (
        <View style={{ marginBottom: Spacing.lg }}>
          <Button label="Mark as fulfilled" onPress={markFulfilled} variant="primary" />
        </View>
      )}

      <View style={{ marginBottom: Spacing.lg }}>
        <Button
          label="Duplicate for next week"
          onPress={() => setShowDuplicateModal(true)}
          variant="ghost"
        />
      </View>

      <Text style={[Typography.meta, { color: Colors.textSecondary, marginBottom: Spacing.md }]}>
        PLEDGES ({pledges.length})
      </Text>

      {pledges.length === 0 && (
        <Text style={[Typography.body, { color: Colors.textSecondary, marginBottom: Spacing.xl }]}>
          No pledges yet.
        </Text>
      )}

      {pledges.map((pledge) => {
        const pledgeStatusPair =
          pledge.status === 'received'
            ? Colors.category.teal
            : pledge.status === 'transfer_claimed'
            ? Colors.category.blue
            : pledge.status === 'cancelled' || pledge.status === 'expired'
            ? Colors.category.coral
            : Colors.category.amber;
        const markedNotReceived = pledge.status === 'pledged' && !!pledge.not_received_at;
        const phone = pledge.volunteer?.phone?.trim();

        return (
          <View key={pledge.id} style={{ marginBottom: Spacing.md }}>
            <Card padding="md">
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.md }}>
                <AvatarDisplay
                  avatarUrl={pledge.volunteer?.avatar_url}
                  fullName={pledge.volunteer?.full_name}
                  size="sm"
                  zoomable
                />
                <View style={{ flex: 1, marginLeft: Spacing.md }}>
                  <Text style={[Typography.cardTitle, { color: Colors.textPrimary, fontSize: 14 }]}>
                    {pledge.volunteer?.full_name || 'Volunteer'}
                  </Text>
                  <Text style={[Typography.meta, { color: Colors.textSecondary }]}>
                    {formatQuantity(Number(pledge.quantity))} {item.unit_label} • {formatMoney(Number(pledge.amount))}
                  </Text>
                </View>
                <View style={{ backgroundColor: pledgeStatusPair.bg, paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs, borderRadius: BorderRadius.pill }}>
                  <Text style={[Typography.badge, { color: pledgeStatusPair.text }]}>
                    {markedNotReceived ? 'Not received' : PLEDGE_STATUS_LABEL[pledge.status]}
                  </Text>
                </View>
              </View>

              {/* Donor's phone, so the coordinator can check in about a transfer */}
              {phone ? (
                <TouchableOpacity
                  onPress={() => Linking.openURL(`tel:${phone.replace(/[^\d+]/g, '')}`)}
                  accessibilityRole="button"
                  accessibilityLabel={`Call ${pledge.volunteer?.full_name || 'volunteer'}`}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.md }}
                >
                  <Phone size={14} color={Colors.primary} strokeWidth={2} />
                  <Text selectable style={[Typography.body, { color: Colors.primary, fontWeight: '500' }]}>
                    {phone}
                  </Text>
                </TouchableOpacity>
              ) : (
                <Text style={[Typography.meta, { color: Colors.textTertiary, marginBottom: Spacing.md }]}>
                  No phone number on their profile
                </Text>
              )}

              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: Spacing.md, borderTopWidth: 1, borderTopColor: Colors.border }}>
                <Text
                  style={{
                    fontFamily: 'monospace',
                    fontSize: 15,
                    fontWeight: '500',
                    color: Colors.textPrimary,
                    letterSpacing: 1,
                  }}
                >
                  {pledge.reference}
                </Text>
                {pledge.gift_aid && (
                  <View style={{ backgroundColor: Colors.category.purple.bg, paddingHorizontal: Spacing.md, paddingVertical: Spacing.xs, borderRadius: BorderRadius.pill }}>
                    <Text style={[Typography.badge, { color: Colors.category.purple.text }]}>Gift Aid</Text>
                  </View>
                )}
              </View>

              {pledge.gift_aid && (
                <View style={{ marginTop: Spacing.md }}>
                  <Text style={[Typography.meta, { color: Colors.textSecondary }]}>Gift Aid declaration</Text>
                  <Text selectable style={[Typography.body, { color: Colors.textPrimary }]}>
                    {pledge.gift_aid_full_name}
                    {'\n'}
                    {pledge.gift_aid_address}
                    {'\n'}
                    {pledge.gift_aid_postcode}
                  </Text>
                  <Text style={[Typography.meta, { color: Colors.textTertiary, marginTop: 2 }]}>
                    Declared {new Date(pledge.created_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </Text>
                </View>
              )}

              {pledge.status === 'expired' && (
                <View style={{ marginTop: Spacing.md }}>
                  <Button
                    label={actionLoadingId === pledge.id ? 'Confirming...' : 'Paid late — confirm received'}
                    onPress={() => confirmReceived(pledge.id)}
                    variant="ghost"
                    size="sm"
                    disabled={actionLoadingId === pledge.id}
                  />
                </View>
              )}

              {markedNotReceived && (
                <Text style={[Typography.meta, { color: Colors.textSecondary, marginTop: Spacing.md }]}>
                  {`You marked this not received on ${new Date(pledge.not_received_at!).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}. We've asked them to send it again.`}
                </Text>
              )}

              {(pledge.status === 'transfer_claimed' || pledge.status === 'pledged') && (
                <View style={{ flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.md }}>
                  <View style={{ flex: 1 }}>
                    <Button
                      label={actionLoadingId === pledge.id ? 'Confirming...' : 'Confirm received'}
                      onPress={() => confirmReceived(pledge.id)}
                      variant="primary"
                      size="sm"
                      disabled={actionLoadingId === pledge.id}
                    />
                  </View>
                  {/* Only once they say they've sent it: "not received" sends it back to them. */}
                  {pledge.status === 'transfer_claimed' && (
                    <View style={{ flex: 1 }}>
                      <Button
                        label="Not received"
                        onPress={() => markNotReceived(pledge)}
                        variant="ghost"
                        size="sm"
                        disabled={actionLoadingId === pledge.id}
                      />
                    </View>
                  )}
                </View>
              )}
            </Card>
          </View>
        );
      })}

      <View style={{ marginTop: Spacing.lg, gap: Spacing.sm }}>
        {canClose && <Button label="Close item" onPress={closeItem} variant="ghost" />}
        {item.status === 'closed' && (
          <Button
            label="Reopen item"
            onPress={() => setItemStatus(progress.amount_remaining <= 0 ? 'fully_pledged' : 'open')}
            variant="ghost"
          />
        )}
        {!hasLivePledges && <Button label="Delete item" onPress={deleteItem} variant="danger" />}
      </View>

      <View style={{ height: Spacing.xl }} />

      {item && (
        <SponsorshipItemModal
          visible={showEditModal}
          charityId={item.charity_id}
          item={item}
          lockAmounts={hasLivePledges}
          onClose={() => setShowEditModal(false)}
          onSuccess={() => {
            setShowEditModal(false);
            fetchData();
          }}
        />
      )}

      {item && (
        <SponsorshipItemModal
          visible={showDuplicateModal}
          charityId={item.charity_id}
          duplicateFrom={item}
          onClose={() => setShowDuplicateModal(false)}
          onSuccess={() => {
            setShowDuplicateModal(false);
            router.back();
          }}
        />
      )}
    </Screen>
  );
}
