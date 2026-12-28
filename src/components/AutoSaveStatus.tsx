// One quiet line for auto-saving forms: "Changes save automatically",
// "Saving…", "✓ All changes saved", "Not saved yet: …" or "Couldn't save: …".

import { Text } from 'react-native';

import { Colors, Typography } from '@/constants/design-tokens';
import type { AutoSave } from '@/hooks/use-auto-save';

export function AutoSaveStatus({
  auto,
  align = 'left',
  hideIdle = false,
}: {
  auto: AutoSave<any>;
  align?: 'left' | 'center';
  /** Say nothing until there's something to report (for a section's own line). */
  hideIdle?: boolean;
}) {
  if (!auto.message || (hideIdle && auto.status === 'idle')) return null;
  const color =
    auto.status === 'error'
      ? Colors.category.coral.text
      : auto.status === 'invalid'
        ? Colors.category.amber.text
        : auto.status === 'saved'
          ? Colors.primary
          : Colors.textSecondary;
  return (
    <Text
      style={[Typography.meta, { color, textAlign: align }]}
      accessibilityLiveRegion="polite"
      accessibilityRole="text"
    >
      {auto.message}
    </Text>
  );
}
