import { useEffect, useState, useMemo, useCallback } from 'react';
import { View, TouchableOpacity, SectionList, ScrollView, Alert, RefreshControl } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';

import { Screen, Card, Button } from '@/components/ui';
import { ThemedText } from '@/components/themed-text';
import { Spacing, Colors, BorderRadius, Typography } from '@/constants/design-tokens';
import { useAuth } from '@/context/auth-context';
import { useTabRefresh } from '@/lib/tab-refresh';
import { useAutoRefresh } from '@/hooks/use-auto-refresh';
import { supabase } from '@/lib/supabase';
import { haptics } from '@/lib/haptics';
import {
  ApplicationStatus,
  ACTIVE_STATUSES,
  PAST_STATUSES,
} from '@/types/status';
import { withRoleGuard } from '@/components/auth/RoleGate';
import { AppHeader } from '@/components/AppHeader';
import { addOpportunityToCalendar } from '@/lib/calendar';
import { CapacityRow, capacityLimit, groupSizeHint, maxGroupSize } from '@/lib/capacity';

// Statuses whose group already holds places in volunteers_count.
const HOLDS_PLACES: ApplicationStatus[] = ['confirmed', 'approved', 'in_progress', 'completed'];

interface Application {
  id: string;
  status: ApplicationStatus;
  applied_at: string;
  party_size: number;
  opportunities: {
    id: string;
    title: string;
    starts_at: string | null;
    occurrence_date: string | null;
    status: string;
    charities: {
      name: string;
    } | null;
  } | null;
}

interface ApplicationGroup {
  title: string;
  data: Application[];
}

// Status colors for all 7 canonical statuses
const STATUS_COLORS: Record<ApplicationStatus, { bg: string; text: string }> = {
  // Awaiting review
  pending: Colors.category.blue,
  // Confirmed/Committed (actively coming)
  confirmed: Colors.category.teal,
  approved: Colors.category.teal,
  // In action
  in_progress: Colors.category.amber,
  // Completed
  completed: Colors.category.teal,
  // Not happening
  rejected: Colors.category.coral,
  cancelled: { bg: Colors.surfaceMuted, text: Colors.textSecondary },
};

