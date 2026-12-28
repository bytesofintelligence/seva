import { Alert, Linking, Text, TouchableOpacity, View } from 'react-native';
import { ArrowRight, Clock, Map as MapIcon, MapPin, Navigation, Package } from 'lucide-react-native';

import { Card, Input } from '@/components/ui';
import { BorderRadius, Colors, Spacing, Typography } from '@/constants/design-tokens';
import { googleMapsSearchUrl, openDirections } from '@/lib/maps';

/**
 * Delivery opportunities either run a route (pick up from A, deliver to B) or
 * cover an area for a while ("Harrow, about 2 hours"). Both are optional for
 * the coordinator, but the forms nudge them to fill them in.
 *
 * Stored on opportunities (and series templates) as delivery_mode,
 * pickup_location, dropoff_location and duration_minutes (migration 035).
 */
export type DeliveryMode = 'route' | 'area';

export interface DeliveryInfo {
  delivery_mode?: DeliveryMode | null;
  pickup_location?: string | null;
  dropoff_location?: string | null;
  duration_minutes?: number | null;
}

export const isDeliveryType = (type: string | null | undefined) => type?.toLowerCase() === 'delivery';

/** "Community Hall, 12 High St, HA1" -> "Community Hall" (for one-line card text). */
const shortPlace = (place: string) => place.split(',')[0].trim();

