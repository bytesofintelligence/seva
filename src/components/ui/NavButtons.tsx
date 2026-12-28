// Back and Close as real buttons: a teal-tinted "‹ Back" pill and a round
// ✕, both at least 40pt tall with extra touch area, so they're easy to hit.

import { Text, TouchableOpacity, ViewStyle } from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronLeft, X } from 'lucide-react-native';

import { BorderRadius, Colors } from '@/constants/design-tokens';

const HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 };

export function BackButton({
  onPress,
  label = 'Back',
  iconOnly = false,
  disabled,
  style,
}: {
  /** Defaults to going back. */
  onPress?: () => void;
  label?: string;
  /** Just the arrow in a circle, for headers with a title beside it. */
  iconOnly?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
}) {
  const router = useRouter();
  return (
    <TouchableOpacity
      onPress={onPress ?? (() => router.back())}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={iconOnly ? 'Back' : label}
      hitSlop={HIT_SLOP}
      activeOpacity={0.7}
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          alignSelf: 'flex-start',
          height: 40,
          borderRadius: BorderRadius.pill,
          backgroundColor: Colors.primaryTintBg,
          opacity: disabled ? 0.5 : 1,
        },
        iconOnly ? { width: 40 } : { paddingLeft: 8, paddingRight: 14, gap: 2 },
        style,
      ]}
    >
      <ChevronLeft size={20} color={Colors.primary} strokeWidth={2.25} />
      {!iconOnly && <Text style={{ color: Colors.primary, fontSize: 15, fontWeight: '600' }}>{label}</Text>}
    </TouchableOpacity>
  );
}

export function CloseButton({
  onPress,
  disabled,
  style,
}: {
  onPress: () => void;
  disabled?: boolean;
  style?: ViewStyle;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel="Close"
      hitSlop={HIT_SLOP}
      activeOpacity={0.7}
      style={[
        {
          width: 40,
          height: 40,
          borderRadius: 20,
          backgroundColor: Colors.surfaceMuted,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: disabled ? 0.5 : 1,
        },
        style,
      ]}
    >
      <X size={20} color={Colors.textPrimary} strokeWidth={2.25} />
    </TouchableOpacity>
  );
}
