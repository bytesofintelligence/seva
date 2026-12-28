// "Hide this charity" (volunteers) and "Block this volunteer" (coordinators),
// each with its undo. See lib/blocking.ts and migration 043.

import { useEffect, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { useRouter } from 'expo-router';

import { Button } from '@/components/ui';
import { BorderRadius, Colors, Spacing, Typography } from '@/constants/design-tokens';
import { useAuth } from '@/context/auth-context';
import {
  BlockedVolunteer,
  HiddenCharity,
  blockVolunteer,
  hideCharity,
  listBlockedVolunteers,
  listHiddenCharities,
  isCharityHidden,
  isVolunteerBlocked,
  unblockVolunteer,
  unhideCharity,
} from '@/lib/blocking';
import { haptics } from '@/lib/haptics';
import { supabase } from '@/lib/supabase';

const Notice = ({ children }: { children: string }) => (
  <View style={{ backgroundColor: Colors.surfaceMuted, borderRadius: BorderRadius.md, padding: Spacing.md, marginBottom: Spacing.sm }}>
    <Text style={[Typography.body, { color: Colors.textSecondary, lineHeight: 20 }]}>{children}</Text>
  </View>
);

/** Volunteers: hide a charity's opportunities and items, or show them again. */
export function HideCharityControl({ charityId, charityName }: { charityId: string; charityName: string }) {
  const router = useRouter();
  const { session } = useAuth();
  const userId = session?.user.id;
  const [hidden, setHidden] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    isCharityHidden(userId, charityId).then((h) => alive && setHidden(h));
    return () => {
      alive = false;
    };
  }, [userId, charityId]);

  if (!userId || hidden === null) return null;

  const hide = () =>
    Alert.alert(
      `Hide ${charityName}?`,
      "You won't see their opportunities or sponsorship items any more. Your existing sign-ups stay as they are. You can show them again from your profile.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Hide',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            try {
              await hideCharity(userId, charityId);
              await haptics.success();
              setHidden(true);
              router.back();
            } catch (err: any) {
              Alert.alert("Couldn't hide this charity", err?.message || 'Please try again.');
            } finally {
              setBusy(false);
            }
          },
        },
      ]
    );

  const unhide = async () => {
    setBusy(true);
    try {
      await unhideCharity(userId, charityId);
      await haptics.success();
      setHidden(false);
    } catch (err: any) {
      Alert.alert("Couldn't show this charity", err?.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return hidden ? (
    <View>
      <Notice>{`You've hidden ${charityName}, so their opportunities and items don't show for you.`}</Notice>
      <Button label={busy ? 'Showing…' : 'Show this charity again'} onPress={unhide} disabled={busy} variant="ghost" size="sm" />
    </View>
  ) : (
    <Button label={busy ? 'Hiding…' : 'Hide this charity'} onPress={hide} disabled={busy} variant="ghost" size="sm" />
  );
}

/** Coordinators: block a volunteer from their charity, or unblock them. */
export function BlockVolunteerControl({ volunteerId, volunteerName }: { volunteerId: string; volunteerName: string }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [charityId, setCharityId] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    supabase
      .from('charities')
      .select('id')
      .eq('owner_id', userId)
      .maybeSingle()
      .then(async ({ data }) => {
        if (!alive || !data?.id) return;
        setCharityId(data.id);
        const b = await isVolunteerBlocked(data.id, volunteerId);
        if (alive) setBlocked(b);
      });
    return () => {
      alive = false;
    };
  }, [userId, volunteerId]);

  if (!charityId || blocked === null) return null;

  const block = () =>
    Alert.alert(
      `Block ${volunteerName}?`,
      `They won't be able to sign up for your sessions or pledge to your items, and your charity won't show for them. Their sign-ups to your upcoming sessions will be cancelled. You can unblock them at any time.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Block',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            try {
              const cancelled = await blockVolunteer(charityId, volunteerId);
              await haptics.success();
              setBlocked(true);
              Alert.alert(
                'Volunteer blocked',
                cancelled > 0
                  ? `${cancelled} upcoming sign-up${cancelled === 1 ? ' was' : 's were'} cancelled.`
                  : 'They had no upcoming sign-ups with you.'
              );
            } catch (err: any) {
              Alert.alert("Couldn't block this volunteer", err?.message || 'Please try again.');
            } finally {
              setBusy(false);
            }
          },
        },
      ]
    );

  const unblock = async () => {
    setBusy(true);
    try {
      await unblockVolunteer(charityId, volunteerId);
      await haptics.success();
      setBlocked(false);
    } catch (err: any) {
      Alert.alert("Couldn't unblock this volunteer", err?.message || 'Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return blocked ? (
    <View>
      <Notice>{`You've blocked ${volunteerName}. They can't sign up for your sessions or pledge to your items.`}</Notice>
      <Button label={busy ? 'Unblocking…' : 'Unblock'} onPress={unblock} disabled={busy} variant="ghost" size="sm" />
    </View>
  ) : (
    <Button label={busy ? 'Blocking…' : 'Block this volunteer'} onPress={block} disabled={busy} variant="danger" size="sm" />
  );
}

const ListRow = ({ name, action, onPress, busy }: { name: string; action: string; onPress: () => void; busy: boolean }) => (
  <View
    style={{
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: Spacing.sm,
      borderTopWidth: 1,
      borderTopColor: Colors.border,
      gap: Spacing.md,
    }}
  >
    <Text style={[Typography.body, { color: Colors.textPrimary, flex: 1 }]} numberOfLines={1}>
      {name}
    </Text>
    <Button label={busy ? '…' : action} onPress={onPress} disabled={busy} variant="ghost" size="sm" />
  </View>
);

/** Volunteer profile: charities they've hidden, each with "Show again". Nothing if none. */
export function HiddenCharitiesList() {
  const { session } = useAuth();
  const userId = session?.user.id;
  const [items, setItems] = useState<HiddenCharity[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    listHiddenCharities(userId)
      .then((list) => alive && setItems(list))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [userId]);

  if (!userId || items.length === 0) return null;

  const show = async (charityId: string) => {
    setBusyId(charityId);
    try {
      await unhideCharity(userId, charityId);
      setItems((list) => list.filter((c) => c.charity_id !== charityId));
    } catch (err: any) {
      Alert.alert("Couldn't show this charity", err?.message || 'Please try again.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <View>
      <Text style={{ color: Colors.textSecondary, fontSize: 12, fontWeight: '600', marginBottom: Spacing.sm }}>
        HIDDEN CHARITIES
      </Text>
      {items.map((c) => (
        <ListRow key={c.charity_id} name={c.name} action="Show again" onPress={() => show(c.charity_id)} busy={busyId === c.charity_id} />
      ))}
    </View>
  );
}

/** Charity profile: volunteers they've blocked, each with "Unblock". Nothing if none. */
export function BlockedVolunteersList({ charityId }: { charityId: string | null | undefined }) {
  const [items, setItems] = useState<BlockedVolunteer[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!charityId) return;
    let alive = true;
    listBlockedVolunteers(charityId)
      .then((list) => alive && setItems(list))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [charityId]);

  if (!charityId || items.length === 0) return null;

  const unblock = async (volunteerId: string) => {
    setBusyId(volunteerId);
    try {
      await unblockVolunteer(charityId, volunteerId);
      setItems((list) => list.filter((v) => v.volunteer_id !== volunteerId));
    } catch (err: any) {
      Alert.alert("Couldn't unblock this volunteer", err?.message || 'Please try again.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <View>
      <Text style={{ color: Colors.textSecondary, fontSize: 12, fontWeight: '600', marginBottom: Spacing.sm }}>
        BLOCKED VOLUNTEERS
      </Text>
      {items.map((v) => (
        <ListRow key={v.volunteer_id} name={v.name} action="Unblock" onPress={() => unblock(v.volunteer_id)} busy={busyId === v.volunteer_id} />
      ))}
    </View>
  );
}
