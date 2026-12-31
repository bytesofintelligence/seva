import { View, Text } from 'react-native';
import { Colors, Spacing, BorderRadius, Typography } from '@/constants/design-tokens';

// Small "✓ Verified" pill shown next to a charity's name once an admin has
// set charities.verified = true.
export function VerifiedBadge({ centered = false }: { centered?: boolean }) {
  return (
    <View
      style={{
        alignSelf: centered ? 'center' : 'flex-start',
        backgroundColor: Colors.category.teal.bg,
        paddingHorizontal: Spacing.sm,
        paddingVertical: 2,
        borderRadius: BorderRadius.sm,
      }}
      accessibilityLabel="Verified charity"
    >
      <Text style={[Typography.badge, { color: Colors.primary }]}>✓ Verified</Text>
    </View>
  );
}