/** 90 -> "1.5 hours", 120 -> "2 hours", 45 -> "45 mins" */
export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} mins`;
  const hours = Math.round((minutes / 60) * 10) / 10;
  return `${hours} hour${hours === 1 ? '' : 's'}`;
}

/** Hours typed in the form ("2", "1.5") -> minutes, or null if blank/invalid. */
export function hoursToMinutes(text: string): number | null {
  const n = parseFloat(text.replace(',', '.'));
  if (!text.trim() || isNaN(n) || n <= 0) return null;
  return Math.min(1440, Math.round(n * 60));
}

export const minutesToHoursText = (minutes: number | null | undefined) =>
  minutes ? String(Math.round((minutes / 60) * 100) / 100) : '';

/** Fields to save for the current form state (cleared when not a delivery). */
export function deliveryFields(
  isDelivery: boolean,
  mode: DeliveryMode | null,
  pickup: string,
  dropoff: string,
  hours: string
): Required<DeliveryInfo> {
  if (!isDelivery || !mode) {
    return { delivery_mode: null, pickup_location: null, dropoff_location: null, duration_minutes: null };
  }
  return {
    delivery_mode: mode,
    pickup_location: mode === 'route' ? pickup.trim() || null : null,
    dropoff_location: mode === 'route' ? dropoff.trim() || null : null,
    duration_minutes: mode === 'area' ? hoursToMinutes(hours) : null,
  };
}

/**
 * Gentle nudge before saving a delivery without its details. Resolves true to
 * carry on saving, false to go back and fill them in.
 */
export function confirmDeliveryDetails(isDelivery: boolean, info: DeliveryInfo): Promise<boolean> {
  if (!isDelivery) return Promise.resolve(true);
  const missing =
    !info.delivery_mode ||
    (info.delivery_mode === 'route' && !info.pickup_location && !info.dropoff_location) ||
    (info.delivery_mode === 'area' && !info.duration_minutes);
  if (!missing) return Promise.resolve(true);

  return new Promise((resolve) => {
    Alert.alert(
      'Add the delivery details?',
      'Volunteers are much more likely to sign up when they can see where they’re picking up and delivering to, or which area they’ll cover.',
      [
        { text: 'Add details', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Save anyway', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) }
    );
  });
}

// ---------------------------------------------------------------------------
// Coordinator form
// ---------------------------------------------------------------------------

export function DeliveryDetailsFields({
  mode,
  onChangeMode,
  pickup,
  onChangePickup,
  dropoff,
  onChangeDropoff,
  hours,
  onChangeHours,
  disabled,
}: {
  mode: DeliveryMode | null;
  onChangeMode: (m: DeliveryMode) => void;
  pickup: string;
  onChangePickup: (t: string) => void;
  dropoff: string;
  onChangeDropoff: (t: string) => void;
  hours: string;
  onChangeHours: (t: string) => void;
  disabled?: boolean;
}) {
  const option = (value: DeliveryMode, label: string, Icon: typeof Package) => {
    const on = mode === value;
    return (
      <TouchableOpacity
        onPress={() => onChangeMode(value)}
        disabled={disabled}
        accessibilityRole="radio"
        accessibilityState={{ selected: on }}
        style={{
          flex: 1,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          paddingVertical: Spacing.md,
          borderRadius: BorderRadius.md,
          borderWidth: 1,
          borderColor: on ? Colors.primary : Colors.border,
          backgroundColor: on ? Colors.category.teal.bg : Colors.cardBg,
        }}
      >
        <Icon size={16} color={on ? Colors.primary : Colors.textSecondary} strokeWidth={1.75} />
        <Text style={{ fontSize: 13, fontWeight: '600', color: on ? Colors.primary : Colors.textPrimary }}>{label}</Text>
      </TouchableOpacity>
    );
  };

  return (
    <View
      style={{
        backgroundColor: Colors.surfaceMuted,
        borderRadius: BorderRadius.md,
        padding: Spacing.md,
        gap: Spacing.md,
      }}
    >
      <View>
        <Text style={{ color: Colors.textPrimary, fontSize: 14, fontWeight: '600' }}>How does this delivery work?</Text>
        <Text style={{ color: Colors.textSecondary, fontSize: 13, marginTop: 2 }}>
          Optional, but volunteers are much more likely to sign up when they know where they’re going.
        </Text>
      </View>

      <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
        {option('route', 'Pick up & drop off', Package)}
        {option('area', 'Cover an area', MapIcon)}
      </View>

      {mode === 'route' && (
        <View>
          <Input
            label="Pick up from"
            placeholder="e.g. Community Hall, 12 High St, HA1 2AB"
            value={pickup}
            onChangeText={onChangePickup}
            editable={!disabled}
            maxLength={200}
          />
          <Input
            label="Deliver to"
            placeholder="e.g. St Mary's Care Home, HA3 5JR"
            value={dropoff}
            onChangeText={onChangeDropoff}
            editable={!disabled}
            maxLength={200}
          />
          <Text style={{ color: Colors.textTertiary, fontSize: 12, marginTop: -Spacing.sm }}>
            Full addresses or postcodes work best: volunteers get a Google Maps link for each.
          </Text>
        </View>
      )}

      {mode === 'area' && (
        <View>
          <Input
            label="Roughly how long? (hours)"
            placeholder="e.g. 2"
            value={hours}
            onChangeText={onChangeHours}
            keyboardType="decimal-pad"
            editable={!disabled}
          />
          <Text style={{ color: Colors.textTertiary, fontSize: 12, marginTop: -Spacing.sm }}>
            The area is the Area field above, e.g. “Harrow”. Volunteers see “Around Harrow · about 2 hours”.
          </Text>
        </View>
      )}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Volunteer-facing display
// ---------------------------------------------------------------------------

/** One line for cards. Returns null when there's nothing to say. */
export function DeliverySummary({ info, area }: { info: DeliveryInfo; area: string | null | undefined }) {
  let text: string | null = null;
  let Icon = Package;

  if (info.delivery_mode === 'route') {
    const from = info.pickup_location ? shortPlace(info.pickup_location) : null;
    const to = info.dropoff_location ? shortPlace(info.dropoff_location) : null;
    if (from && to) text = `${from} → ${to}`;
    else if (from) text = `Pick up from ${from}`;
    else if (to) text = `Deliver to ${to}`;
  } else if (info.delivery_mode === 'area') {
    Icon = MapIcon;
    const where = area ? `Around ${shortPlace(area)}` : 'Covering an area';
    text = info.duration_minutes ? `${where} · about ${formatDuration(info.duration_minutes)}` : where;
  }
  if (!text) return null;

  return (
    <View style={{ flexDirection: 'row', gap: Spacing.sm, alignItems: 'center' }}>
      <Icon size={14} color={Colors.textTertiary} strokeWidth={1.5} />
      <Text style={[Typography.meta, { color: Colors.textSecondary, flex: 1 }]} numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
}

function PlaceRow({ label, place }: { label: string; place: string }) {
  return (
    <TouchableOpacity
      onPress={() => Linking.openURL(googleMapsSearchUrl(place)).catch(() => {})}
      accessibilityRole="link"
      accessibilityLabel={`${label}: ${place}. Open in Google Maps`}
      style={{ flexDirection: 'row', gap: Spacing.md, alignItems: 'flex-start' }}
    >
      <View style={{ width: 24, alignItems: 'center', paddingTop: 2 }}>
        <MapPin size={18} color={Colors.category.teal.text} strokeWidth={1.75} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: Colors.textSecondary, fontSize: 11, fontWeight: '600' }}>{label}</Text>
        <Text style={[Typography.body, { color: Colors.textPrimary }]}>{place}</Text>
        <Text style={{ color: Colors.primary, fontSize: 12, fontWeight: '600', marginTop: 2 }}>Open in Google Maps ›</Text>
      </View>
    </TouchableOpacity>
  );
}

/** Opportunity page: the full delivery details with map links. */
export function DeliveryDetailsCard({ info, area }: { info: DeliveryInfo; area: string | null | undefined }) {
  const { delivery_mode: mode, pickup_location: pickup, dropoff_location: dropoff, duration_minutes: minutes } = info;
  if (mode === 'route' && !pickup && !dropoff) return null;
  if (!mode) return null;

  return (
    <Card shadow="sm" padding="lg">
      <Text style={{ color: Colors.textSecondary, fontSize: 12, fontWeight: '600', marginBottom: Spacing.md }}>
        {mode === 'route' ? 'PICK UP & DROP OFF' : 'AREA TO COVER'}
      </Text>

      {mode === 'route' ? (
        <View style={{ gap: Spacing.md }}>
          {!!pickup && <PlaceRow label="PICK UP FROM" place={pickup} />}
          {!!pickup && !!dropoff && (
            <View style={{ width: 24, alignItems: 'center' }}>
              <ArrowRight size={14} color={Colors.textTertiary} style={{ transform: [{ rotate: '90deg' }] }} />
            </View>
          )}
          {!!dropoff && <PlaceRow label="DELIVER TO" place={dropoff} />}
          {!!pickup && !!dropoff && (
            <TouchableOpacity
              onPress={() => openDirections(pickup, dropoff)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: Spacing.sm,
                marginTop: Spacing.xs,
                paddingVertical: Spacing.md,
                borderRadius: BorderRadius.md,
                borderWidth: 1,
                borderColor: Colors.primary,
              }}
            >
              <Navigation size={16} color={Colors.primary} strokeWidth={2} />
              <Text style={{ color: Colors.primary, fontWeight: '600' }}>Get directions</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : (
        <View style={{ gap: Spacing.md }}>
          {!!area && <PlaceRow label="AREA" place={area} />}
          {!!minutes && (
            <View style={{ flexDirection: 'row', gap: Spacing.md, alignItems: 'center' }}>
              <View style={{ width: 24, alignItems: 'center' }}>
                <Clock size={18} color={Colors.category.teal.text} strokeWidth={1.75} />
              </View>
              <Text style={[Typography.body, { color: Colors.textPrimary }]}>About {formatDuration(minutes)}</Text>
            </View>
          )}
        </View>
      )}
    </Card>
  );
}
