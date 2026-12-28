// "How many volunteers?" on the Post, Edit and Edit-series forms.
//
//   Volunteers needed *            [ 6 ]
//   Happy to take more than that?  ( No, that's the limit ) ( Yes, extra hands welcome )
//   Upper limit (optional)         [   ]   <- only when extra hands are welcome
//
// On an existing session it also shows how many have signed up, places taken
// offline (phone / in person) and a Pause sign-ups switch. See lib/capacity.ts
// and migration 036 for the rules.

import { Alert, TouchableOpacity, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Input } from '@/components/ui';
import { BorderRadius, Colors, Spacing } from '@/constants/design-tokens';
import { allowsOverflow } from '@/lib/capacity';

const MAX_OFFLINE = 1000;

// ---------------------------------------------------------------------------
// Form state helpers
// ---------------------------------------------------------------------------

export interface CapacityForm {
  target: string;
  overflow: boolean;
  limit: string;
}

/** Form values from a saved row or series template. */
export function capacityFormFrom(row: {
  target_volunteers?: number | null;
  max_volunteers?: number | null;
  allow_overflow?: boolean | null;
}): CapacityForm {
  const overflow = allowsOverflow({
    allow_overflow: row.allow_overflow,
    max_volunteers: row.max_volunteers ?? null,
    target_volunteers: row.target_volunteers ?? null,
  });
  return {
    target: row.target_volunteers ? String(row.target_volunteers) : '',
    overflow,
    limit: overflow && row.max_volunteers ? String(row.max_volunteers) : '',
  };
}

const parseWhole = (text: string) => (/^\s*\d+\s*$/.test(text) ? parseInt(text, 10) : NaN);

/** An error to show, or null when the numbers make sense. */
export function validateCapacity(form: CapacityForm, offline?: string): string | null {
  const target = parseWhole(form.target);
  if (!form.target.trim() || isNaN(target) || target < 1) {
    return 'Volunteers needed must be at least 1';
  }
  if (form.overflow && form.limit.trim()) {
    const limit = parseWhole(form.limit);
    if (isNaN(limit) || limit < 1) return 'The upper limit must be a whole number, or leave it blank for no limit';
    if (limit <= target) {
      return `The upper limit (${limit}) needs to be more than the ${target} volunteers needed. To stop at ${target}, choose "No, that's the limit".`;
    }
  }
  if (offline !== undefined && offline.trim()) {
    const n = parseWhole(offline);
    if (isNaN(n) || n < 0 || n > MAX_OFFLINE) return 'Places taken offline must be a whole number (0 or more)';
  }
  return null;
}

/** The columns to save. */
export function capacityColumns(form: CapacityForm) {
  const target = parseWhole(form.target);
  const limit = form.overflow && form.limit.trim() ? parseWhole(form.limit) : null;
  return {
    target_volunteers: isNaN(target) ? null : target,
    allow_overflow: form.overflow,
    max_volunteers: limit !== null && !isNaN(limit) ? limit : null,
  };
}

export const offlineColumn = (offline: string) => {
  const n = parseWhole(offline);
  return { offline_signups: offline.trim() && !isNaN(n) ? n : 0 };
};

/** The new limit the form describes (null = no limit). */
export function formLimit(form: CapacityForm): number | null {
  const cols = capacityColumns(form);
  return cols.allow_overflow ? cols.max_volunteers : cols.target_volunteers;
}

/**
 * When the new limit is below the people already signed up, say what will
 * happen and let the coordinator go back. Resolves true to carry on saving.
 */
