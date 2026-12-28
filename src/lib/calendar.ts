// "Add to calendar" for a session a volunteer is confirmed for.
//
// Opens the phone's own "new event" screen (expo-calendar's system dialog),
// pre-filled with the title, time, place and details; the volunteer checks
// it and taps Save. That dialog needs no calendar permission on Android (it's
// a system intent, and app.json blocks READ/WRITE_CALENDAR) nor on iOS 17+
// (the plugin is set to write-only for older iOS).
//
// expo-calendar isn't in Expo Go, so it's loaded lazily; when it's missing
// (only in Expo Go) we fall back to a pre-filled Google Calendar link so the
// button can still be tried there.

import { Alert, Linking, Platform } from 'react-native';

import { supabase } from '@/lib/supabase';
import { getRequirement } from '@/constants/requirements';

const DEFAULT_MINUTES = 120;
const TIME_ZONE = 'Europe/London';

export interface CalendarEventDetails {
  title: string;
  startDate: Date;
  endDate: Date;
  location: string;
  notes: string;
}

/** Build the event from the opportunity (one fetch; null if it has no date). */
export async function loadCalendarEvent(
  opportunityId: string,
  partySize?: number
): Promise<CalendarEventDetails | null> {
  const { data: opp, error } = await supabase
    .from('opportunities')
    .select(
      'title, description, starts_at, location, type, delivery_mode, pickup_location, dropoff_location, duration_minutes, requirements, custom_tags, series_id, charities(name)'
    )
    .eq('id', opportunityId)
    .single();
  if (error || !opp?.starts_at) return null;

  // How long: delivery duration, else the weekly series' length, else 2 hours.
  let minutes: number | null = opp.duration_minutes ?? null;
  if (!minutes && opp.series_id) {
    const { data: series } = await supabase
      .from('opportunity_series')
      .select('template_duration_minutes')
      .eq('id', opp.series_id)
      .maybeSingle();
    minutes = series?.template_duration_minutes ?? null;
  }
  const lengthKnown = !!minutes;
  minutes = minutes || DEFAULT_MINUTES;

  const startDate = new Date(opp.starts_at);
  const endDate = new Date(startDate.getTime() + minutes * 60_000);

  // The to-one join comes back as an object at runtime.
  const charityName = (opp.charities as unknown as { name?: string } | null)?.name;
  const isRoute = opp.delivery_mode === 'route' && (opp.pickup_location || opp.dropoff_location);

  const lines: string[] = [];
  if (charityName) lines.push(`Volunteering with ${charityName}.`);
  if (partySize && partySize > 1) lines.push(`Your group: ${partySize} people (you + ${partySize - 1}).`);
  if (isRoute) {
    if (opp.pickup_location) lines.push(`Pick up from: ${opp.pickup_location}`);
    if (opp.dropoff_location) lines.push(`Deliver to: ${opp.dropoff_location}`);
  }
  const toKnow = [
    ...((opp.requirements as string[] | null) ?? []).map((k) => getRequirement(k)?.sentence).filter(Boolean),
    ...((opp.custom_tags as string[] | null) ?? []),
  ];
  if (toKnow.length) lines.push('', 'What to know:', ...toKnow.map((t) => `• ${t}`));
  if (!lengthKnown) lines.push('', 'The finish time is a guess: check the SEVA app for details.');
  lines.push('', 'Open the SEVA app for full details or to change your sign-up.');

  return {
    title: opp.title,
    startDate,
    endDate,
    // For a pick-up round, the calendar's map pin goes to the pick-up point.
    location: (isRoute && opp.pickup_location) || opp.location || '',
    notes: lines.join('\n'),
  };
}

// 20260103T183000Z
const googleDate = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

function googleCalendarUrl(e: CalendarEventDetails): string {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: e.title,
    dates: `${googleDate(e.startDate)}/${googleDate(e.endDate)}`,
    details: e.notes,
    location: e.location,
    ctz: TIME_ZONE,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

type NativeCalendar = typeof import('expo-calendar/legacy');

function loadNativeCalendar(): NativeCalendar | null {
  try {
    // Throws in Expo Go, where the native module isn't included.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-calendar/legacy') as NativeCalendar;
  } catch {
    return null;
  }
}

/**
 * Open the calendar's "new event" screen for this session.
 * Shows an alert itself if something goes wrong.
 */
export async function addOpportunityToCalendar(opportunityId: string, partySize?: number): Promise<void> {
  try {
    const event = await loadCalendarEvent(opportunityId, partySize);
    if (!event) {
      Alert.alert('No date yet', "This session doesn't have a date yet, so it can't be added to your calendar.");
      return;
    }

    const Calendar = loadNativeCalendar();
    if (!Calendar) {
      await Linking.openURL(googleCalendarUrl(event));
      return;
    }

    // iOS before 17 has no write-only access, so the dialog needs permission first.
    if (Platform.OS === 'ios' && parseInt(String(Platform.Version), 10) < 17) {
      const { granted } = await Calendar.requestCalendarPermissionsAsync();
      if (!granted) {
        Alert.alert('Calendar access needed', 'Allow SEVA to use your calendar in Settings to add this session.');
        return;
      }
    }

    await Calendar.createEventInCalendarAsync({
      title: event.title,
      startDate: event.startDate,
      endDate: event.endDate,
      location: event.location,
      notes: event.notes,
      timeZone: TIME_ZONE,
    });
  } catch (err: any) {
    console.error('Error adding to calendar:', err);
    Alert.alert("Couldn't open your calendar", err?.message || 'Please try again.');
  }
}
