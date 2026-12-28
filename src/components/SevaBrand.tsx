// Marigold logo + "SEVA" at the top of the home screens. Tap it for the
// About page (the landing screen's story, for signed-in users).

import { Text, TouchableOpacity } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';

import { BorderRadius, Colors, Spacing } from '@/constants/design-tokens';

export function SevaBrand() {
  const router = useRouter();
  return (
    <TouchableOpacity
      onPress={() => router.push('/about')}
      accessibilityRole="button"
      accessibilityLabel="About SEVA"
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
      activeOpacity={0.7}
      style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, alignSelf: 'flex-start' }}
    >
      <Image
        source={require('../../assets/images/logo.png')}
        style={{ width: 34, height: 34, borderRadius: BorderRadius.sm }}
        accessibilityIgnoresInvertColors
      />
      <Text style={{ fontSize: 28, fontWeight: '600', color: Colors.primary }}>SEVA</Text>
    </TouchableOpacity>
  );
}
