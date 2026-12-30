import { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Switch,
  KeyboardAvoidingView,
  Platform,
  Alert,
  TextInput,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Clipboard from 'expo-clipboard';
import { Copy, Check, Minus, Plus } from 'lucide-react-native';

import { Button, Input, CloseButton } from '@/components/ui';
import { Spacing, Colors, BorderRadius, Typography } from '@/constants/design-tokens';
import { supabase } from '@/lib/supabase';
import { haptics } from '@/lib/haptics';
import { useAuth } from '@/context/auth-context';
import { computePledgeAmount, formatQuantity, minimumPledge, formatMoney } from '@/lib/sponsorship-math';
import { isValidPhone } from '@/lib/phone';

export interface PledgeableItem {
  id: string;
  charity_id: string;
  charity_name: string;
  title: string;
  unit_label: string;
  quantity_needed: number;
  total_cost: number;
  quantity_remaining: number;
  /** Money still needed (038): pledges can be any amount up to this. */
  amount_remaining: number;
}

interface PledgeModalProps {
  visible: boolean;
  item: PledgeableItem | null;
  onClose: () => void;
  onSuccess: () => void;
}

type QuantityChoice = 'quarter' | 'half' | 'remaining' | 'custom';
// Custom: pick a number of items, or type any amount of money (038: a pledge
// can cover part of an item, e.g. £10 toward £3 meals).
type CustomMode = 'items' | 'money';

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function PledgeModal({ visible, item, onClose, onSuccess }: PledgeModalProps) {
  // Keeps the header and buttons clear of the notch and home bar.
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [quantityChoice, setQuantityChoice] = useState<QuantityChoice>('quarter');
  const [customQuantity, setCustomQuantity] = useState(1);
  const [customQuantityText, setCustomQuantityText] = useState('1');
  const [customMode, setCustomMode] = useState<CustomMode>('items');
  const [moneyText, setMoneyText] = useState('');
  const [giftAid, setGiftAid] = useState(false);
  const [giftAidFullName, setGiftAidFullName] = useState('');
  const [giftAidAddress, setGiftAidAddress] = useState('');
  const [giftAidPostcode, setGiftAidPostcode] = useState('');
  const [declarationChecked, setDeclarationChecked] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [remainingWarning, setRemainingWarning] = useState<number | null>(null);
  const [pledge, setPledge] = useState<{ id: string; reference: string; quantity: number; amount: number } | null>(null);
  const [bankDetails, setBankDetails] = useState<{
    bank_account_name: string | null;
    bank_sort_code: string | null;
    bank_account_number: string | null;
  } | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [bankUnavailable, setBankUnavailable] = useState(false);
  // The charity needs a way to reach donors about transfers. Older accounts
  // may have no phone yet, so ask here (as the sign-up sheet does).
  const [needsPhone, setNeedsPhone] = useState(false);
  const [phone, setPhone] = useState('');

  useEffect(() => {
    if (visible && item) {
      setStep(1);
      setQuantityChoice('quarter');
      const startQuantity = Math.max(1, Math.min(item.quantity_remaining, Math.round(item.quantity_needed * 0.25)) || 1);
      setCustomQuantity(startQuantity);
      setCustomQuantityText(String(startQuantity));
      setCustomMode('items');
      setMoneyText('');
      setGiftAid(false);
      setGiftAidAddress('');
      setGiftAidPostcode('');
      setDeclarationChecked(false);
      setError(null);
      setRemainingWarning(null);
      setPledge(null);
      setBankDetails(null);
      setBankUnavailable(false);

      setNeedsPhone(false);
      setPhone('');
      supabase
        .from('profiles')
        .select('full_name, phone')
        .eq('id', session?.user.id)
        .single()
        .then(({ data }) => {
          setGiftAidFullName(data?.full_name || '');
          setNeedsPhone(!data?.phone?.trim());
        });
    }
  }, [visible, item, session?.user.id]);

  // Everything below works in money: the database counts pledges by amount
  // and works out the share of items (038).
  const left = item ? Math.max(0, item.amount_remaining) : 0;
  const minPledge = minimumPledge(left);
  // Whole-item stepper goes up to the items still (even partly) needed.
  const maxItems = item ? Math.max(1, Math.ceil(item.quantity_remaining - 1e-9)) : 1;
  const amountForItems = (n: number) =>
    item ? Math.min(computePledgeAmount(n, item.total_cost, item.quantity_needed), left) : 0;

  const moneyValue = parseFloat(moneyText.replace(/[^0-9.]/g, ''));
  const moneyTyped = moneyText.trim() !== '' && !isNaN(moneyValue) && moneyValue > 0;
  const moneyAmount = moneyTyped ? Math.min(Math.round(moneyValue * 100) / 100, left) : 0;
  const costOfOne = item ? computePledgeAmount(1, item.total_cost, item.quantity_needed) : 0;

  // Stepper and typed number stay in step; typing is tidied up on blur.
  const setCustomQuantityBoth = (n: number) => {
    const v = clamp(n, 1, maxItems);
    setCustomQuantity(v);
    setCustomQuantityText(String(v));
  };
  const onTypeQuantity = (text: string) => {
    const digits = text.replace(/\D/g, '');
    setCustomQuantityText(digits);
    const n = parseInt(digits, 10);
    if (!isNaN(n) && n >= 1) setCustomQuantity(clamp(n, 1, maxItems));
  };

  // 25% / 50% are shares of what's STILL NEEDED (not the original total),
  // to the penny, never below the minimum pledge.
  const shareOfLeft = (fraction: number) =>
    Math.min(left, Math.max(minPledge, Math.floor(left * fraction * 100) / 100));

  const amount = useMemo(() => {
    if (!item) return 0;
    switch (quantityChoice) {
      case 'quarter':
        return shareOfLeft(0.25);
      case 'half':
        return shareOfLeft(0.5);
      case 'remaining':
        return left;
      case 'custom':
        return customMode === 'money' ? moneyAmount : amountForItems(clamp(customQuantity, 1, maxItems));
      default:
        return 0;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item, quantityChoice, customQuantity, customMode, moneyAmount, left, maxItems]);

  // The share of items this pays for (can be fractional).
  const quantity = item ? (amount * item.quantity_needed) / item.total_cost : 0;

  const handleCopy = async (label: string, value: string) => {
    await Clipboard.setStringAsync(value);
    setCopiedField(label);
    await haptics.selection();
    setTimeout(() => setCopiedField((cur) => (cur === label ? null : cur)), 1500);
  };

  const handleContinueFromAmount = () => {
    if (item && quantityChoice === 'custom' && customMode === 'money' && !moneyTyped) {
      setError('Type how much you’d like to give');
      return;
    }
    if (!item || amount <= 0 || amount > left + 1e-9) {
      setError('Please choose an amount');
      return;
    }
    if (amount < minPledge - 1e-9) {
      setError(`The smallest pledge is ${formatMoney(minPledge)}`);
      return;
    }
    setError(null);
    setStep(2);
  };

  const handleCreatePledge = async () => {
    if (!item || !session?.user.id) return;

    if (needsPhone && !isValidPhone(phone)) {
      setError('Please enter a valid phone number so the charity can reach you about your transfer');
      return;
    }

    if (giftAid) {
      if (!giftAidFullName.trim() || !giftAidAddress.trim() || !giftAidPostcode.trim()) {
        setError('Please fill in your name, address, and postcode for Gift Aid');
        return;
      }
      if (!declarationChecked) {
        setError('Please confirm the Gift Aid declaration');
        return;
      }
    }

    setLoading(true);
    setError(null);
    setRemainingWarning(null);

    try {
      if (needsPhone) {
        const { error: phoneError } = await supabase
          .from('profiles')
          .update({ phone: phone.trim() })
          .eq('id', session.user.id);
        if (phoneError) throw phoneError;
        setNeedsPhone(false);
      }

      // Block here (step C) rather than earlier, per spec — checked via a
      // boolean-only RPC so we never query the raw bank columns directly
      // (see SECURITY.md: the general charities policy would leak them).
      const { data: acceptsSponsorship, error: acceptsError } = await supabase.rpc(
        'charity_accepts_sponsorship',
        { p_charity_id: item.charity_id }
      );
      if (acceptsError) throw acceptsError;
      if (!acceptsSponsorship) {
        setBankUnavailable(true);
        setLoading(false);
        setStep(3);
        return;
      }

      // Friendly first check — the real guarantee is the DB-side
      // enforce_pledge_capacity_trigger, which locks the item row and is
      // race-safe; this just avoids a round trip to the server error for
      // the common case where nothing has changed.
      const { data: progress, error: progressError } = await supabase
        .from('sponsorship_item_progress')
        .select('amount_remaining')
        .eq('item_id', item.id)
        .single();
      if (progressError) throw progressError;

      const actualLeft = Number(progress?.amount_remaining ?? 0);
      if (amount > actualLeft + 1e-9) {
        setRemainingWarning(actualLeft);
        setLoading(false);
        return;
      }

      const { data: inserted, error: insertError } = await supabase
        .from('pledges')
        .insert({
          item_id: item.id,
          volunteer_id: session.user.id,
          // The database recomputes the share of items from the amount.
          quantity: Math.max(0.0001, Number(quantity.toFixed(4))),
          amount,
          gift_aid: giftAid,
          gift_aid_full_name: giftAid ? giftAidFullName.trim() : null,
          gift_aid_address: giftAid ? giftAidAddress.trim() : null,
          gift_aid_postcode: giftAid ? giftAidPostcode.trim() : null,
        })
        .select('id, reference, quantity, amount')
        .single();

      if (insertError) {
        // The DB trigger is the real source of truth — if someone else's
        // pledge landed between our friendly check above and this insert,
        // it rejects here instead of allowing an over-pledge.
        if (insertError.message?.includes('left (requested')) {
          const { data: freshProgress } = await supabase
            .from('sponsorship_item_progress')
            .select('amount_remaining')
            .eq('item_id', item.id)
            .single();
          setRemainingWarning(Number(freshProgress?.amount_remaining ?? 0));
          setLoading(false);
          return;
        }
        throw insertError;
      }

      const { data: bank, error: bankError } = await supabase.rpc('get_bank_details', {
        p_charity_id: item.charity_id,
      });
      if (bankError) throw bankError;

      setPledge(inserted);
      setBankDetails(Array.isArray(bank) ? bank[0] : bank);
      await haptics.success();
      setStep(3);
    } catch (err: any) {
      console.error('Error creating pledge:', err);
      await haptics.warning();
      setError(err?.message || 'Failed to create pledge');
    } finally {
      setLoading(false);
    }
  };

  const adjustToAvailable = () => {
    if (remainingWarning === null) return;
    setQuantityChoice('custom');
    setCustomMode('money');
    setMoneyText(remainingWarning.toFixed(2));
    setRemainingWarning(null);
    setStep(1);
  };

  const handleConfirmTransfer = () => {
    if (!pledge) return;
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
                .eq('id', pledge.id);
              if (updateError) throw updateError;
              await haptics.success();
              onSuccess();
            } catch (err: any) {
              Alert.alert('Error', err?.message || 'Failed to update pledge');
            }
          },
        },
      ]
    );
  };

  if (!item) return null;

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1, backgroundColor: Colors.cardBg }}
      >
        {/* Header: clear of the iPhone's notch / Dynamic Island */}
        <View
          style={{
            paddingHorizontal: Spacing.lg,
            paddingTop: insets.top + Spacing.md,
            paddingBottom: Spacing.lg,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottomWidth: 1,
            borderBottomColor: Colors.border,
          }}
        >
          <Text style={[Typography.screenTitle, { color: Colors.textPrimary, flex: 1 }]}>
            {step === 1 ? 'Choose amount' : step === 2 ? 'Gift Aid' : 'Transfer details'}
          </Text>
          <CloseButton onPress={onClose} disabled={loading} />
        </View>

        <ScrollView contentContainerStyle={{ padding: Spacing.lg, gap: Spacing.lg }}>
          {loading && (
            <View style={{ alignItems: 'center', paddingVertical: Spacing.xxl, gap: Spacing.md }}>
              <ActivityIndicator size="large" color={Colors.primary} />
              <Text style={[Typography.body, { color: Colors.textSecondary }]}>Just a moment...</Text>
            </View>
          )}

          {!loading && step === 1 && (
            <>
              <View
                style={{
                  backgroundColor: Colors.surfaceMuted,
                  borderRadius: BorderRadius.md,
                  padding: Spacing.md,
                }}
              >
                <Text style={[Typography.cardTitle, { color: Colors.textPrimary }]}>{item.title}</Text>
                <Text style={[Typography.meta, { color: Colors.textSecondary, marginTop: 2 }]}>
                  {`${item.charity_name} • ${formatMoney(left)} still needed (about ${formatQuantity(item.quantity_remaining)} ${item.unit_label})`}
                </Text>
              </View>

              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
                {(
                  [
                    { key: 'quarter', label: `25% · ${formatMoney(shareOfLeft(0.25))}` },
                    { key: 'half', label: `50% · ${formatMoney(shareOfLeft(0.5))}` },
                    { key: 'remaining', label: `All of it · ${formatMoney(left)}` },
                    { key: 'custom', label: 'Custom' },
                  ] as { key: QuantityChoice; label: string }[]
                ).map((opt) => {
                  const selected = quantityChoice === opt.key;
                  return (
                    <TouchableOpacity
                      key={opt.key}
                      onPress={() => setQuantityChoice(opt.key)}
                      style={{
                        paddingHorizontal: Spacing.md,
                        paddingVertical: Spacing.sm,
                        borderRadius: BorderRadius.pill,
                        backgroundColor: selected ? Colors.primary : Colors.surfaceMuted,
                      }}
                    >
                      <Text
                        style={[
                          Typography.chip,
                          { color: selected ? Colors.cardBg : Colors.textSecondary, fontWeight: selected ? '500' : '400' },
                        ]}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={[Typography.meta, { color: Colors.textSecondary, marginTop: -Spacing.sm }]}>
                {`25% and 50% are of what's still needed (${formatMoney(left)}). Or choose Custom for any amount from ${formatMoney(minPledge)}.`}
              </Text>

              {quantityChoice === 'custom' && (
                <View style={{ gap: Spacing.md }}>
                  {/* Items or money */}
                  <View
                    style={{
                      flexDirection: 'row',
                      alignSelf: 'center',
                      backgroundColor: Colors.surfaceMuted,
                      borderRadius: BorderRadius.pill,
                      padding: 2,
                    }}
                  >
                    {(
                      [
                        { key: 'items', label: `Number of ${item.unit_label}` },
                        { key: 'money', label: 'Amount (£)' },
                      ] as { key: CustomMode; label: string }[]
                    ).map((m) => {
                      const selected = customMode === m.key;
                      return (
                        <TouchableOpacity
                          key={m.key}
                          onPress={() => setCustomMode(m.key)}
                          accessibilityRole="radio"
                          accessibilityState={{ selected }}
                          style={{
                            paddingHorizontal: Spacing.md,
                            paddingVertical: 6,
                            borderRadius: BorderRadius.pill,
                            backgroundColor: selected ? Colors.primary : 'transparent',
                          }}
                        >
                          <Text style={[Typography.chip, { color: selected ? Colors.cardBg : Colors.textSecondary }]}>
                            {m.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  {customMode === 'items' ? (
                    <View style={{ alignItems: 'center', gap: Spacing.xs }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.lg }}>
                        <TouchableOpacity
                          onPress={() => setCustomQuantityBoth(customQuantity - 1)}
                          disabled={customQuantity <= 1}
                          accessibilityLabel="One fewer"
                          style={{
                            width: 40,
                            height: 40,
                            borderRadius: BorderRadius.pill,
                            backgroundColor: Colors.surfaceMuted,
                            alignItems: 'center',
                            justifyContent: 'center',
                            opacity: customQuantity <= 1 ? 0.4 : 1,
                          }}
                        >
                          <Minus size={18} color={Colors.textPrimary} strokeWidth={1.5} />
                        </TouchableOpacity>
                        {/* Tap the number to type it */}
                        <TextInput
                          value={customQuantityText}
                          onChangeText={onTypeQuantity}
                          onBlur={() => setCustomQuantityBoth(parseInt(customQuantityText, 10) || 1)}
                          keyboardType="number-pad"
                          returnKeyType="done"
                          selectTextOnFocus
                          maxLength={String(maxItems).length}
                          accessibilityLabel={`Number of ${item.unit_label}`}
                          style={[
                            Typography.ringNumber,
                            {
                              color: Colors.textPrimary,
                              minWidth: 72,
                              textAlign: 'center',
                              borderBottomWidth: 2,
                              borderBottomColor: Colors.border,
                              paddingVertical: 2,
                            },
                          ]}
                        />
                        <TouchableOpacity
                          onPress={() => setCustomQuantityBoth(customQuantity + 1)}
                          disabled={customQuantity >= maxItems}
                          accessibilityLabel="One more"
                          style={{
                            width: 40,
                            height: 40,
                            borderRadius: BorderRadius.pill,
                            backgroundColor: Colors.surfaceMuted,
                            alignItems: 'center',
                            justifyContent: 'center',
                            opacity: customQuantity >= maxItems ? 0.4 : 1,
                          }}
                        >
                          <Plus size={18} color={Colors.textPrimary} strokeWidth={1.5} />
                        </TouchableOpacity>
                      </View>
                      <Text style={[Typography.meta, { color: Colors.textSecondary }]}>
                        {`Tap the number to type it · up to ${maxItems}`}
                      </Text>
                    </View>
                  ) : (
                    <View style={{ alignItems: 'center', gap: Spacing.xs }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        <Text style={[Typography.ringNumber, { color: Colors.textPrimary }]}>£</Text>
                        <TextInput
                          value={moneyText}
                          onChangeText={(t) => setMoneyText(t.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1'))}
                          placeholder="0"
                          placeholderTextColor={Colors.textTertiary}
                          keyboardType="decimal-pad"
                          returnKeyType="done"
                          autoFocus
                          maxLength={8}
                          accessibilityLabel="Amount in pounds"
                          style={[
                            Typography.ringNumber,
                            {
                              color: Colors.textPrimary,
                              minWidth: 96,
                              textAlign: 'center',
                              borderBottomWidth: 2,
                              borderBottomColor: Colors.border,
                              paddingVertical: 2,
                            },
                          ]}
                        />
                      </View>
                      <Text style={[Typography.meta, { color: Colors.textSecondary, textAlign: 'center' }]}>
                        {!moneyTyped
                          ? `Any amount from ${formatMoney(minPledge)} up to ${formatMoney(left)}. Each of the ${item.unit_label} costs about ${formatMoney(costOfOne)}.`
                          : moneyValue < minPledge - 1e-9
                            ? `The smallest pledge is ${formatMoney(minPledge)}`
                            : moneyValue > left + 1e-9
                              ? `Only ${formatMoney(left)} is still needed, so your pledge will be ${formatMoney(left)}`
                              : `${formatMoney(moneyAmount)} covers about ${formatQuantity(quantity)} ${item.unit_label}`}
                      </Text>
                    </View>
                  )}
                </View>
              )}

              <View
                style={{
                  backgroundColor: Colors.primaryTintBg,
                  borderRadius: BorderRadius.md,
                  padding: Spacing.md,
                  alignItems: 'center',
                }}
              >
                <Text style={[Typography.body, { color: Colors.primary, fontWeight: '500' }]}>
                  {`About ${formatQuantity(quantity)} ${item.unit_label} • ${formatMoney(amount)}`}
                </Text>
              </View>

              {error && (
                <Text style={{ color: Colors.category.coral.text, fontSize: 13 }}>{error}</Text>
              )}
            </>
          )}

          {!loading && step === 2 && (
            <>
              {needsPhone && (
                <Input
                  label="Your phone number *"
                  placeholder="e.g. 07700 900123"
                  value={phone}
                  onChangeText={setPhone}
                  keyboardType="phone-pad"
                  autoComplete="tel"
                  textContentType="telephoneNumber"
                  helperText="So the charity can reach you about your transfer. It will also be saved to your profile."
                />
              )}
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  backgroundColor: Colors.surfaceMuted,
                  borderRadius: BorderRadius.md,
                  padding: Spacing.md,
                }}
              >
                <Text style={[Typography.body, { color: Colors.textPrimary, flex: 1, marginRight: Spacing.md }]}>
                  I am a UK taxpayer and want to add Gift Aid
                </Text>
                <Switch
                  value={giftAid}
                  onValueChange={setGiftAid}
                  trackColor={{ true: Colors.primary, false: Colors.border }}
                />
              </View>

              <Text style={[Typography.meta, { color: Colors.textSecondary }]}>
                Gift Aid lets the charity claim an extra 25p per £1 from HMRC at no cost to you. You
                must have paid at least as much UK Income/Capital Gains Tax this year as all
                charities will reclaim on your donations.
              </Text>

              {giftAid && (
                <>
                  <Input
                    label="Full name"
                    value={giftAidFullName}
                    onChangeText={setGiftAidFullName}
                  />
                  <Input
                    label="Home address"
                    value={giftAidAddress}
                    onChangeText={setGiftAidAddress}
                    multiline
                    numberOfLines={2}
                  />
                  <Input
                    label="Postcode"
                    value={giftAidPostcode}
                    onChangeText={setGiftAidPostcode}
                    autoCapitalize="characters"
                  />

                  <TouchableOpacity
                    onPress={() => setDeclarationChecked((c) => !c)}
                    style={{ flexDirection: 'row', gap: Spacing.md, alignItems: 'flex-start' }}
                  >
                    <View
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: BorderRadius.sm,
                        borderWidth: 1,
                        borderColor: declarationChecked ? Colors.primary : Colors.border,
                        backgroundColor: declarationChecked ? Colors.primary : Colors.cardBg,
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginTop: 2,
                      }}
                    >
                      {declarationChecked && <Check size={14} color={Colors.cardBg} strokeWidth={2.5} />}
                    </View>
                    <Text style={[Typography.meta, { color: Colors.textSecondary, flex: 1 }]}>
                      I confirm I want the charity to treat this donation, and any donations I make in
                      the future or have made in the past 4 years, as Gift Aid donations. I understand
                      that if I pay less Income Tax/Capital Gains Tax in the current tax year than the
                      amount of Gift Aid claimed on all my donations, it is my responsibility to pay
                      any difference.
                    </Text>
                  </TouchableOpacity>
                </>
              )}

              {error && (
                <Text style={{ color: Colors.category.coral.text, fontSize: 13 }}>{error}</Text>
              )}
            </>
          )}

          {!loading && step === 3 && bankUnavailable && (
            <View
              style={{
                backgroundColor: Colors.category.amber.bg,
                borderRadius: BorderRadius.md,
                padding: Spacing.lg,
                alignItems: 'center',
                gap: Spacing.sm,
              }}
            >
              <Text style={[Typography.body, { color: Colors.category.amber.text, textAlign: 'center', fontWeight: '500' }]}>
                {item.charity_name} hasn't added their bank details yet
              </Text>
              <Text style={[Typography.meta, { color: Colors.category.amber.text, textAlign: 'center' }]}>
                We can't take a pledge until they do — please check back soon.
              </Text>
            </View>
          )}

          {!loading && step === 3 && !bankUnavailable && pledge && (
            <>
              <View
                style={{
                  backgroundColor: Colors.primaryTintBg,
                  borderRadius: BorderRadius.md,
                  padding: Spacing.lg,
                  alignItems: 'center',
                }}
              >
                <Text style={[Typography.meta, { color: Colors.textSecondary }]}>Reference</Text>
                <TouchableOpacity
                  onPress={() => handleCopy('reference', pledge.reference)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginTop: Spacing.xs }}
                >
                  <Text
                    style={{
                      fontFamily: 'monospace',
                      fontSize: 28,
                      fontWeight: '500',
                      color: Colors.primary,
                      letterSpacing: 2,
                    }}
                  >
                    {pledge.reference}
                  </Text>
                  {copiedField === 'reference' ? (
                    <Check size={20} color={Colors.primary} strokeWidth={2} />
                  ) : (
                    <Copy size={18} color={Colors.primary} strokeWidth={1.5} />
                  )}
                </TouchableOpacity>
                <Text style={[Typography.meta, { color: Colors.textSecondary, marginTop: Spacing.sm, textAlign: 'center' }]}>
                  Use this exact reference so {item.charity_name} can match your transfer
                </Text>
              </View>

              <View
                style={{
                  backgroundColor: Colors.surfaceMuted,
                  borderRadius: BorderRadius.md,
                  padding: Spacing.md,
                }}
              >
                <Text style={[Typography.cardTitle, { color: Colors.textPrimary, marginBottom: Spacing.md }]}>
                  {formatMoney(pledge.amount)}
                </Text>

                {[
                  { label: 'Account name', value: bankDetails?.bank_account_name },
                  { label: 'Sort code', value: bankDetails?.bank_sort_code },
                  { label: 'Account number', value: bankDetails?.bank_account_number },
                ].map((row) => (
                  <View
                    key={row.label}
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      paddingVertical: Spacing.sm,
                      borderTopWidth: 1,
                      borderTopColor: Colors.border,
                    }}
                  >
                    <View>
                      <Text style={[Typography.meta, { color: Colors.textSecondary }]}>{row.label}</Text>
                      <Text style={[Typography.body, { color: Colors.textPrimary, fontWeight: '500' }]}>
                        {row.value || '—'}
                      </Text>
                    </View>
                    {row.value && (
                      <TouchableOpacity onPress={() => handleCopy(row.label, row.value!)}>
                        {copiedField === row.label ? (
                          <Check size={18} color={Colors.primary} strokeWidth={2} />
                        ) : (
                          <Copy size={18} color={Colors.textTertiary} strokeWidth={1.5} />
                        )}
                      </TouchableOpacity>
                    )}
                  </View>
                ))}
              </View>

              <Text style={[Typography.meta, { color: Colors.textSecondary, textAlign: 'center' }]}>
                Your pledge reserves these items for 48 hours
              </Text>
            </>
          )}

          {remainingWarning !== null && (
            <View
              style={{
                backgroundColor: Colors.category.amber.bg,
                borderRadius: BorderRadius.md,
                padding: Spacing.md,
                gap: Spacing.sm,
              }}
            >
              <Text style={{ color: Colors.category.amber.text }}>
                {remainingWarning > 0
                  ? `Someone just pledged too, so only ${formatMoney(remainingWarning)} is still needed. Pledge that instead?`
                  : 'Someone just covered the rest of this. Thank you for wanting to help!'}
              </Text>
              {remainingWarning > 0 && (
                <Button label={`Pledge ${formatMoney(remainingWarning)}`} onPress={adjustToAvailable} variant="primary" size="sm" />
              )}
            </View>
          )}
        </ScrollView>

        {!loading && (
          <View
            style={{
              paddingHorizontal: Spacing.lg,
              paddingTop: Spacing.lg,
              paddingBottom: insets.bottom + Spacing.lg,
              gap: Spacing.md,
              borderTopWidth: 1,
              borderTopColor: Colors.border,
            }}
          >
            {step === 1 && <Button label="Continue" onPress={handleContinueFromAmount} variant="primary" size="lg" />}
            {step === 2 && (
              <>
                <Button label="Continue" onPress={handleCreatePledge} variant="primary" size="lg" />
                <Button label="Back" onPress={() => setStep(1)} variant="ghost" size="lg" />
              </>
            )}
            {step === 3 && bankUnavailable && <Button label="Close" onPress={onClose} variant="primary" size="lg" />}
            {step === 3 && !bankUnavailable && (
              <>
                <Button label="I've made the transfer" onPress={handleConfirmTransfer} variant="primary" size="lg" />
                <Button label="I'll do it later" onPress={onSuccess} variant="ghost" size="lg" />
              </>
            )}
          </View>
        )}
      </KeyboardAvoidingView>
    </Modal>
  );
}
