// "Generate more dates" for a weekly series: choose how many (quick picks,
// − / +, or type it), then add them after the last date already there.

import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Minus, Plus } from 'lucide-react-native';

import { Button, CloseButton } from '@/components/ui';
import { BorderRadius, Colors, Spacing, Typography } from '@/constants/design-tokens';
import { addDays } from '@/lib/series';

const QUICK_PICKS = [4, 8, 12, 26];
const MAX_WEEKS = 52;
const clamp = (n: number) => Math.max(1, Math.min(MAX_WEEKS, n));

const formatDate = (dateString: string) =>
  new Date(`${dateString}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

export function GenerateDatesSheet({
  visible,
  lastDate,
  busy,
  onGenerate,
  onClose,
}: {
  visible: boolean;
  /** The series' last date so far ("YYYY-MM-DD"), or null if none. */
  lastDate: string | null;
  busy?: boolean;
  onGenerate: (weeks: number) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [weeks, setWeeks] = useState(4);
  const [text, setText] = useState('4');

  const setBoth = (n: number) => {
    const v = clamp(n);
    setWeeks(v);
    setText(String(v));
  };

  // Roughly when the new dates run to: one per week after the last date.
  const until = lastDate ? addDays(lastDate, weeks * 7) : null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      onShow={() => setBoth(4)}
    >
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' }} onPress={onClose}>
        <Pressable
          style={{
            backgroundColor: Colors.cardBg,
            borderTopLeftRadius: BorderRadius.xxl,
            borderTopRightRadius: BorderRadius.xxl,
            padding: Spacing.lg,
            paddingBottom: insets.bottom + Spacing.lg,
            gap: Spacing.lg,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={[Typography.screenTitle, { color: Colors.textPrimary, flex: 1 }]}>Generate more dates</Text>
            <CloseButton onPress={onClose} />
          </View>

          <Text style={[Typography.body, { color: Colors.textSecondary, marginTop: -Spacing.sm }]}>
            {lastDate
              ? `How many more weeks? New dates start after ${formatDate(lastDate)}.`
              : 'How many weeks of dates? They start from today.'}
          </Text>

          {/* Quick picks */}
          <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
            {QUICK_PICKS.map((n) => {
              const selected = weeks === n;
              return (
                <TouchableOpacity
                  key={n}
                  onPress={() => setBoth(n)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  style={{
                    flex: 1,
                    paddingVertical: Spacing.sm,
                    borderRadius: BorderRadius.pill,
                    alignItems: 'center',
                    backgroundColor: selected ? Colors.primary : Colors.surfaceMuted,
                  }}
                >
                  <Text style={[Typography.chip, { color: selected ? Colors.cardBg : Colors.textPrimary, fontWeight: '600' }]}>
                    {n} weeks
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Or any number: − / + or type it */}
          <View style={{ alignItems: 'center', gap: Spacing.xs }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.lg }}>
              <TouchableOpacity
                onPress={() => setBoth(weeks - 1)}
                disabled={weeks <= 1}
                accessibilityLabel="One fewer week"
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  backgroundColor: Colors.surfaceMuted,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: weeks <= 1 ? 0.4 : 1,
                }}
              >
                <Minus size={18} color={Colors.textPrimary} strokeWidth={1.5} />
              </TouchableOpacity>
              <TextInput
                value={text}
                onChangeText={(t) => {
                  const digits = t.replace(/\D/g, '');
                  setText(digits);
                  const n = parseInt(digits, 10);
                  if (!isNaN(n) && n >= 1) setWeeks(clamp(n));
                }}
                onBlur={() => setBoth(parseInt(text, 10) || 1)}
                keyboardType="number-pad"
                returnKeyType="done"
                selectTextOnFocus
                maxLength={2}
                accessibilityLabel="Number of weeks"
                style={[
                  Typography.ringNumber,
                  {
                    color: Colors.textPrimary,
                    minWidth: 64,
                    textAlign: 'center',
                    borderBottomWidth: 2,
                    borderBottomColor: Colors.border,
                    paddingVertical: 2,
                  },
                ]}
              />
              <TouchableOpacity
                onPress={() => setBoth(weeks + 1)}
                disabled={weeks >= MAX_WEEKS}
                accessibilityLabel="One more week"
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  backgroundColor: Colors.surfaceMuted,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: weeks >= MAX_WEEKS ? 0.4 : 1,
                }}
              >
                <Plus size={18} color={Colors.textPrimary} strokeWidth={1.5} />
              </TouchableOpacity>
            </View>
            <Text style={[Typography.meta, { color: Colors.textSecondary, textAlign: 'center' }]}>
              {`${weeks} ${weeks === 1 ? 'week' : 'weeks'}${until ? `, up to around ${formatDate(until)}` : ''} · up to ${MAX_WEEKS} at a time`}
            </Text>
          </View>

          {busy ? (
            <ActivityIndicator color={Colors.primary} />
          ) : (
            <Button
              label={`Add ${weeks} ${weeks === 1 ? 'week' : 'weeks'} of dates`}
              onPress={() => onGenerate(weeks)}
              variant="primary"
              size="lg"
            />
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}
