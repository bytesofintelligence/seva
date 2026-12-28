// Charity coordinator applications (migrations 027 and 040).
//
// Signing up as a charity creates a `charity_access_requests` row and a
// volunteer-role account. Until the SEVA team approves it, the app keeps the
// person on the "waiting for approval" screen (/charity-pending) instead of
// volunteer onboarding and Browse. If it's rejected they see that once, and
// can choose to carry on as a volunteer.

import AsyncStorage from '@react-native-async-storage/async-storage';

import { supabase } from '@/lib/supabase';

export interface CharityApplication {
  status: 'pending' | 'approved' | 'rejected';
  requested_org_name: string | null;
  review_note: string | null;
  created_at: string;
}

/** The person's most recent application, or null if they never applied. */
export async function latestCharityApplication(userId: string): Promise<CharityApplication | null> {
  const { data, error } = await supabase
    .from('charity_access_requests')
    .select('status, requested_org_name, review_note, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(1);
  if (error) throw error;
  return (data?.[0] as CharityApplication | undefined) ?? null;
}

const rejectionSeenKey = (userId: string) => `seva:charity-rejection-seen:${userId}`;

export async function acknowledgeRejection(userId: string): Promise<void> {
  await AsyncStorage.setItem(rejectionSeenKey(userId), '1');
}

/**
 * Should this (volunteer-role) account wait on /charity-pending? Yes while an
 * application is pending, and once after a rejection until they choose to
 * carry on as a volunteer. Errors fail open (normal volunteer routing): the
 * database, not this screen, is what keeps coordinator features locked.
 */
export async function shouldWaitForApproval(userId: string): Promise<boolean> {
  try {
    const app = await latestCharityApplication(userId);
    if (!app) return false;
    if (app.status === 'pending') return true;
    if (app.status === 'rejected') return (await AsyncStorage.getItem(rejectionSeenKey(userId))) !== '1';
    return false;
  } catch {
    return false;
  }
}
