import { Linking, Platform } from 'react-native';

// Open location in Google Maps
export const openGoogleMaps = (location: string) => {
  const encodedLocation = encodeURIComponent(location);
  const url = `https://maps.google.com/maps?q=${encodedLocation}`;
  Linking.openURL(url).catch(() => {
    console.error('Failed to open Google Maps');
  });
};

// Open location in Apple Maps (iOS) or fallback to Google Maps
export const openAppleMaps = (location: string) => {
  if (Platform.OS === 'ios') {
    const encodedLocation = encodeURIComponent(location);
    const url = `maps://maps.apple.com/?address=${encodedLocation}`;
    Linking.openURL(url).catch(() => {
      // Fallback to Google Maps if Apple Maps not available
      openGoogleMaps(location);
    });
  } else {
    // On Android, use Google Maps
    openGoogleMaps(location);
  }
};

// Generate Google Maps Static API URL (requires API key)
// You'll need to set EXPO_PUBLIC_GOOGLE_MAPS_API_KEY in your .env
export const getStaticMapUrl = (
  location: string,
  width: number = 400,
  height: number = 200,
): string => {
  const apiKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;
  if (!apiKey) {
    return ''; // Return empty if no API key configured
  }

  const encodedLocation = encodeURIComponent(location);
  return `https://maps.googleapis.com/maps/api/staticmap?center=${encodedLocation}&zoom=14&size=${width}x${height}&markers=color:red%7C${encodedLocation}&key=${apiKey}`;
};

// Google Maps search link for an address (opens the app if installed).
export const googleMapsSearchUrl = (place: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;

// Google Maps driving directions from one address to another.
export const openDirections = (from: string, to: string) => {
  const url = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(from)}&destination=${encodeURIComponent(
    to
  )}&travelmode=driving`;
  Linking.openURL(url).catch(() => {
    console.error('Failed to open Google Maps directions');
  });
};
