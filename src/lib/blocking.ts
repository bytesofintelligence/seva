// Blocking (migration 043; Apple App Review 1.2).
//
//   Volunteers hide a charity  -> its opportunities and items disappear for
//                                 them (hidden_charities, their own list).
//   Coordinators block a volunteer -> the volunteer can't sign up or pledge
//                                 to that charity (enforced in the database),
//                                 their upcoming sign-ups are cancelled, and
//                                 the charity's posts disappear for them.
// Both can be undone.

import { supabase } from '@/lib/supabase';

/** Charities this volunteer shouldn't see: ones they hid, and ones that blocked them. */
export async function fetchHiddenCharityIds(userId: string): Promise<Set<string>> {
  const [{ data: hidden }, { data: blocked }] = await Promise.all([
    supabase.from('hidden_charities').select('charity_id').eq('volunteer_id', userId),
    supabase.from('charity_blocks').select('charity_id').eq('volunteer_id', userId),
  ]);
  return new Set([...(hidden ?? []), ...(blocked ?? [])].map((r) => r.charity_id as string));
}

export interface HiddenCharity {
  charity_id: string;
  name: string;
}

/** The charities a volunteer chose to hide (for "Show again"). */
export async function listHiddenCharities(userId: string): Promise<HiddenCharity[]> {
  const { data, error } = await supabase
    .from('hidden_charities')
    .select('charity_id, charities(name)')
    .eq('volunteer_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r: any) => ({ charity_id: r.charity_id, name: r.charities?.name ?? 'Charity' }));
}

export async function isCharityHidden(userId: string, charityId: string): Promise<boolean> {
  const { data } = await supabase
    .from('hidden_charities')
    .select('charity_id')
    .eq('volunteer_id', userId)
    .eq('charity_id', charityId)
    .maybeSingle();
  return !!data;
}

export async function hideCharity(userId: string, charityId: string): Promise<void> {
  const { error } = await supabase
    .from('hidden_charities')
    .upsert({ volunteer_id: userId, charity_id: charityId }, { onConflict: 'volunteer_id,charity_id', ignoreDuplicates: true });
  if (error) throw error;
}

export async function unhideCharity(userId: string, charityId: string): Promise<void> {
  const { error } = await supabase.from('hidden_charities').delete().eq('volunteer_id', userId).eq('charity_id', charityId);
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Coordinators
// ---------------------------------------------------------------------------

export interface BlockedVolunteer {
  volunteer_id: string;
  name: string;
}

export async function listBlockedVolunteers(charityId: string): Promise<BlockedVolunteer[]> {
  const { data: rows, error } = await supabase
    .from('charity_blocks')
    .select('volunteer_id')
    .eq('charity_id', charityId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  const ids = (rows ?? []).map((r) => r.volunteer_id as string);
  if (ids.length === 0) return [];
  const { data: people } = await supabase.from('profiles').select('id, full_name').in('id', ids);
  const names = new Map((people ?? []).map((p) => [p.id, p.full_name as string | null]));
  return ids.map((id) => ({ volunteer_id: id, name: names.get(id) || 'Volunteer' }));
}

export async function isVolunteerBlocked(charityId: string, volunteerId: string): Promise<boolean> {
  const { data } = await supabase
    .from('charity_blocks')
    .select('volunteer_id')
    .eq('charity_id', charityId)
    .eq('volunteer_id', volunteerId)
    .maybeSingle();
  return !!data;
}

/** Block, and cancel their sign-ups to this charity's upcoming sessions. Returns how many were cancelled. */
export async function blockVolunteer(charityId: string, volunteerId: string): Promise<number> {
  const { error } = await supabase
    .from('charity_blocks')
    .upsert({ charity_id: charityId, volunteer_id: volunteerId }, { onConflict: 'charity_id,volunteer_id', ignoreDuplicates: true });
  if (error) throw error;

  const { data: upcoming } = await supabase
    .from('opportunities')
    .select('id')
    .eq('charity_id', charityId)
    .gt('starts_at', new Date().toISOString());
  const ids = (upcoming ?? []).map((o) => o.id);
  if (ids.length === 0) return 0;
  const { data: cancelled, error: cancelError } = await supabase
    .from('applications')
    .update({ status: 'cancelled' })
    .eq('volunteer_id', volunteerId)
    .in('opportunity_id', ids)
    .in('status', ['pending', 'confirmed', 'approved'])
    .select('id');
  if (cancelError) throw cancelError;
  return cancelled?.length ?? 0;
}

export async function unblockVolunteer(charityId: string, volunteerId: string): Promise<void> {
  const { error } = await supabase.from('charity_blocks').delete().eq('charity_id', charityId).eq('volunteer_id', volunteerId);
  if (error) throw error;
}
