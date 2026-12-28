// The header at the top of every main page: logo + SEVA on the left (tap for
// About), your profile photo on the right (tap to edit your profile).
// Volunteers see their own photo; coordinators see their charity's logo.

import { useEffect, useState } from 'react';
import { TouchableOpacity, View } from 'react-native';
import { useIsFocused, useRouter } from 'expo-router';

import { AvatarDisplay } from '@/components/AvatarDisplay';
import { SevaBrand } from '@/components/SevaBrand';
import { Spacing } from '@/constants/design-tokens';
import { useAuth } from '@/context/auth-context';
import { supabase } from '@/lib/supabase';

type HeaderPhoto = { url: string | null; name: string | null };
// The last photo shown, per account, so a newly opened page starts with it
// instead of the initials (no flash when switching pages or tabs).
const lastPhoto = new Map<string, HeaderPhoto>();

export function AppHeader() {
  const router = useRouter();
  const { session, role, profileRefreshToken } = useAuth();
  const userId = session?.user.id;
  const focused = useIsFocused();
  const cacheKey = `${role}:${userId}`;
  const [photo, setPhoto] = useState<HeaderPhoto>(() => lastPhoto.get(cacheKey) ?? { url: null, name: null });

  // Reloads when you come back to the page, and when the profile changes
  // (profileRefreshToken), so a new photo or charity logo shows straight away.
  useEffect(() => {
    if (!userId || !role || !focused) return;
    let cancelled = false;
    const load =
      role === 'charity'
        ? supabase.from('charities').select('name, avatar_url').eq('owner_id', userId).maybeSingle()
        : supabase.from('profiles').select('full_name, avatar_url').eq('id', userId).maybeSingle();
    Promise.resolve(load).then(({ data }) => {
      if (cancelled || !data) return;
      const row = data as { name?: string | null; full_name?: string | null; avatar_url: string | null };
      const next = { url: row.avatar_url, name: row.name ?? row.full_name ?? null };
      lastPhoto.set(cacheKey, next);
      // Only re-render if something actually changed (e.g. a new photo).
      setPhoto((prev) => (prev.url === next.url && prev.name === next.name ? prev : next));
    });
    return () => {
      cancelled = true;
    };
  }, [userId, role, profileRefreshToken, focused, cacheKey]);

  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginTop: Spacing.md,
        marginBottom: Spacing.md,
      }}
    >
      <SevaBrand />
      <TouchableOpacity
        onPress={() => router.push(role === 'charity' ? '/edit-profile-charity' : '/edit-profile-volunteer')}
        accessibilityRole="button"
        accessibilityLabel="Your profile"
        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
      >
        <AvatarDisplay avatarUrl={photo.url} fullName={photo.name} size="sm" />
      </TouchableOpacity>
    </View>
  );
}
