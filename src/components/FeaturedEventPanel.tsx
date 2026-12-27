import { View, Text, TouchableOpacity } from 'react-native';
import { Pencil } from 'lucide-react-native';
import Svg, { Circle, G } from 'react-native-svg';
import { Button, Card, Tag } from '@/components/ui';
import { Spacing, Colors, Typography, BorderRadius, Layout } from '@/constants/design-tokens';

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

const CircularProgress = ({
  current,
  target,
  isTargetReached,
}: {
  current: number;
  target: number;
  isTargetReached: boolean;
}) => {
  const size = 160;
  const strokeWidth = 11;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const progress = Math.min(current / target, 1);
  const strokeDashoffset = circumference * (1 - progress);

  return (
    <View style={{ alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'relative', width: size, height: size }}>
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          {/* Track (unfilled) */}
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={Colors.ringTrack}
            strokeWidth={strokeWidth}
            fill="none"
          />

          {/* Progress circle */}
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

        {/* Center Content */}
        <View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: size,
            height: size,
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: Spacing.lg,
          }}
        >
          {isTargetReached ? (
            <>
              <Text style={[Typography.ringNumber, { color: Colors.primary }]}>
                {current}
              </Text>
              <Text style={[Typography.ringCaption, { color: Colors.primary }]}>
                target reached · +{current - target}
              </Text>
            </>
          ) : (
            <>
              <Text style={[Typography.ringNumber, { color: Colors.textPrimary }]}>
                {current}
              </Text>
              <Text style={[Typography.ringCaption, { color: Colors.textSecondary }]}>
                of {target} target
              </Text>
            </>
          )}
        </View>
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

  return (
    <Card padding="lg" style={{ marginBottom: Spacing.xl }}>
      {/* Top row: Pinned tag + date */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: Spacing.md }}>
        <Tag label="📌 Pinned" color="coral" />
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

      {/* Event title */}
      <Text style={[Typography.heroTitle, { color: Colors.textPrimary, marginBottom: Spacing.md }]}>
        {eventName}
      </Text>

      {/* Meta row: time + location */}
      <View style={{ gap: Spacing.sm, marginBottom: Spacing.lg }}>
        <Text style={[Typography.meta, { color: Colors.textSecondary }]}>
          🕒 {time}
        </Text>
        <Text style={[Typography.meta, { color: Colors.textSecondary }]}>
          📍 {location}
        </Text>
      </View>

      {/* Divider */}
      <View
        style={{
          height: 1,
          backgroundColor: Colors.border,
          marginBottom: Spacing.lg,
        }}
      />

      {/* Progress Ring - centered */}
      <View
        style={{
          alignItems: 'center',
          marginBottom: Spacing.xl,
        }}
      >
        <CircularProgress
          current={currentVolunteers}
          target={targetVolunteers}
          isTargetReached={isTargetReached}
        />
      </View>

      {/* Stat cells row: 3 equal cells with 8px gap */}
      <View
        style={{
          flexDirection: 'row',
          gap: Spacing.sm,
          marginBottom: Spacing.lg,
        }}
      >
        {/* Volunteers cell */}
        <TouchableOpacity
          onPress={onPressSignups}
          disabled={!onPressSignups}
          activeOpacity={0.7}
          style={{
            flex: 1,
            backgroundColor: Colors.surfaceMuted,
            borderRadius: BorderRadius.sm, // 10px
            padding: 10,
            alignItems: 'center',
          }}
        >
          <Text style={[Typography.statNumber, { color: Colors.textPrimary, marginBottom: Spacing.xs }]}>
            {currentVolunteers}
          </Text>
          <Text style={[Typography.statLabel, { color: Colors.textSecondary }]}>
            Volunteers{onPressSignups ? ' ›' : ''}
          </Text>
        </TouchableOpacity>

        {/* Sign-ups cell */}
        <TouchableOpacity
          onPress={onPressSignups}
          disabled={!onPressSignups}
          activeOpacity={0.7}
          style={{
            flex: 1,
            backgroundColor: Colors.surfaceMuted,
            borderRadius: BorderRadius.sm,
            padding: 10,
            alignItems: 'center',
          }}
        >
          <Text style={[Typography.statNumber, { color: Colors.textPrimary, marginBottom: Spacing.xs }]}>
            {signupCount}
          </Text>
          <Text style={[Typography.statLabel, { color: Colors.textSecondary }]}>
            Sign-ups{onPressSignups ? ' ›' : ''}
          </Text>
        </TouchableOpacity>

        {/* To Target cell */}
        <View
          style={{
            flex: 1,
            backgroundColor: Colors.surfaceMuted,
            borderRadius: BorderRadius.sm,
            padding: 10,
            alignItems: 'center',
          }}
        >
          <Text style={[Typography.statNumber, { color: Colors.primary, marginBottom: Spacing.xs }]}>
            {moreNeeded}
          </Text>
          <Text style={[Typography.statLabel, { color: Colors.textSecondary }]}>
            To target
          </Text>
        </View>
      </View>

      {/* Muted caption line */}
      <Text style={[Typography.meta, { color: Colors.textTertiary, textAlign: 'center' }]}>
        Sign-ups stay open past {targetVolunteers} to cover no-shows
      </Text>

      {(onPressSignups || onPressView || onPressEdit) && (
        <View style={{ flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.lg }}>
          {onPressSignups && (
            <View style={{ flex: 1 }}>
              <Button label="See sign-ups" onPress={onPressSignups} variant="primary" />
            </View>
          )}
          {onPressView && (
            <View style={{ flex: 1 }}>
              <Button label="View" onPress={onPressView} variant="ghost" />
            </View>
          )}
          {onPressEdit && (
            <View style={{ flex: 1 }}>
              <Button label="Edit" onPress={onPressEdit} variant="ghost" />
            </View>
          )}
        </View>
      )}
    </Card>
  );
}