export function confirmCapacityChange(limit: number | null, signedUp: number): Promise<boolean> {
  if (limit === null || signedUp <= limit) return Promise.resolve(true);
  return new Promise((resolve) => {
    Alert.alert(
      'More people have already signed up',
      `${signedUp} ${signedUp === 1 ? 'person has' : 'people have'} already signed up, which is more than ${limit}. Nobody will be removed, but no new sign-ups will be taken until there's room.`,
      [
        { text: 'Go back', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Save anyway', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) }
    );
  });
}

// ---------------------------------------------------------------------------
// UI
// ---------------------------------------------------------------------------

function Choice({
  options,
  value,
  onChange,
  disabled,
}: {
  options: { value: boolean; label: string }[];
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <TouchableOpacity
            key={String(o.value)}
            onPress={() => onChange(o.value)}
            disabled={disabled}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            style={{
              flex: 1,
              paddingVertical: Spacing.md,
              paddingHorizontal: Spacing.sm,
              borderRadius: BorderRadius.md,
              backgroundColor: selected ? Colors.primary : Colors.surfaceMuted,
              borderWidth: selected ? 0 : 1,
              borderColor: Colors.border,
              justifyContent: 'center',
            }}
          >
            <ThemedText
              style={{
                color: selected ? Colors.cardBg : Colors.textPrimary,
                fontWeight: '600',
                fontSize: 13,
                textAlign: 'center',
              }}
            >
              {o.label}
            </ThemedText>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const Heading = ({ children }: { children: string }) => (
  <ThemedText style={{ color: Colors.textPrimary, fontSize: 14, fontWeight: '600', marginBottom: Spacing.xs }}>
    {children}
  </ThemedText>
);

const Hint = ({ children }: { children: string }) => (
  <ThemedText style={{ color: Colors.textSecondary, fontSize: 13, marginBottom: Spacing.md }}>
    {children}
  </ThemedText>
);

interface LiveProps {
  /** People with a place through the app (offline places not included). */
  appCount: number;
  /** Review mode: pending sign-ups don't hold a place yet. */
  reviewMode: boolean;
  paused: boolean;
  onChangePaused: (paused: boolean) => void;
  /** Omit to hide the offline field (e.g. a whole series). */
  offline?: string;
  onChangeOffline?: (text: string) => void;
  /** Extra words after "Right now", e.g. "next session (Fri 3 Jan)". */
  countLabel?: string;
}

export function CapacityFields({
  form,
  onChange,
  disabled,
  live,
}: {
  form: CapacityForm;
  onChange: (form: CapacityForm) => void;
  disabled?: boolean;
  live?: LiveProps;
}) {
  const set = (patch: Partial<CapacityForm>) => onChange({ ...form, ...patch });
  const offlineNum = live?.offline !== undefined ? parseWhole(live.offline) || 0 : 0;
  const total = live ? live.appCount + offlineNum : 0;

  return (
    <View style={{ gap: Spacing.lg }}>
      {live && (
        <View style={{ backgroundColor: Colors.primaryTintBg, borderRadius: BorderRadius.md, padding: Spacing.md }}>
          <ThemedText style={{ color: Colors.primary, fontWeight: '600' }}>
            {`Right now${live.countLabel ? `, ${live.countLabel}` : ''}: ${total} signed up`}
            {offlineNum > 0 ? ` (${live.appCount} in the app + ${offlineNum} offline)` : ''}
          </ThemedText>
          {live.reviewMode && (
            <ThemedText style={{ color: Colors.textSecondary, fontSize: 12, marginTop: Spacing.xs }}>
              {"People waiting for your review aren't counted until you accept them."}
            </ThemedText>
          )}
        </View>
      )}

      <Input
        label="Volunteers needed *"
        placeholder="e.g. 6"
        value={form.target}
        onChangeText={(target) => set({ target })}
        keyboardType="number-pad"
        editable={!disabled}
        helperText={
          form.overflow
            ? "How many you're hoping for. Volunteers see \"More needed\" until you get there."
            : 'Sign-ups stop at this number.'
        }
      />

      <View>
        <Heading>Happy to take more than that?</Heading>
        <Hint>Volunteers never see these numbers, only how many have signed up and how many spots are left.</Hint>
        <Choice
          value={form.overflow}
          onChange={(overflow) => set({ overflow })}
          disabled={disabled}
          options={[
            { value: false, label: "No, that's the limit" },
            { value: true, label: 'Yes, extra hands welcome' },
          ]}
        />
      </View>

      {form.overflow && (
        <Input
          label="Upper limit (optional)"
          placeholder="Leave blank for no limit"
          value={form.limit}
          onChangeText={(limit) => set({ limit })}
          keyboardType="number-pad"
          editable={!disabled}
          helperText="The most you can handle, e.g. room size or kit. Sign-ups stop here. Leave blank if everyone's welcome."
        />
      )}

      {live && live.onChangeOffline && (
        <Input
          label="Places taken offline"
          placeholder="0"
          value={live.offline}
          onChangeText={live.onChangeOffline}
          keyboardType="number-pad"
          editable={!disabled}
          helperText="People who signed up by phone, WhatsApp or in person. They take up places, so the app won't overbook."
        />
      )}

      {live && (
        <View>
          <Heading>Sign-ups</Heading>
          <Hint>
            {live.paused
              ? "Paused: volunteers can't sign up or bring more people. Everyone already signed up keeps their place."
              : 'Pause to stop new sign-ups at any time. Nobody already signed up is removed.'}
          </Hint>
          <Choice
            value={live.paused}
            onChange={live.onChangePaused}
            disabled={disabled}
            options={[
              { value: false, label: 'Open' },
              { value: true, label: '⏸ Paused' },
            ]}
          />
        </View>
      )}
    </View>
  );
}
