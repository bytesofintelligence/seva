import { View, Text, TouchableOpacity } from 'react-native';
import { Pencil } from 'lucide-react-native';
import Svg, { Circle, G } from 'react-native-svg';
import { Button, Card, Tag } from '@/components/ui';
import { Spacing, Colors, Typography } from '@/constants/design-tokens';

interface FeaturedEventPanelProps {
  eventName: string;
  date: string;
  /** ISO start time; drives the "Tomorrow" / "This Saturday" label. */
  startsAt?: string | null;
  time: string;
  location: string;
  currentVolunteers: number;
  targetVolunteers: number;
  signupCount: number;
  /** Opens the sign-up list (Volunteers and Sign-ups cells, "See sign-ups"). */
  onPressSignups?: () => void;
  /** Opens the opportunity as volunteers see it. */
  onPressView?: () => void;
  /** Opens the edit form. */
  onPressEdit?: () => void;
}

const RING_SIZE = 76;

// Compact progress ring: volunteers so far against the target.
const CircularProgress = ({ current, target }: { current: number; target: number }) => {
  const size = RING_SIZE;
  const strokeWidth = 7;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = target > 0 ? Math.min(current / target, 1) : 0;
  const strokeDashoffset = circumference * (1 - progress);

  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Circle cx={size / 2} cy={size / 2} r={radius} stroke={Colors.ringTrack} strokeWidth={strokeWidth} fill="none" />
        <G origin={`${size / 2},${size / 2}`} rotation={-90}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={Colors.primary}
            strokeWidth={strokeWidth}
            fill="none"
            strokeDasharray={`${circumference}`}
            strokeDashoffset={`${strokeDashoffset}`}
            strokeLinecap="round"
          />
        </G>
      </Svg>
      <View
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: size,
          height: size,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ fontSize: 20, fontWeight: '600', color: Colors.textPrimary }}>{current}</Text>
        <Text style={{ fontSize: 11, color: Colors.textSecondary }}>of {target}</Text>
      </View>
    </View>
  );
};

// Relative label for the top-right of the card, from the event's start time.
export function relativeEventLabel(startsAt: string | null | undefined, fallback: string): string {
  if (!startsAt) return fallback;
  const start = new Date(startsAt);
  if (isNaN(start.getTime())) return fallback;
  const today = new Date();
  const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((dayStart(start) - dayStart(today)) / 86_400_000);
  const weekday = start.toLocaleDateString('en-GB', { weekday: 'long' });
  if (days < 0) return 'Past event';
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days < 7) return `This ${weekday}`;
  if (days < 14) return `Next ${weekday}`;
  return `In ${Math.floor(days / 7)} weeks`;
}

export function FeaturedEventPanel({
  eventName,
  date,
  startsAt,
  time,
  location,
  currentVolunteers,
  targetVolunteers,
  signupCount,
  onPressSignups,
  onPressView,
  onPressEdit,
}: FeaturedEventPanelProps) {
  const isTargetReached = currentVolunteers >= targetVolunteers;
  const moreNeeded = Math.max(0, targetVolunteers - currentVolunteers);
  const meta = [time && `🕒 ${time}`, location && `📍 ${location}`].filter(Boolean).join('   ');

  return (
    <Card padding="md" style={{ marginBottom: Spacing.lg }}>
      {/* Top row: Pinned tag + when + edit pencil */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.sm }}>
        <Tag label="📌 Pinned" color="marigold" />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md }}>
          <Text style={[Typography.meta, { color: Colors.textSecondary }]}>
            {relativeEventLabel(startsAt, date)}
          </Text>
          {onPressEdit && (
            <TouchableOpacity
              onPress={onPressEdit}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel="Edit this opportunity"
            >
              <Pencil size={18} color={Colors.primary} strokeWidth={1.75} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Title + when/where */}
      <Text style={[Typography.cardTitle, { color: Colors.textPrimary, marginBottom: Spacing.xs }]}>
        {eventName}
      </Text>
      {!!meta && (
        <Text style={[Typography.meta, { color: Colors.textSecondary, marginBottom: Spacing.md }]} numberOfLines={1}>
          {meta}
        </Text>
      )}

      {/* Ring + numbers (tap to see who signed up) */}
      <TouchableOpacity
        onPress={onPressSignups}
        disabled={!onPressSignups}
        activeOpacity={0.7}
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.lg }}
      >
        <CircularProgress current={currentVolunteers} target={targetVolunteers} />
        <View style={{ gap: 2, flexShrink: 1 }}>
          <Text style={[Typography.body, { color: Colors.textPrimary, fontWeight: '600' }]}>
            {currentVolunteers} {currentVolunteers === 1 ? 'volunteer' : 'volunteers'}
          </Text>
          <Text style={[Typography.meta, { color: Colors.textSecondary }]}>
            from {signupCount} {signupCount === 1 ? 'sign-up' : 'sign-ups'}
          </Text>
          <Text style={[Typography.meta, { color: Colors.primary, fontWeight: '500' }]}>
            {isTargetReached
              ? `Target reached${currentVolunteers > targetVolunteers ? ` · +${currentVolunteers - targetVolunteers}` : ''}`
              : `${moreNeeded} more needed`}
          </Text>
        </View>
      </TouchableOpacity>

      {(onPressSignups || onPressView) && (
        <View style={{ flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.md }}>
          {onPressSignups && (
            <View style={{ flex: 1 }}>
              <Button label="Sign-ups" onPress={onPressSignups} variant="primary" size="sm" />
            </View>
          )}
          {onPressView && (
            <View style={{ flex: 1 }}>
              <Button label="View" onPress={onPressView} variant="ghost" size="sm" />
            </View>
          )}
        </View>
      )}
    </Card>
  );
}
