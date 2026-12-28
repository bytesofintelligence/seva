import { Alert, Linking, TouchableOpacity } from 'react-native';
import { Flag } from 'lucide-react-native';

import { ThemedText } from '@/components/themed-text';
import { Colors, Spacing } from '@/constants/design-tokens';
import { SUPPORT_EMAIL } from '@/constants/support';
import { useAuth } from '@/context/auth-context';

type Props = {
  /** What is being reported, e.g. "opportunity" or "charity". */
  kind: 'opportunity' | 'charity' | 'volunteer';
  id: string;
  name: string;
};

/**
 * Small "Report" link for user-generated content (Google Play UGC policy).
 * Opens a pre-filled email to support: no backend needed, and every report
 * carries the item's ID so it can be found and removed in Supabase.
 */
export function ReportLink({ kind, id, name }: Props) {
  const { session } = useAuth();

  const handlePress = () => {
    Alert.alert(
      `Report this ${kind}?`,
      `If something here is inappropriate, misleading or unsafe, let us know. We'll open an email to ${SUPPORT_EMAIL} - just add what's wrong and send it.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Report',
          style: 'destructive',
          onPress: async () => {
            const subject = encodeURIComponent(`Report: ${kind} "${name}"`);
            const body = encodeURIComponent(
              `What's wrong:\n\n\n` +
                `---\nPlease keep the details below so we can find it.\n` +
                `Type: ${kind}\nName: ${name}\nID: ${id}\n` +
                `Reported by: ${session?.user.email ?? ''}\n`
            );
            try {
              await Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`);
            } catch {
              Alert.alert(
                'No email app found',
                `Please email ${SUPPORT_EMAIL} with the ${kind} name ("${name}") and what's wrong.`
              );
            }
          },
        },
      ]
    );
  };

  return (
    <TouchableOpacity
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={`Report this ${kind}`}
      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: Spacing.md }}
    >
      <Flag size={14} color={Colors.textTertiary} strokeWidth={1.5} />
      <ThemedText style={{ color: Colors.textTertiary, fontSize: 13 }}>Report this {kind}</ThemedText>
    </TouchableOpacity>
  );
}
