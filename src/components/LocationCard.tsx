import { View, TouchableOpacity, Image } from 'react-native';
import { ThemedText } from './themed-text';
import { Card } from './ui';
import { Spacing, Colors, BorderRadius } from '@/constants/design-tokens';
import { openGoogleMaps, getStaticMapUrl } from '@/lib/maps';

interface LocationCardProps {
  location: string;
}

// "Where": tap anywhere on the card (or the map preview) to open Google Maps.
export const LocationCard = ({ location }: LocationCardProps) => {
  const mapUrl = getStaticMapUrl(location, 400, 200);

  return (
    <TouchableOpacity
      onPress={() => openGoogleMaps(location)}
      activeOpacity={0.7}
      accessibilityRole="link"
      accessibilityLabel={`${location}. Open in Google Maps`}
    >
      <Card shadow="sm" padding="lg">
        <ThemedText
          style={{
            color: Colors.textSecondary,
            fontSize: 12,
            marginBottom: Spacing.sm,
            fontWeight: '600',
          }}
        >
          WHERE
        </ThemedText>
        <ThemedText
          style={{
            color: Colors.textPrimary,
            fontSize: 16,
            fontWeight: '600',
          }}
        >
          📍 {location}
        </ThemedText>

        {/* Static map preview (only if a Maps API key is configured) */}
        {mapUrl && (
          <Image
            source={{ uri: mapUrl }}
            style={{
              width: '100%',
              height: 180,
              borderRadius: BorderRadius.md,
              marginTop: Spacing.md,
            }}
          />
        )}

        <View style={{ marginTop: Spacing.sm }}>
          <ThemedText style={{ color: Colors.primary, fontSize: 13, fontWeight: '600' }}>
            Open in Google Maps ›
          </ThemedText>
        </View>
      </Card>
    </TouchableOpacity>
  );
};
