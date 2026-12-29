import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, RefreshControl, Alert } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { Check, Copy } from 'lucide-react-native';

import { Card, Button, SkeletonCard } from '@/components/ui';
import { Spacing, Colors, BorderRadius, Typography, Layout } from '@/constants/design-tokens';
import { labelForCategory } from '@/constants/sponsorship-categories';
import { formatQuantity, formatMoney } from '@/lib/sponsorship-math';
import { useAuth } from '@/context/auth-context';
import { useTabRefresh } from '@/lib/tab-refresh';
import { fetchHiddenCharityIds } from '@/lib/blocking';
import { useAutoRefresh } from '@/hooks/use-auto-refresh';
import { supabase } from '@/lib/supabase';
import { haptics } from '@/lib/haptics';
import { PledgeModal, PledgeableItem } from '@/components/PledgeModal';
import { ReceivedTick } from '@/components/ReceivedTick';
import { PledgeStatus, SponsorshipItemStatus } from '@/types/sponsorship';
import { withRoleGuard } from '@/components/auth/RoleGate';
import { AppHeader } from '@/components/AppHeader';

interface BrowseItem {
  id: string;
  charity_id: string;
  charity_name: string;
  title: string;
  unit_label: string;
  quantity_needed: number;
  total_cost: number;
  status: SponsorshipItemStatus;
  category: string;
  period_start: string;
  period_end: string;
  quantity_pledged: number;
  amount_pledged: number;
  quantity_remaining: number;
  amount_remaining: number;
}

interface MyPledge {
  id: string;
  quantity: number;
  amount: number;
  reference: string;
  status: PledgeStatus;
  gift_aid: boolean;
  /** The charity marked the transfer "not received" (037): ask to send again. */
  not_received_at: string | null;
  item: { title: string; unit_label: string; charity_id: string } | null;
  charity_name: string;
}

interface BankDetails {
  bank_account_name: string | null;
  bank_sort_code: string | null;
  bank_account_number: string | null;
}

