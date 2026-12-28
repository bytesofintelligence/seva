// Header for full-screen forms (Post, Edit opportunity, Edit series):
// the same 22px screen title as Dashboard / Browse, an optional one-line
// subtitle, and a round close button. Clears the status bar itself, since
// these screens have no navigation header.

import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CloseButton } from '@/components/ui';
import { Colors, Spacing, Typography } from '@/constants/design-tokens';

export function FormHeader({
  title,
  subtitle,
  onClose,
  disabled,
}: {
  title: string;
  subtitle?: string | null;
  onClose: () => void;
  disabled?: boolean;
}) {
  const insets = useSafeAreaInsets();

  return (
    <View
      style={{
        paddingTop: insets.top + Spacing.md,
        paddingBottom: Spacing.lg,
        paddingHorizontal: Spacing.lg,
        backgroundColor: Colors.cardBg,
        borderBottomWidth: 1,
        borderBottomColor: Colors.border,
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.md,
      }}
    >
      <View style={{ flex: 1 }}>
        <Text style={[Typography.screenTitle, { color: Colors.textPrimary }]} accessibilityRole="header">
          {title}
        </Text>
        {!!subtitle && (
          <Text
            style={[Typography.meta, { color: Colors.textSecondary, marginTop: Spacing.xs }]}
            numberOfLines={2}
          >
            {subtitle}
          </Text>
        )}
      </View>

      <CloseButton onPress={onClose} disabled={disabled} />
    </View>
  );
}
