// Phone number as two boxes: the country (flag + dialling code, tap to pick
// from every country) and the number. Checked for the chosen country, with
// a friendly hint when it doesn't look right. The value passed in and out is
// one string, saved in international form ("+44 7700 900123").

import { useMemo, useState } from 'react';
import { FlatList, Modal, Platform, Pressable, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check, ChevronDown, Search } from 'lucide-react-native';

import { CloseButton } from './NavButtons';
import { BorderRadius, Colors, Spacing, Typography } from '@/constants/design-tokens';
import { COUNTRIES, flagFor, type Country } from '@/constants/countries';
import { joinPhone, phoneProblem, splitPhone } from '@/lib/phone';

interface PhoneInputProps {
  label?: string;
  value: string;
  onChangeText: (value: string) => void;
  helperText?: string;
  placeholder?: string;
  testID?: string;
}

export function PhoneInput({ label, value, onChangeText, helperText, placeholder, testID }: PhoneInputProps) {
  // The boxes, plus the saved value they were last read from. When the value
  // changes from outside (e.g. the profile finishes loading), re-read it.
  const [boxes, setBoxes] = useState(() => ({ ...splitPhone(value), source: value }));
  if (value !== boxes.source) {
    setBoxes({ ...splitPhone(value), source: value });
  }
  const [touched, setTouched] = useState(false);
  const [picking, setPicking] = useState(false);

  const country = COUNTRIES.find((c) => c.iso === boxes.iso) ?? COUNTRIES.find((c) => c.iso === 'GB')!;
  const problem = touched ? phoneProblem(boxes.iso, boxes.national) : null;

  const update = (iso: string, national: string) => {
    const joined = joinPhone(iso, national);
    setBoxes({ iso, national, source: joined });
    onChangeText(joined);
  };

  return (
    <View style={{ marginBottom: Spacing.lg }}>
      {label && (
        <Text style={{ color: Colors.textPrimary, fontSize: 13, fontWeight: '500', marginBottom: Spacing.sm }}>{label}</Text>
      )}

      <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
        {/* Country */}
        <TouchableOpacity
          onPress={() => setPicking(true)}
          accessibilityRole="button"
          accessibilityLabel={`Country: ${country.name}, +${country.dial}. Tap to change`}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            backgroundColor: Colors.surfaceMuted,
            borderRadius: BorderRadius.md,
            paddingHorizontal: Spacing.md,
            minHeight: 48,
          }}
        >
          <Text style={{ fontSize: 20, lineHeight: 26 }}>{flagFor(country.iso)}</Text>
          <Text style={{ fontSize: 14, color: Colors.textPrimary, fontWeight: '500' }}>{`+${country.dial}`}</Text>
          <ChevronDown size={16} color={Colors.textSecondary} strokeWidth={1.75} />
        </TouchableOpacity>

        {/* Number */}
        <View
          style={{
            flex: 1,
            backgroundColor: Colors.surfaceMuted,
            borderRadius: BorderRadius.md,
            paddingHorizontal: Spacing.md,
            justifyContent: 'center',
            minHeight: 48,
            borderWidth: problem ? 1 : 0,
            borderColor: problem ? Colors.category.coral.text : 'transparent',
          }}
        >
          <TextInput
            value={boxes.national}
            onChangeText={(t) => update(boxes.iso, t)}
            onBlur={() => setTouched(true)}
            placeholder={placeholder ?? (country.iso === 'GB' ? '07700 900123' : 'Phone number')}
            placeholderTextColor={Colors.textTertiary}
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
            testID={testID}
            style={{ color: Colors.textPrimary, fontSize: 14, paddingVertical: Spacing.sm }}
          />
        </View>
      </View>

      {problem ? (
        <Text style={{ color: Colors.category.coral.text, fontSize: 12, lineHeight: 16, marginTop: Spacing.xs }}>{problem}</Text>
      ) : helperText ? (
        <Text style={{ color: Colors.textSecondary, fontSize: 12, lineHeight: 16, marginTop: Spacing.xs }}>{helperText}</Text>
      ) : null}

      <CountryPicker
        visible={picking}
        selected={country.iso}
        onClose={() => setPicking(false)}
        onSelect={(c) => {
          setPicking(false);
          update(c.iso, boxes.national);
        }}
      />
    </View>
  );
}

/** Searchable list of every country, the UK first. */
function CountryPicker({
  visible,
  selected,
  onClose,
  onSelect,
}: {
  visible: boolean;
  selected: string;
  onClose: () => void;
  onSelect: (country: Country) => void;
}) {
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');

  const list = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^\+/, '');
    const uk = COUNTRIES.find((c) => c.iso === 'GB')!;
    const ordered = [uk, ...COUNTRIES.filter((c) => c.iso !== 'GB')];
    if (!q) return ordered;
    return ordered.filter((c) => c.name.toLowerCase().includes(q) || c.dial.startsWith(q) || c.iso.toLowerCase() === q);
  }, [query]);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'fullScreen'}
      onRequestClose={onClose}
      onDismiss={() => setQuery('')}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: Colors.cardBg,
          // iOS shows this as a sheet below the notch; Android full screen.
          paddingTop: Platform.OS === 'ios' ? Spacing.lg : insets.top + Spacing.md,
        }}
      >
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: Spacing.lg,
            marginBottom: Spacing.md,
          }}
        >
          <Text style={[Typography.cardTitle, { color: Colors.textPrimary }]}>Choose your country</Text>
          <CloseButton onPress={onClose} />
        </View>

        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: Spacing.sm,
            marginHorizontal: Spacing.lg,
            marginBottom: Spacing.sm,
            backgroundColor: Colors.surfaceMuted,
            borderRadius: BorderRadius.md,
            paddingHorizontal: 12,
            height: 40,
          }}
        >
          <Search size={18} color={Colors.textTertiary} strokeWidth={1.5} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search by country or code"
            placeholderTextColor={Colors.textTertiary}
            autoCorrect={false}
            style={{ flex: 1, color: Colors.textPrimary, fontSize: 14, paddingVertical: 0 }}
          />
        </View>

        <FlatList
          data={list}
          keyExtractor={(c) => c.iso}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: insets.bottom + Spacing.lg }}
          initialNumToRender={20}
          renderItem={({ item }) => {
            const isSelected = item.iso === selected;
            return (
              <Pressable
                onPress={() => onSelect(item)}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: Spacing.md,
                  paddingHorizontal: Spacing.lg,
                  paddingVertical: 12,
                  backgroundColor: pressed ? Colors.surfaceMuted : 'transparent',
                })}
              >
                <Text style={{ fontSize: 22, lineHeight: 28 }}>{flagFor(item.iso)}</Text>
                <Text style={[Typography.body, { flex: 1, color: Colors.textPrimary }]} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={[Typography.body, { color: Colors.textSecondary }]}>{`+${item.dial}`}</Text>
                {isSelected && <Check size={18} color={Colors.primary} strokeWidth={2} />}
              </Pressable>
            );
          }}
          ListEmptyComponent={
            <Text style={[Typography.body, { color: Colors.textSecondary, textAlign: 'center', marginTop: Spacing.xl }]}>
              No country matches that
            </Text>
          }
        />
      </View>
    </Modal>
  );
}