function ScheduleScreen() {
  const router = useRouter();
  const { session } = useAuth();
  const [allApplications, setAllApplications] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'upcoming' | 'past'>('upcoming');
  const [editingAppId, setEditingAppId] = useState<string | null>(null);
  const [editPartySize, setEditPartySize] = useState(1);
  // Biggest the group can become right now, and a line explaining why.
  const [editMax, setEditMax] = useState(1);
  const [editHint, setEditHint] = useState<string | null>(null);
  const [editLoading, setEditLoading] = useState(false);

  const fetchApplications = useCallback(async () => {
    if (!session?.user.id) return;

    // No spinner on reloads: the page keeps showing what it has (and
    // its scroll position) and updates in place. The first load still
    // shows the spinner, since `loading` starts true.
    setError(null);
    try {
      // Join query: applications with opportunity details
      const { data, error: supabaseError } = await supabase
        .from('applications')
        .select(
          `
          id,
          status,
          applied_at,
          party_size,
          opportunities(
            id,
            title,
            starts_at,
            occurrence_date,
            status,
            charities(name)
          )
        `
        )
        .eq('volunteer_id', session.user.id)
        .order('applied_at', { ascending: false });

      if (supabaseError) {
        throw supabaseError;
      }

      // Supabase infers to-one joins as arrays without generated DB types;
      // at runtime these are single objects (see access sites below).
      setAllApplications((data as unknown as Application[]) || []);
    } catch (err: any) {
      console.error('Error fetching applications:', err);
      setError(err?.message || 'Failed to load applications');
    } finally {
      setLoading(false);
    }
  }, [session?.user.id]);

  useEffect(() => {
    fetchApplications();
  }, [fetchApplications]);

  // Refresh when screen comes into focus
  useFocusEffect(
    useCallback(() => {
      fetchApplications();
    }, [fetchApplications])
  );

  // Tap Schedule again, or pull down, to refresh.
  useTabRefresh('schedule', fetchApplications);
  useAutoRefresh(fetchApplications);
  const [refreshing, setRefreshing] = useState(false);
  const onPullRefresh = async () => {
    setRefreshing(true);
    try {
      await fetchApplications();
    } finally {
      setRefreshing(false);
    }
  };

  // Group applications into Upcoming and Past
  const groupedApplications = useMemo(() => {
    const now = new Date();

    const upcoming = allApplications.filter((app) => {
      // Must have active status
      if (!ACTIVE_STATUSES.includes(app.status)) return false;
      // And opportunity must have a future start date (or no start date)
      if (app.opportunities?.starts_at) {
        return new Date(app.opportunities.starts_at) > now;
      }
      return true;
    });

    const past = allApplications.filter((app) => {
      // Include if status is in PAST_STATUSES
      if (PAST_STATUSES.includes(app.status)) return true;
      // Or if status is active but the opportunity date has passed
      if (ACTIVE_STATUSES.includes(app.status) && app.opportunities?.starts_at) {
        return new Date(app.opportunities.starts_at) <= now;
      }
      return false;
    });

    const groups: ApplicationGroup[] = [];

    if (upcoming.length > 0) {
      groups.push({
        title: 'Upcoming',
        data: upcoming,
      });
    }

    if (past.length > 0) {
      groups.push({
        title: 'Past',
        data: past,
      });
    }

    return groups;
  }, [allApplications]);

  // Filter based on active tab
  const filteredGroups = useMemo(() => {
    if (activeTab === 'upcoming') {
      return groupedApplications.filter((g) => g.title === 'Upcoming');
    }
    return groupedApplications.filter((g) => g.title === 'Past');
  }, [groupedApplications, activeTab]);

  const handleWithdraw = async (appId: string) => {
    try {
      await haptics.medium();
      const { data: updatedRows, error } = await supabase
        .from('applications')
        .update({ status: 'cancelled' })
        .eq('id', appId)
        .eq('volunteer_id', session?.user.id)
        .select('id');

      if (error) throw error;
      // Zero rows means nothing was withdrawn (RLS filters silently).
      if (!updatedRows || updatedRows.length === 0) {
        throw new Error('No sign-up was updated');
      }

      await haptics.success();
      fetchApplications();
    } catch (err: any) {
      console.error('Error withdrawing application:', err);
      await haptics.warning();
      Alert.alert('Error', 'Failed to withdraw application');
    }
  };

  // Opening Edit fetches fresh numbers so + stops at what's actually left.
  // The database (036) still has the final say when saving.
  const startEditing = async (item: Application) => {
    setEditingAppId(item.id);
    setEditPartySize(item.party_size);
    setEditMax(item.party_size);
    setEditHint(null);
    setEditLoading(true);
    try {
      const oppId = item.opportunities?.id;
      if (!oppId) return;
      const [{ data: opp }, { data: countData }] = await Promise.all([
        supabase
          .from('opportunities')
          .select('target_volunteers, max_volunteers, allow_overflow, signups_paused')
          .eq('id', oppId)
          .single(),
        supabase.from('opportunity_volunteer_counts').select('volunteers_count').eq('id', oppId).maybeSingle(),
      ]);
      if (!opp) return;
      const row = opp as CapacityRow;
      const count = countData?.volunteers_count ?? 0;
      // A pending sign-up doesn't hold places yet, so nothing of ours to add back.
      const own = HOLDS_PLACES.includes(item.status) ? item.party_size : 0;
      const room = maxGroupSize(row, count, own);
      const smallerOnly = item.party_size > 1 ? ' You can still make your group smaller.' : '';

      if (row.signups_paused) {
        setEditMax(item.party_size);
        setEditHint(`Sign-ups are paused, so you can't add more people right now.${smallerOnly}`);
      } else if (room <= item.party_size) {
        setEditMax(item.party_size);
        setEditHint(`This session is full, so you can't add more people.${smallerOnly}`);
      } else {
        setEditMax(room);
        setEditHint(groupSizeHint(room, capacityLimit(row) !== null));
      }
    } catch (err) {
      console.error('Error loading places left:', err);
    } finally {
      setEditLoading(false);
    }
  };

  const handleEditSave = async (appId: string, newPartySize: number) => {
    try {
      await haptics.medium();
      const { error } = await supabase
        .from('applications')
        .update({ party_size: newPartySize })
        .eq('id', appId)
        .eq('volunteer_id', session?.user.id);

      if (error) throw error;

      await haptics.success();
      fetchApplications();
      setEditingAppId(null);
    } catch (err: any) {
      console.error('Error updating application:', err);
      await haptics.warning();
      // P0001 is the capacity / pause check in the database (029, 036); its
      // message is written for the volunteer, e.g. "You can bring up to 3...".
      Alert.alert(
        err?.code === 'P0001' ? 'Not enough room' : 'Error',
        err?.code === 'P0001' && err?.message ? err.message : 'Failed to update application'
      );
    }
  };

  const formatDate = (dateString: string | null) => {
    if (!dateString) return 'Date TBD';
    try {
      const date = new Date(dateString);
      const today = new Date();
      const tomorrow = new Date(today);
      tomorrow.setDate(tomorrow.getDate() + 1);

      // Check if date is today
      if (
        date.getFullYear() === today.getFullYear() &&
        date.getMonth() === today.getMonth() &&
        date.getDate() === today.getDate()
      ) {
        return 'Today';
      }

      // Check if date is tomorrow
      if (
        date.getFullYear() === tomorrow.getFullYear() &&
        date.getMonth() === tomorrow.getMonth() &&
        date.getDate() === tomorrow.getDate()
      ) {
        return 'Tomorrow';
      }

      // Otherwise show full date
      return date.toLocaleDateString('en-GB', {
        month: 'short',
        day: 'numeric',
      });
    } catch {
      return 'Date TBD';
    }
  };

  const formatTime = (dateString: string | null) => {
    if (!dateString) return '';
    try {
      const date = new Date(dateString);
      return date.toLocaleTimeString('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      });
    } catch {
      return '';
    }
  };

  const formatOccurrenceDateLabel = (dateString: string) => {
    // occurrence_date is a plain DATE column (no time component), so no
    // timezone conversion is needed — it already represents the correct
    // calendar day for this occurrence.
    const date = new Date(`${dateString}T00:00:00`);
    const weekday = date.toLocaleDateString('en-GB', { weekday: 'long' });
    const day = date.getDate();
    const month = date.toLocaleDateString('en-GB', { month: 'long' });
    return `${weekday} ${day} ${month}`;
  };

  const getStatusLabel = (status: string) => {
    return status
      .split('_')
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  };

  const renderApplicationRow = ({ item }: { item: Application }) => {
    const opp = item.opportunities;
    const statusColors = STATUS_COLORS[item.status];

    if (!opp) {
      return (
        <Card shadow="sm" padding="lg" style={{ marginBottom: Spacing.md }}>
          <ThemedText style={{ color: Colors.textSecondary }}>
            Opportunity no longer available
          </ThemedText>
        </Card>
      );
    }

    const canEdit = ['pending', 'confirmed', 'approved'].includes(item.status);
    const canWithdraw = ['pending', 'confirmed', 'approved'].includes(item.status);
    // Only once their place is confirmed, and only for sessions still ahead.
    const canAddToCalendar =
      ['confirmed', 'approved'].includes(item.status) &&
      !!item.opportunities?.starts_at &&
      new Date(item.opportunities.starts_at) > new Date();

    return (
      <View style={{ marginBottom: Spacing.md }}>
        <TouchableOpacity
          onPress={() => router.push(`/opportunity/${opp.id}`)}
          activeOpacity={0.7}
        >
          <Card shadow="sm" padding="lg">
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                marginBottom: Spacing.md,
              }}
            >
              {/* Title and Details */}
              <View style={{ flex: 1, marginRight: Spacing.md }}>
                <ThemedText
                  style={{
                    color: Colors.textPrimary,
                    fontSize: 16,
                    fontWeight: '600',
                    marginBottom: Spacing.xs,
                  }}
                >
                  {opp.occurrence_date
                    ? `${formatOccurrenceDateLabel(opp.occurrence_date)} · ${opp.title}`
                    : opp.title}
                </ThemedText>
                <ThemedText
                  style={{
                    color: Colors.textSecondary,
                    fontSize: 13,
                    marginBottom: Spacing.xs,
                  }}
                >
                  {opp.charities?.name || 'Unknown Charity'}
                </ThemedText>
                <ThemedText
                  style={{
                    color: Colors.textSecondary,
                    fontSize: 12,
                  }}
                >
                  {formatDate(opp.starts_at)}{formatTime(opp.starts_at) ? ` at ${formatTime(opp.starts_at)}` : ''}
                </ThemedText>
              </View>

              {/* Status Badges */}
              <View style={{ alignItems: 'flex-end', gap: Spacing.xs }}>
                <View
                  style={{
                    backgroundColor: statusColors?.bg || Colors.surfaceMuted,
                    paddingHorizontal: Spacing.md,
                    paddingVertical: Spacing.xs,
                    borderRadius: BorderRadius.full,
                  }}
                >
                  <ThemedText
                    style={{
                      color: statusColors?.text || Colors.textSecondary,
                      fontSize: 11,
                      fontWeight: '600',
                    }}
                  >
                    {getStatusLabel(item.status)}
                  </ThemedText>
                </View>

                {/* Populated by the cascade trigger (trg_cascade_opportunity_cancellation,
                    023_recurring_series.sql) when a coordinator cancels this occurrence.
                    A future notifications pass should alert the volunteer when this happens. */}
                {opp.status === 'cancelled' && (
                  <View
                    style={{
                      backgroundColor: Colors.category.coral.bg,
                      paddingHorizontal: Spacing.md,
                      paddingVertical: Spacing.xs,
                      borderRadius: BorderRadius.full,
                    }}
                  >
                    <ThemedText
                      style={{
                        color: Colors.category.coral.text,
                        fontSize: 11,
                        fontWeight: '600',
                      }}
                    >
                      Cancelled by organiser
                    </ThemedText>
                  </View>
                )}
              </View>
            </View>

            {/* Party Size Info */}
            <View
              style={{
                backgroundColor: Colors.surfaceMuted,
                paddingHorizontal: Spacing.md,
                paddingVertical: Spacing.sm,
                borderRadius: BorderRadius.md,
                marginBottom: Spacing.md,
              }}
            >
              <ThemedText
                style={{
                  color: Colors.textSecondary,
                  fontSize: 12,
                }}
              >
                👥 Your group:{' '}
                {item.party_size === 1
                  ? 'just you'
                  : `${item.party_size} people (you + ${item.party_size - 1})`}
              </ThemedText>
            </View>

            {canAddToCalendar && (
              <TouchableOpacity
                onPress={() => addOpportunityToCalendar(item.opportunities!.id, item.party_size)}
                accessibilityRole="button"
                style={{
                  paddingHorizontal: Spacing.md,
                  paddingVertical: Spacing.sm,
                  borderRadius: BorderRadius.md,
                  borderWidth: 1,
                  borderColor: Colors.primary,
                  alignItems: 'center',
                  marginBottom: Spacing.sm,
                }}
              >
                <ThemedText style={{ color: Colors.primary, fontSize: 12, fontWeight: '600' }}>
                  📅 Add to calendar
                </ThemedText>
              </TouchableOpacity>
            )}

            {/* Action Buttons */}
            {(canEdit || canWithdraw) && (
              <View
                style={{
                  flexDirection: 'row',
                  gap: Spacing.sm,
                }}
              >
                {canEdit && (
                  <TouchableOpacity
                    onPress={() => startEditing(item)}
                    style={{
                      flex: 1,
                      paddingHorizontal: Spacing.md,
                      paddingVertical: Spacing.sm,
                      backgroundColor: Colors.primaryTintBg,
                      borderRadius: BorderRadius.md,
                      alignItems: 'center',
                    }}
                  >
                    <ThemedText
                      style={{
                        color: Colors.primary,
                        fontSize: 12,
                        fontWeight: '600',
                      }}
                    >
                      Edit
                    </ThemedText>
                  </TouchableOpacity>
                )}

                {canWithdraw && (
                  <TouchableOpacity
                    onPress={() => {
                      Alert.alert(
                        'Withdraw from opportunity?',
                        'Are you sure you want to withdraw from this opportunity?',
                        [
                          { text: 'Cancel', onPress: () => {}, style: 'cancel' },
                          {
                            text: 'Withdraw',
                            onPress: () => handleWithdraw(item.id),
                            style: 'destructive',
                          },
                        ]
                      );
                    }}
                    style={{
                      flex: 1,
                      paddingHorizontal: Spacing.md,
                      paddingVertical: Spacing.sm,
                      backgroundColor: Colors.category.coral.text,
                      borderRadius: BorderRadius.md,
                      alignItems: 'center',
                    }}
                  >
                    <ThemedText
                      style={{
                        color: Colors.cardBg,
                        fontSize: 12,
                        fontWeight: '600',
                      }}
                    >
                      Withdraw
                    </ThemedText>
                  </TouchableOpacity>
                )}
              </View>
            )}
          </Card>
        </TouchableOpacity>

        {/* Edit Modal */}
        {editingAppId === item.id && (
          <Card shadow="md" padding="lg" style={{ marginTop: Spacing.md }}>
            <ThemedText
              style={{
                color: Colors.textPrimary,
                fontSize: 14,
                fontWeight: '600',
                marginBottom: Spacing.md,
              }}
            >
              How many people are coming, including you?
            </ThemedText>

            {/* Party Size Controls */}
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: Spacing.md,
                marginBottom: Spacing.lg,
              }}
            >
              <TouchableOpacity
                onPress={() => setEditPartySize(Math.max(1, editPartySize - 1))}
                disabled={editPartySize <= 1}
                accessibilityLabel="One fewer person"
                style={{
                  opacity: editPartySize <= 1 ? 0.35 : 1,
                  width: 40,
                  height: 40,
                  borderRadius: BorderRadius.md,
                  backgroundColor: Colors.surfaceMuted,
                  justifyContent: 'center',
                  alignItems: 'center',
                }}
              >
                <ThemedText style={{ fontSize: 18, fontWeight: '600' }}>−</ThemedText>
              </TouchableOpacity>

              <ThemedText
                style={{
                  flex: 1,
                  textAlign: 'center',
                  fontSize: 24,
                  fontWeight: '700',
                  color: Colors.primary,
                }}
              >
                {editPartySize}
              </ThemedText>

              <TouchableOpacity
                onPress={() => setEditPartySize(Math.min(editMax, editPartySize + 1))}
                disabled={editLoading || editPartySize >= editMax}
                accessibilityLabel="One more person"
                style={{
                  opacity: editLoading || editPartySize >= editMax ? 0.35 : 1,
                  width: 40,
                  height: 40,
                  borderRadius: BorderRadius.md,
                  backgroundColor: Colors.surfaceMuted,
                  justifyContent: 'center',
                  alignItems: 'center',
                }}
              >
                <ThemedText style={{ fontSize: 18, fontWeight: '600' }}>+</ThemedText>
              </TouchableOpacity>
            </View>

            {(editLoading || editHint) && (
              <ThemedText
                style={{
                  color: Colors.textSecondary,
                  fontSize: 12,
                  textAlign: 'center',
                  marginTop: -Spacing.sm,
                  marginBottom: Spacing.lg,
                }}
              >
                {editLoading ? 'Checking places left…' : editHint}
              </ThemedText>
            )}

            {/* Action Buttons */}
            <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
              <TouchableOpacity
                onPress={() => setEditingAppId(null)}
                style={{
                  flex: 1,
                  paddingHorizontal: Spacing.md,
                  paddingVertical: Spacing.sm,
                  backgroundColor: Colors.surfaceMuted,
                  borderRadius: BorderRadius.md,
                  alignItems: 'center',
                }}
              >
                <ThemedText
                  style={{
                    color: Colors.textPrimary,
                    fontSize: 12,
                    fontWeight: '600',
                  }}
                >
                  Cancel
                </ThemedText>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => handleEditSave(item.id, editPartySize)}
                style={{
                  flex: 1,
                  paddingHorizontal: Spacing.md,
                  paddingVertical: Spacing.sm,
                  backgroundColor: Colors.primary,
                  borderRadius: BorderRadius.md,
                  alignItems: 'center',
                }}
              >
                <ThemedText
                  style={{
                    color: Colors.cardBg,
                    fontSize: 12,
                    fontWeight: '600',
                  }}
                >
                  Save
                </ThemedText>
              </TouchableOpacity>
            </View>
          </Card>
        )}
      </View>
    );
  };

  const renderSectionHeader = ({ section: { title } }: { section: ApplicationGroup }) => (
    <View style={{ marginVertical: Spacing.lg, marginBottom: Spacing.md }}>
      <ThemedText
        type="h3"
        style={{
          color: Colors.textPrimary,
        }}
      >
        {title}
      </ThemedText>
    </View>
  );

  const renderEmptyState = () => (
    <View
      style={{
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: Spacing.xxl,
      }}
    >
      <ThemedText
        type="h2"
        style={{
          marginBottom: Spacing.md,
          color: Colors.textPrimary,
        }}
      >
        {activeTab === 'upcoming'
          ? 'No upcoming applications'
          : 'No past applications'}
      </ThemedText>
      <ThemedText
        style={{
          textAlign: 'center',
          color: Colors.textSecondary,
          marginBottom: Spacing.xl,
        }}
      >
        {activeTab === 'upcoming'
          ? 'Apply to opportunities to see them here'
          : 'Your past applications will appear here'}
      </ThemedText>
      <Button
        label="Browse Opportunities"
        onPress={() => router.push('/(tabs)')}
        variant="primary"
        size="md"
      />
    </View>
  );

  return (
    <Screen scrollable={false}>
      {/* Header: logo + SEVA and profile photo (same on every main page) */}
      <AppHeader />
      <ThemedText style={[Typography.screenTitle, { marginBottom: Spacing.lg, color: Colors.textPrimary }]}>
        Schedule
      </ThemedText>

      {error && (
        <Card shadow="md" padding="lg" style={{ marginBottom: Spacing.lg }}>
          <ThemedText style={{ color: Colors.category.coral.text, marginBottom: Spacing.md }}>
            {error}
          </ThemedText>
          <Button label="Retry" onPress={fetchApplications} size="sm" />
        </Card>
      )}

      {/* Tab Buttons */}
      <View
        style={{
          flexDirection: 'row',
          gap: Spacing.md,
          marginBottom: Spacing.lg,
        }}
      >
        <TouchableOpacity
          onPress={() => setActiveTab('upcoming')}
          style={{
            flex: 1,
            paddingVertical: Spacing.md,
            paddingHorizontal: Spacing.lg,
            borderRadius: BorderRadius.md,
            backgroundColor:
              activeTab === 'upcoming'
                ? Colors.primary
                : Colors.surfaceMuted,
          }}
        >
          <ThemedText
            style={{
              textAlign: 'center',
              color:
                activeTab === 'upcoming'
                  ? Colors.cardBg
                  : Colors.textPrimary,
              fontWeight: '600',
            }}
          >
            Upcoming
          </ThemedText>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => setActiveTab('past')}
          style={{
            flex: 1,
            paddingVertical: Spacing.md,
            paddingHorizontal: Spacing.lg,
            borderRadius: BorderRadius.md,
            backgroundColor:
              activeTab === 'past'
                ? Colors.primary
                : Colors.surfaceMuted,
          }}
        >
          <ThemedText
            style={{
              textAlign: 'center',
              color:
                activeTab === 'past'
                  ? Colors.cardBg
                  : Colors.textPrimary,
              fontWeight: '600',
            }}
          >
            Past
          </ThemedText>
        </TouchableOpacity>
      </View>

      {/* Applications List */}
      {loading ? (
        <View style={{ gap: Spacing.lg, flex: 1 }}>
          {[1, 2, 3].map((i) => (
            <Card key={i} shadow="sm" padding="lg">
              <View
                style={{
                  height: 16,
                  backgroundColor: Colors.surfaceMuted,
                  borderRadius: BorderRadius.md,
                  marginBottom: Spacing.md,
                }}
              />
              <View
                style={{
                  height: 12,
                  backgroundColor: Colors.surfaceMuted,
                  borderRadius: BorderRadius.md,
                  width: '70%',
                  marginBottom: Spacing.sm,
                }}
              />
              <View
                style={{
                  height: 12,
                  backgroundColor: Colors.surfaceMuted,
                  borderRadius: BorderRadius.md,
                  width: '50%',
                }}
              />
            </Card>
          ))}
        </View>
      ) : filteredGroups.length > 0 && filteredGroups[0].data.length > 0 ? (
        <SectionList
          sections={filteredGroups}
          keyExtractor={(item) => item.id}
          renderItem={renderApplicationRow}
          renderSectionHeader={renderSectionHeader}
          scrollEnabled={true}
          contentContainerStyle={{ paddingBottom: Spacing.xxl }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onPullRefresh} tintColor={Colors.primary} colors={[Colors.primary]} />
          }
        />
      ) : (
        renderEmptyState()
      )}
    </Screen>
  );
}

// Volunteer-only route: a coordinator is sent to their dashboard instead.
export default withRoleGuard(ScheduleScreen, 'volunteer');