function periodLabel(periodEnd: string): string {
  const today = new Date();
  const end = new Date(periodEnd);
  const diffDays = Math.round((end.getTime() - today.setHours(0, 0, 0, 0)) / 86400000);
  if (diffDays >= 0 && diffDays <= 7) return 'This week';
  if (diffDays < 0) return 'Past';
  return end.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

function DonateScreen() {
  const { session } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState<'browse' | 'mine'>('browse');
  const [items, setItems] = useState<BrowseItem[]>([]);
  const [pledges, setPledges] = useState<MyPledge[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<PledgeableItem | null>(null);
  const [showPledgeModal, setShowPledgeModal] = useState(false);
  const [bankPledgeId, setBankPledgeId] = useState<string | null>(null);
  const [bankByCharity, setBankByCharity] = useState<Record<string, BankDetails>>({});
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const fetchBrowse = useCallback(async () => {
    await supabase.rpc('expire_stale_pledges');

    const todayStr = new Date().toISOString().split('T')[0];

    const { data: itemsData, error: itemsError } = await supabase
      .from('sponsorship_items')
      .select('*, charities(name)')
      .neq('status', 'closed')
      .gte('period_end', todayStr)
      .order('period_end', { ascending: true });
    if (itemsError) throw itemsError;

    const ids = (itemsData || []).map((i: any) => i.id);
    const { data: progressData, error: progressError } = ids.length
      ? await supabase.from('sponsorship_item_progress').select('*').in('item_id', ids)
      : { data: [], error: null };
    if (progressError) throw progressError;

    const progressById = new Map((progressData || []).map((p: any) => [p.item_id, p]));

    const merged: BrowseItem[] = (itemsData || []).map((it: any) => {
      const progress = progressById.get(it.id);
      return {
        id: it.id,
        charity_id: it.charity_id,
        charity_name: it.charities?.name || 'Unknown charity',
        title: it.title,
        unit_label: it.unit_label,
        quantity_needed: it.quantity_needed,
        total_cost: it.total_cost,
        status: it.status,
        category: it.category,
        period_start: it.period_start,
        period_end: it.period_end,
        // Numbers from the progress view (038: item counts can be fractional).
        quantity_pledged: Number(progress?.quantity_pledged ?? 0),
        amount_pledged: Number(progress?.amount_pledged ?? 0),
        quantity_remaining: Number(progress?.quantity_remaining ?? it.quantity_needed),
        amount_remaining: Number(progress?.amount_remaining ?? it.total_cost),
      };
    });

    // Hide items from charities this volunteer hid, or that blocked them (043).
    const hidden = session?.user.id ? await fetchHiddenCharityIds(session.user.id) : new Set<string>();
    setItems(merged.filter((it) => !hidden.has(it.charity_id)));
  }, [session?.user.id]);

  const fetchMine = useCallback(async () => {
    if (!session?.user.id) return;

    await supabase.rpc('expire_stale_pledges');

    const { data, error: pledgesError } = await supabase
      .from('pledges')
      .select('id, quantity, amount, reference, status, gift_aid, not_received_at, item:sponsorship_items(title, unit_label, charity_id, charities(name))')
      .eq('volunteer_id', session.user.id)
      .order('created_at', { ascending: false });
    if (pledgesError) throw pledgesError;

    const mapped: MyPledge[] = ((data as any) || []).map((p: any) => ({
      id: p.id,
      quantity: Number(p.quantity),
      amount: p.amount,
      reference: p.reference,
      status: p.status,
      gift_aid: p.gift_aid,
      not_received_at: p.not_received_at ?? null,
      item: p.item ? { title: p.item.title, unit_label: p.item.unit_label, charity_id: p.item.charity_id } : null,
      charity_name: p.item?.charities?.name || 'Unknown charity',
    }));

    setPledges(mapped);
  }, [session?.user.id]);

  const fetchAll = useCallback(async () => {
    setError(null);
    try {
      await Promise.all([fetchBrowse(), fetchMine()]);
    } catch (err: any) {
      console.error('Error loading donate screen:', err);
      setError(err?.message || 'Failed to load');
    }
  }, [fetchBrowse, fetchMine]);

  useFocusEffect(
    useCallback(() => {
      // No spinner on reloads (loading starts true for the first one): the
      // page keeps its content and scroll position and updates in place.
      fetchAll().finally(() => setLoading(false));
    }, [fetchAll])
  );

  // Tap Donate again to refresh (pull-to-refresh is below).
  useTabRefresh('donate', fetchAll);
  // After pledging from an item's page, show "My pledges".
  useTabRefresh('donate:mine', () => {
    setTab('mine');
    fetchAll();
  });
  useAutoRefresh(fetchAll);

  // Realtime: keep remaining amounts live for everyone watching this screen.
  //
  // We deliberately do NOT depend on `fetchAll` here (it's a new function
  // identity on most renders) — supabase.removeChannel() is async and only
  // removes the channel from the client's internal registry once the
  // unsubscribe round-trip resolves, so re-running this effect on every
  // fetchAll change could ask for a new channel before the old one finished
  // tearing down. A ref sidesteps that while still always calling the
  // latest fetchAll.
  const fetchAllRef = useRef(fetchAll);
  useEffect(() => {
    fetchAllRef.current = fetchAll;
  }, [fetchAll]);

  useEffect(() => {
    // Generated fresh inside the effect body (not a ref) so that even React
    // Strict Mode's dev-only mount -> cleanup -> mount double-invoke gets a
    // brand new, never-before-used topic name on the second mount — a ref
    // would keep the same name across that remount, and since the first
    // mount's cleanup (removeChannel) hasn't resolved yet at that point,
    // supabase.channel(sameName) would hand back the still-subscribed old
    // channel instead of creating a new one, and calling .on() on it throws
    // "cannot add postgres_changes callbacks... after subscribe()".
    const channelName = `sponsorship-live-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const channel = supabase
      .channel(channelName)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'pledges' }, () => {
        fetchAllRef.current();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sponsorship_items' }, () => {
        fetchAllRef.current();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchAll();
    setRefreshing(false);
  };

  const grouped = useMemo(() => {
    const byCharity = new Map<string, BrowseItem[]>();
    for (const item of items) {
      const list = byCharity.get(item.charity_name) || [];
      list.push(item);
      byCharity.set(item.charity_name, list);
    }
    for (const list of byCharity.values()) {
      list.sort((a, b) => {
        const rank = (s: SponsorshipItemStatus) => (s === 'fully_pledged' || s === 'fulfilled' ? 1 : 0);
        return rank(a.status) - rank(b.status);
      });
    }
    return Array.from(byCharity.entries());
  }, [items]);

  const openPledgeModal = (item: BrowseItem) => {
    setSelectedItem({
      id: item.id,
      charity_id: item.charity_id,
      charity_name: item.charity_name,
      title: item.title,
      unit_label: item.unit_label,
      quantity_needed: item.quantity_needed,
      total_cost: item.total_cost,
      quantity_remaining: item.quantity_remaining,
      amount_remaining: item.amount_remaining,
    });
    setShowPledgeModal(true);
  };

  const toggleBankDetails = async (pledge: MyPledge) => {
    if (bankPledgeId === pledge.id) {
      setBankPledgeId(null);
      return;
    }
    const charityId = pledge.item?.charity_id;
    if (!charityId) return;
    try {
      if (!bankByCharity[charityId]) {
        const { data, error: bankError } = await supabase.rpc('get_bank_details', {
          p_charity_id: charityId,
        });
        if (bankError) throw bankError;
        const details = Array.isArray(data) ? data[0] : data;
        if (!details) throw new Error(`${pledge.charity_name} hasn't added their bank details yet`);
        setBankByCharity((cur) => ({ ...cur, [charityId]: details }));
      }
      setBankPledgeId(pledge.id);
    } catch (err: any) {
      Alert.alert('Bank details unavailable', err?.message || 'Failed to load bank details');
    }
  };

  const handleCopy = async (label: string, value: string) => {
    await Clipboard.setStringAsync(value);
    setCopiedField(label);
    await haptics.selection();
    setTimeout(() => setCopiedField((cur) => (cur === label ? null : cur)), 1500);
  };

  const confirmTransfer = (pledgeId: string) => {
    Alert.alert(
      "I've made the transfer",
      'This tells the charity to check for your transfer using the reference code.',
      [
        { text: 'Not yet', style: 'cancel' },
        {
          text: 'Confirm',
          onPress: async () => {
            try {
              await haptics.medium();
              const { error: updateError } = await supabase
                .from('pledges')
                .update({ status: 'transfer_claimed' })
                .eq('id', pledgeId);
              if (updateError) throw updateError;
              await haptics.success();
              fetchAll();
            } catch (err: any) {
              Alert.alert('Error', err?.message || 'Failed to update pledge');
            }
          },
        },
      ]
    );
  };

  const cancelPledge = (pledgeId: string) => {
    Alert.alert('Cancel pledge', 'Are you sure you want to cancel this pledge?', [
      { text: 'Back', style: 'cancel' },
      {
        text: 'Cancel pledge',
        style: 'destructive',
        onPress: async () => {
          try {
            await haptics.medium();
            const { error: updateError } = await supabase
              .from('pledges')
              .update({ status: 'cancelled' })
              .eq('id', pledgeId);
            if (updateError) throw updateError;
            await haptics.success();
            fetchAll();
          } catch (err: any) {
            Alert.alert('Error', err?.message || 'Failed to cancel pledge');
          }
        },
      },
    ]);
  };

  const renderItemCard = (item: BrowseItem) => {
    const isFullyPledged = item.status !== 'open';
    const progressPct = item.quantity_needed > 0 ? Math.min(1, item.quantity_pledged / item.quantity_needed) : 0;
    // One colour for every item (the old per-category colours meant nothing
    // to volunteers); the category is written on the badge instead.
    // Brand marigold for giving (teal stays for everything else).
    const barColor = Colors.accent;
    const catPair = Colors.category.teal;

    return (
      // Tap the card for the item's page (photos, why it helps, progress).
      <TouchableOpacity
        key={item.id}
        onPress={() => router.push({ pathname: '/donation/[id]', params: { id: item.id } })}
        activeOpacity={0.8}
        accessibilityHint="Opens more about this item"
        style={{ marginBottom: Layout.cardGap }}
      >
        <Card padding="md">
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: Spacing.sm }}>
            <View
              style={{
                backgroundColor: catPair.bg,
                paddingHorizontal: Spacing.md,
                paddingVertical: Spacing.xs,
                borderRadius: BorderRadius.pill,
              }}
            >
              <Text style={[Typography.badge, { color: catPair.text }]}>
                {`${labelForCategory(item.category)} · ${periodLabel(item.period_end)}`}
              </Text>
            </View>
            {isFullyPledged && (
              <Text style={[Typography.badge, { color: Colors.textTertiary }]}>Fully sponsored 🎉</Text>
            )}
          </View>

          <Text style={[Typography.cardTitle, { color: Colors.textPrimary, marginBottom: 2 }]}>
            {item.title}
          </Text>
          <Text style={[Typography.body, { color: Colors.textSecondary, marginBottom: Spacing.md }]}>
            {item.quantity_needed} {item.unit_label} · {formatMoney(item.total_cost)}
          </Text>

          <View
            style={{
              height: 8,
              borderRadius: BorderRadius.pill,
              backgroundColor: Colors.ringTrack,
              overflow: 'hidden',
              marginBottom: Spacing.sm,
            }}
          >
            <View
              style={{
                height: '100%',
                width: `${progressPct * 100}%`,
                backgroundColor: isFullyPledged ? Colors.textTertiary : barColor,
                borderRadius: BorderRadius.pill,
              }}
            />
          </View>

          <Text style={[Typography.meta, { color: Colors.textSecondary, marginBottom: Spacing.md }]}>
            {formatMoney(item.amount_pledged)} raised · {formatQuantity(item.quantity_remaining)} {item.unit_label} still needed
          </Text>

          {!isFullyPledged && (
            <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
              <View style={{ flex: 1 }}>
                <Button
                  label="See details"
                  onPress={() => router.push({ pathname: '/donation/[id]', params: { id: item.id } })}
                  variant="ghost"
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button label="Sponsor this" onPress={() => openPledgeModal(item)} variant="primary" />
              </View>
            </View>
          )}
        </Card>
      </TouchableOpacity>
    );
  };

  const PLEDGE_STEPS: { key: PledgeStatus; label: string }[] = [
    { key: 'pledged', label: 'Pledged' },
    { key: 'transfer_claimed', label: 'Transferred' },
    { key: 'received', label: 'Confirmed' },
  ];

  const renderPledgeCard = (pledge: MyPledge) => {
    const isTerminalBad = pledge.status === 'cancelled' || pledge.status === 'expired';
    const activeIndex = PLEDGE_STEPS.findIndex((s) => s.key === pledge.status);
    const bank = bankPledgeId === pledge.id && pledge.item ? bankByCharity[pledge.item.charity_id] : null;

    return (
      <View key={pledge.id} style={{ marginBottom: Layout.cardGap }}>
        <Card padding="md">
          <Text style={[Typography.cardTitle, { color: Colors.textPrimary }]}>
            {pledge.item?.title || 'Sponsorship item'}
          </Text>
          <Text style={[Typography.meta, { color: Colors.textSecondary, marginBottom: Spacing.md }]}>
            {pledge.charity_name} · {formatQuantity(pledge.quantity)} {pledge.item?.unit_label} · {formatMoney(Number(pledge.amount))}
          </Text>

          {isTerminalBad ? (
            <View
              style={{
                backgroundColor: Colors.category.coral.bg,
                borderRadius: BorderRadius.pill,
                paddingHorizontal: Spacing.md,
                paddingVertical: Spacing.xs,
                alignSelf: 'flex-start',
                marginBottom: Spacing.md,
              }}
            >
              <Text style={[Typography.badge, { color: Colors.category.coral.text }]}>
                {pledge.status === 'cancelled' ? 'Cancelled' : 'Expired'}
              </Text>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.md }}>
              {PLEDGE_STEPS.map((s, idx) => {
                const done = idx <= activeIndex;
                return (
                  <View key={s.key} style={{ flexDirection: 'row', alignItems: 'center', flex: idx < PLEDGE_STEPS.length - 1 ? 1 : undefined }}>
                    <View style={{ alignItems: 'center' }}>
                      <View
                        style={{
                          width: 22,
                          height: 22,
                          borderRadius: BorderRadius.pill,
                          backgroundColor: done ? Colors.primary : Colors.ringTrack,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {done && <Check size={13} color={Colors.cardBg} strokeWidth={2.5} />}
                      </View>
                      <Text style={[Typography.meta, { color: done ? Colors.primary : Colors.textTertiary, marginTop: 4, fontSize: 10 }]}>
                        {s.label}
                      </Text>
                    </View>
                    {idx < PLEDGE_STEPS.length - 1 && (
                      <View style={{ flex: 1, height: 2, backgroundColor: idx < activeIndex ? Colors.primary : Colors.ringTrack, marginHorizontal: 4, marginBottom: 14 }} />
                    )}
                  </View>
                );
              })}
            </View>
          )}

          {pledge.status === 'expired' && (
            <Text style={[Typography.meta, { color: Colors.textSecondary }]}>
              {`This pledge wasn't paid within 48 hours. If you've already sent the money, ${pledge.charity_name} can still confirm it.`}
            </Text>
          )}

          {pledge.status === 'received' && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
              <ReceivedTick />
              <Text style={[Typography.body, { color: Colors.primary, fontWeight: '500', flex: 1 }]}>
                Thank you — this donation has been confirmed received.
              </Text>
            </View>
          )}

          {pledge.status === 'pledged' && pledge.not_received_at && (
            <View
              style={{
                backgroundColor: Colors.category.amber.bg,
                borderRadius: BorderRadius.md,
                padding: Spacing.md,
                marginBottom: Spacing.md,
              }}
            >
              <Text style={[Typography.body, { color: Colors.category.amber.text, fontWeight: '600', marginBottom: 2 }]}>
                {`${pledge.charity_name} hasn't received your transfer yet`}
              </Text>
              <Text style={[Typography.meta, { color: Colors.textPrimary }]}>
                {"Please check the bank details and reference below and send it again if it didn't go through, then tap \"I've made the transfer\". If you're sure it was sent, contact the charity."}
              </Text>
            </View>
          )}

          {(pledge.status === 'pledged' || pledge.status === 'transfer_claimed') && (
            <View style={{ gap: Spacing.sm }}>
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
              {bank && (
                <View style={{ backgroundColor: Colors.surfaceMuted, borderRadius: BorderRadius.md, paddingHorizontal: Spacing.md }}>
                  {[
                    { label: 'Account name', value: bank.bank_account_name },
                    { label: 'Sort code', value: bank.bank_sort_code },
                    { label: 'Account number', value: bank.bank_account_number },
                    { label: 'Reference', value: pledge.reference },
                  ].map((row, idx) => (
                    <TouchableOpacity
                      key={row.label}
                      onPress={() => row.value && handleCopy(`${pledge.id}-${row.label}`, row.value)}
                      style={{
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        paddingVertical: Spacing.sm,
                        borderTopWidth: idx === 0 ? 0 : 1,
                        borderTopColor: Colors.border,
                      }}
                    >
                      <View>
                        <Text style={[Typography.meta, { color: Colors.textSecondary }]}>{row.label}</Text>
                        <Text style={[Typography.body, { color: Colors.textPrimary, fontWeight: '500' }]}>
                          {row.value || '—'}
                        </Text>
                      </View>
                      {copiedField === `${pledge.id}-${row.label}` ? (
                        <Check size={18} color={Colors.primary} strokeWidth={2} />
                      ) : (
                        <Copy size={18} color={Colors.textTertiary} strokeWidth={1.5} />
                      )}
                    </TouchableOpacity>
                  ))}
                </View>
              )}
              <Button
                label={bank ? 'Hide bank details' : 'Show bank details'}
                onPress={() => toggleBankDetails(pledge)}
                variant="ghost"
                size="sm"
              />
              {pledge.status === 'pledged' ? (
                <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
                  <View style={{ flex: 1 }}>
                    <Button label="I've made the transfer" onPress={() => confirmTransfer(pledge.id)} variant="primary" size="sm" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Button label="Cancel" onPress={() => cancelPledge(pledge.id)} variant="ghost" size="sm" />
                  </View>
                </View>
              ) : (
                // Once a transfer is claimed only the charity can cancel — they
                // can check their statement; the DB rejects a volunteer cancel here.
                <Text style={[Typography.meta, { color: Colors.textSecondary }]}>
                  Waiting for {pledge.charity_name} to confirm your transfer. If you need to cancel, contact them directly.
                </Text>
              )}
            </View>
          )}
        </Card>
      </View>
    );
  };

  return (
    // No bottom edge: the tab bar below already keeps clear of the gesture area.
    <SafeAreaView style={{ flex: 1, backgroundColor: Colors.pageBg }} edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: Layout.screenPaddingHorizontal, paddingBottom: Spacing.xxl }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={Colors.primary} />}
      >
        {/* Header: logo + SEVA and profile photo (same on every main page) */}
        <AppHeader />
        <View style={{ marginBottom: Spacing.lg }}>
          <Text style={[Typography.pageTitle, { color: Colors.textPrimary }]}>Sponsor</Text>
          <Text style={[Typography.body, { color: Colors.textSecondary, marginTop: 2 }]}>
            Small pledges add up to something big. See what local charities need right now.
          </Text>
        </View>

        {/* Segmented control */}
        <View
          style={{
            flexDirection: 'row',
            backgroundColor: Colors.surfaceMuted,
            borderRadius: BorderRadius.lg,
            padding: 4,
            marginBottom: Spacing.lg,
          }}
        >
          {(['browse', 'mine'] as const).map((t) => {
            const selected = tab === t;
            return (
              <TouchableOpacity
                key={t}
                onPress={() => setTab(t)}
                style={{
                  flex: 1,
                  paddingVertical: Spacing.sm,
                  borderRadius: BorderRadius.md,
                  alignItems: 'center',
                  backgroundColor: selected ? Colors.cardBg : 'transparent',
                }}
              >
                <Text style={[Typography.chip, { color: selected ? Colors.textPrimary : Colors.textSecondary, fontWeight: selected ? '500' : '400' }]}>
                  {t === 'browse' ? 'Browse' : 'My donations'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {error && (
          <View style={{ backgroundColor: Colors.category.coral.bg, padding: Spacing.md, borderRadius: BorderRadius.md, marginBottom: Spacing.lg }}>
            <Text style={{ color: Colors.category.coral.text, fontSize: 13 }}>{error}</Text>
          </View>
        )}

        {loading ? (
          <View>
            <SkeletonCard lines={4} />
            <SkeletonCard lines={4} />
            <SkeletonCard lines={4} />
          </View>
        ) : tab === 'browse' ? (
          grouped.length === 0 ? (
            <Text style={[Typography.body, { color: Colors.textSecondary, textAlign: 'center', paddingVertical: Spacing.xl }]}>
              Nothing needs sponsoring right now — check back Friday.
            </Text>
          ) : (
            grouped.map(([charityName, charityItems]) => (
              <View key={charityName} style={{ marginBottom: Spacing.xl }}>
                <Text style={[Typography.meta, { color: Colors.textSecondary, marginBottom: Spacing.md }]}>
                  {charityName.toUpperCase()}
                </Text>
                {charityItems.map((item) => renderItemCard(item))}
              </View>
            ))
          )
        ) : pledges.length === 0 ? (
          <Text style={[Typography.body, { color: Colors.textSecondary, textAlign: 'center', paddingVertical: Spacing.xl }]}>
            No pledges yet — browse what's needed above and make your first one.
          </Text>
        ) : (
          pledges.map((pledge) => renderPledgeCard(pledge))
        )}
      </ScrollView>

      <PledgeModal
        visible={showPledgeModal}
        item={selectedItem}
        onClose={() => setShowPledgeModal(false)}
        onSuccess={() => {
          setShowPledgeModal(false);
          setTab('mine');
          fetchAll();
        }}
      />
    </SafeAreaView>
  );
}

// Volunteer-only route: a coordinator is sent to their dashboard instead.
export default withRoleGuard(DonateScreen, 'volunteer');
