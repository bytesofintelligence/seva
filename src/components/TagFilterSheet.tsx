// Browse "Filter" sheet: for each "What does this need?" tag, volunteers pick
// Any / Yes / No, e.g. "Heavy lifting: No" hides everything that needs heavy
// lifting, "Speaks Gujarati: Yes" shows only opportunities that need it.
// Custom (free-text) tags aren't filterable.

import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';

import { Button } from '@/components/ui';
import { RequirementIcon } from '@/components/Requirements';
import { BorderRadius, Colors, Spacing, Typography } from '@/constants/design-tokens';
import { REQUIREMENTS, getRequirement } from '@/constants/requirements';

export type TagChoice = 'yes' | 'no';
/** requirement key -> Yes (must need it) / No (must not need it). Missing = Any. */
export type TagFilters = Record<string, TagChoice>;

/** Does an opportunity's tag list pass the filters? */
export function matchesTagFilters(requirements: string[] | null | undefined, filters: TagFilters): boolean {
  const has = new Set(requirements ?? []);
  return Object.entries(filters).every(([key, choice]) => (choice === 'yes' ? has.has(key) : !has.has(key)));
}

/** Chip text for an active filter, e.g. "Heavy lifting: no". */
export function tagFilterLabel(key: string, choice: TagChoice): string {
  return `${getRequirement(key)?.label ?? key}: ${choice === 'yes' ? 'yes' : 'no'}`;
}

const OPTIONS: { value: TagChoice | null; label: string }[] = [
  { value: null, label: 'Any' },
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
];

export function TagFilterSheet({
  visible,
  filters,
  countFor,
  onApply,
  onClose,
}: {
  visible: boolean;
  filters: TagFilters;
  /** How many opportunities these filters would show (for the button). */
  countFor: (filters: TagFilters) => number;
  onApply: (filters: TagFilters) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  // Changes stay in the sheet until "Show N".
  // Each time it opens, start from the filters currently applied.
  const [draft, setDraft] = useState<TagFilters>(filters);

  const setChoice = (key: string, value: TagChoice | null) => {
    setDraft((d) => {
      const next = { ...d };
      if (value) next[key] = value;
      else delete next[key];
      return next;
    });
  };

  const count = countFor(draft);
  const active = Object.keys(draft).length;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      onShow={() => setDraft(filters)}
    >
      <Pressable
        style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' }}
        onPress={onClose}
      >
        <Pressable
          style={{
            backgroundColor: Colors.cardBg,
            borderTopLeftRadius: BorderRadius.xxl,
            borderTopRightRadius: BorderRadius.xxl,
            paddingTop: Spacing.lg,
            paddingBottom: insets.bottom + Spacing.lg,
            maxHeight: '85%',
          }}
        >
          {/* Header */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: Spacing.lg,
              marginBottom: Spacing.xs,
            }}
          >
            <Text style={[Typography.screenTitle, { color: Colors.textPrimary, flex: 1 }]}>Filter</Text>
            <TouchableOpacity
              onPress={onClose}
              accessibilityLabel="Close"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={{
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: Colors.surfaceMuted,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <X size={18} color={Colors.textPrimary} strokeWidth={2} />
            </TouchableOpacity>
          </View>
          <Text
            style={[
              Typography.body,
              { color: Colors.textSecondary, paddingHorizontal: Spacing.lg, marginBottom: Spacing.md },
            ]}
          >
            {"Yes shows only opportunities that need it. No hides them."}
          </Text>

          <ScrollView contentContainerStyle={{ paddingHorizontal: Spacing.lg }}>
            {REQUIREMENTS.map((r) => {
              const value = draft[r.key] ?? null;
              return (
                <View
                  key={r.key}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingVertical: Spacing.md,
                    borderBottomWidth: 1,
                    borderBottomColor: Colors.border,
                    gap: Spacing.md,
                  }}
                >
                  <View style={{ width: 24, alignItems: 'center' }}>
                    <RequirementIcon requirement={r} size={18} />
                  </View>
                  <Text style={{ flex: 1, fontSize: 15, color: Colors.textPrimary }}>{r.label}</Text>

                  {/* Any / Yes / No */}
                  <View
                    style={{
                      flexDirection: 'row',
                      backgroundColor: Colors.surfaceMuted,
                      borderRadius: BorderRadius.pill,
                      padding: 2,
                    }}
                    accessibilityRole="radiogroup"
                    accessibilityLabel={r.label}
                  >
                    {OPTIONS.map((o) => {
                      const selected = value === o.value;
                      return (
                        <TouchableOpacity
                          key={o.label}
                          onPress={() => setChoice(r.key, o.value)}
                          accessibilityRole="radio"
                          accessibilityState={{ selected }}
                          accessibilityLabel={`${r.label}: ${o.label}`}
                          style={{
                            paddingHorizontal: 12,
                            paddingVertical: 6,
                            borderRadius: BorderRadius.pill,
                            backgroundColor: selected
                              ? o.value === 'no'
                                ? Colors.textPrimary
                                : Colors.primary
                              : 'transparent',
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 13,
                              fontWeight: selected ? '600' : '400',
                              color: selected ? Colors.cardBg : Colors.textSecondary,
                            }}
                          >
                            {o.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              );
            })}
          </ScrollView>

          {/* Footer */}
          <View
            style={{
              flexDirection: 'row',
              gap: Spacing.md,
              paddingHorizontal: Spacing.lg,
              paddingTop: Spacing.lg,
            }}
          >
            <View style={{ flex: 1 }}>
              <Button label="Clear all" onPress={() => setDraft({})} variant="ghost" size="lg" disabled={active === 0} />
            </View>
            <View style={{ flex: 2 }}>
              <Button
                label={count === 0 ? 'No matches' : `Show ${count} ${count === 1 ? 'opportunity' : 'opportunities'}`}
                onPress={() => {
                  onApply(draft);
                  onClose();
                }}
                variant="primary"
                size="lg"
                disabled={count === 0 && active > 0}
              />
            </View>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
