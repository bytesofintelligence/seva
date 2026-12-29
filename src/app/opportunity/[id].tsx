import { useEffect, useState } from 'react';
import { View, ActivityIndicator, ScrollView, TouchableOpacity } from 'react-native';
import { Pencil } from 'lucide-react-native';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Screen, Card, Button, Tag, BackButton } from '@/components/ui';
import { ThemedText } from '@/components/themed-text';
import { Spacing, Colors, BorderRadius, Typography } from '@/constants/design-tokens';
import { ApplicationModal } from '@/components/ApplicationModal';
import { LocationCard } from '@/components/LocationCard';
import { InstagramFeed } from '@/components/InstagramFeed';
import { ReportLink } from '@/components/ReportLink';
import { VerifiedBadge } from '@/components/VerifiedBadge';
import { AvatarDisplay } from '@/components/AvatarDisplay';
import { PhotoGallery } from '@/components/OpportunityPhotos';
import { WhatToKnow } from '@/components/Requirements';
import { DeliveryDetailsCard, DeliveryMode, isDeliveryType } from '@/components/DeliveryDetails';
import { useAuth } from '@/context/auth-context';
import { supabase } from '@/lib/supabase';
import { ACTIVE_STATUSES } from '@/types/status';
import { volunteerAvailability } from '@/lib/capacity';
import { addOpportunityToCalendar } from '@/lib/calendar';

interface Opportunity {
  id: string;
  title: string;
  description: string;
  location: string;
  type: string | null;
  starts_at: string | null;
  status: string;
  featured: boolean;
  signup_mode: 'review' | 'auto_confirm';
  target_volunteers: number | null;
  max_volunteers: number | null;
  allow_overflow: boolean | null;
  signups_paused: boolean | null;
  requirements: string[] | null;
  custom_tags: string[] | null;
  delivery_mode: DeliveryMode | null;
  pickup_location: string | null;
  dropoff_location: string | null;
  duration_minutes: number | null;
  photos: string[] | null;
  charities: {
    id: string;
    name: string;
    avatar_url?: string | null;
    description: string | null;
    instagram_handle?: string | null;
    verified?: boolean | null;
    owner_id?: string | null;
  } | null;
}

interface VolunteerCount {
  volunteers_count: number;
}

const typeToColor = (type: string | null): 'teal' | 'coral' | 'blue' | 'purple' | 'amber' => {
  if (!type) return 'teal';
  const t = type.toLowerCase();
  if (t === 'delivery') return 'coral';
  if (t === 'on-site') return 'blue';
  if (t === 'remote') return 'purple';
  if (t === 'flagship') return 'coral';
  return 'teal';
};

const formatTagLabel = (type: string | null): string => {
  if (!type) return '';
  return type.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join('-');
};

export default function OpportunityDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, role } = useAuth();
  const [opportunity, setOpportunity] = useState<Opportunity | null>(null);
  const [volunteerCount, setVolunteerCount] = useState<VolunteerCount | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showApplicationModal, setShowApplicationModal] = useState(false);
  const [userApplicationStatus, setUserApplicationStatus] = useState<string | null>(null);
  const [userPartySize, setUserPartySize] = useState(1);

  useEffect(() => {
    if (id) {
      fetchOpportunity();
    }
  }, [id]);

  useFocusEffect(() => {
    if (id && session?.user.id) {
      checkApplicationStatus();
    }
  });

  const checkApplicationStatus = async () => {
    if (!id || !session?.user.id) return;

    try {
      const { data: appData } = await supabase
        .from('applications')
        .select('status, party_size')
        .eq('volunteer_id', session.user.id)
        .eq('opportunity_id', id);

      if (appData && appData.length > 0) {
        const status = appData[0].status;
        // Only show status for active applications
        // If cancelled/rejected, treat as no application (show "Apply to help")
        if (ACTIVE_STATUSES.includes(status)) {
          setUserApplicationStatus(status);
          setUserPartySize(appData[0].party_size ?? 1);
        } else {
          setUserApplicationStatus(null);
        }
      } else {
        setUserApplicationStatus(null);
      }
    } catch (err) {
      console.error('Error checking application status:', err);
    }
  };

  const fetchOpportunity = async () => {
    if (!id) return;

    // No spinner on reloads: the page keeps showing what it has (and
    // its scroll position) and updates in place. The first load still
    // shows the spinner, since `loading` starts true.
    setError(null);
    try {
      const { data, error: supabaseError } = await supabase
        .from('opportunities')
        .select(
          `
          id,
          title,
          description,
          location,
          type,
          starts_at,
          status,
          featured,
          signup_mode,
          target_volunteers,
          max_volunteers,
          allow_overflow,
          signups_paused,
          requirements,
          custom_tags,
          delivery_mode,
          pickup_location,
          dropoff_location,
          duration_minutes,
          photos,
          charities(
            id,
            name,
            avatar_url,
            description,
            instagram_handle,
            verified,
            owner_id
          )
        `
        )
        .eq('id', id)
        .single();

      if (supabaseError) {
        throw supabaseError;
      }

      if (!data) {
        setError('Opportunity not found');
        return;
      }

      // Supabase infers the to-one charities join as an array without generated
      // DB types; at runtime it's a single object (see access sites below).
      setOpportunity(data as unknown as Opportunity);

      // Fetch volunteer count from the view (source of truth)
      const { data: countData } = await supabase
        .from('opportunity_volunteer_counts')
        .select('volunteers_count')
        .eq('id', id)
        .single();

      if (countData) {
        setVolunteerCount(countData);
      }

      // Check if user has already applied to this opportunity
      if (session?.user.id) {
        await checkApplicationStatus();
      }
    } catch (err: any) {
      console.error('Error fetching opportunity:', err);
      setError(err?.message || 'Failed to load opportunity');
    } finally {
      setLoading(false);
    }
  };

  const isOwner = !!session?.user.id && opportunity?.charities?.owner_id === session.user.id;

  const handleApplySuccess = () => {
    setShowApplicationModal(false);
    // Navigate to schedule screen to see the confirmed opportunity
    router.push('/(tabs)/schedule');
  };

  const formatDate = (dateString: string | null) => {
    if (!dateString) return 'Date TBD';
    try {
      const date = new Date(dateString);
      // e.g. "Saturday 9 January 2027"
      const options: Intl.DateTimeFormatOptions = {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'Europe/London',
      };
      return date.toLocaleDateString('en-GB', options);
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
        timeZone: 'Europe/London',
      });
    } catch {
      return '';
    }
  };

  // Use volunteers_count from view (source of truth)
  const volunteersCount = volunteerCount?.volunteers_count || 0;
  // What volunteers are told: spots left / "All welcome" / "Full" / paused.
  // Never the target or the limit itself (lib/capacity.ts).
  const availability = opportunity ? volunteerAvailability(opportunity, volunteersCount) : null;
  const canSignUp = availability?.state === 'open';
  // The Availability card doubles as a shortcut to Offer to Help.
  const canOfferFromAvailability = canSignUp && !userApplicationStatus && role !== 'charity';

  // Loading state
  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: Colors.cardBg }}>
        <View
          style={{
            flex: 1,
            justifyContent: 'center',
            alignItems: 'center',
          }}
        >
          <ActivityIndicator size="large" color={Colors.primary} />
          <ThemedText style={{ marginTop: Spacing.md, color: Colors.textSecondary }}>
            Loading opportunity...
          </ThemedText>
        </View>
      </SafeAreaView>
    );
  }

  // Error state
  if (error || !opportunity) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: Colors.cardBg }}>
        <View style={{ flex: 1, padding: Spacing.lg }}>
          <BackButton style={{ marginBottom: Spacing.lg }} />

          <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
            <ThemedText
              type="h2"
              style={{
                marginBottom: Spacing.md,
                textAlign: 'center',
                color: Colors.textPrimary,
              }}
            >
              Opportunity Not Found
            </ThemedText>
            <ThemedText
              style={{
                textAlign: 'center',
                color: Colors.textSecondary,
                marginBottom: Spacing.xl,
              }}
            >
              {error || 'This opportunity may have been removed.'}
            </ThemedText>
            <Button label="Go Back" onPress={() => router.back()} />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const time = formatTime(opportunity.starts_at);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: Colors.cardBg }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: Spacing.xxl }}
      >
        {/* Header with back button */}
        <View
          style={{
            paddingHorizontal: Spacing.lg,
            paddingVertical: Spacing.md,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <BackButton />
          <ThemedText
            type="h3"
            style={{
              flex: 1,
              marginLeft: Spacing.md,
              color: Colors.textPrimary,
            }}
          >
            Opportunity
          </ThemedText>
        </View>

        {/* Content */}
        <View style={{ paddingHorizontal: Spacing.lg, gap: Spacing.xl }}>
          {/* Category Tag */}
          {opportunity.type && (
            <View>
              <Tag label={formatTagLabel(opportunity.type)} color={typeToColor(opportunity.type)} />
            </View>
          )}

          {/* Title */}
          <View>
            <ThemedText
              type="h1"
              style={{
                marginBottom: Spacing.md,
                color: Colors.textPrimary,
              }}
            >
              {opportunity.title}
            </ThemedText>
          </View>

          {/* Organised by: charity logo and name (tap for their page). The
              full charity card is at the bottom, after the task itself. */}
          <TouchableOpacity
            onPress={() => {
              if (opportunity.charities?.id) {
                router.push(`/charity/${opportunity.charities.id}`);
              }
            }}
            activeOpacity={0.7}
            accessibilityRole="link"
            style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginTop: -Spacing.md }}
          >
            <AvatarDisplay
              avatarUrl={opportunity.charities?.avatar_url}
              fullName={opportunity.charities?.name}
              size="sm"
            />
            <View style={{ flex: 1 }}>
              <ThemedText style={{ color: Colors.textSecondary, fontSize: 12 }}>Organised by</ThemedText>
              <ThemedText style={{ color: Colors.primary, fontSize: 16, fontWeight: '600' }} numberOfLines={1}>
                {`${opportunity.charities?.name || 'Unknown Charity'} ›`}
              </ThemedText>
            </View>
          </TouchableOpacity>

          {/* Details Grid */}
          <View style={{ gap: Spacing.md }}>
            {/* Date and Time */}
            <Card shadow="sm" padding="lg">
              <ThemedText
                style={{
                  color: Colors.textSecondary,
                  fontSize: 12,
                  marginBottom: Spacing.sm,
                }}
              >
                WHEN
              </ThemedText>
              <ThemedText
                style={{
                  color: Colors.textPrimary,
                  fontSize: 16,
                  fontWeight: '600',
                  marginBottom: Spacing.xs,
                }}
              >
                {formatDate(opportunity.starts_at)}
              </ThemedText>
              {time && (
                <ThemedText style={{ color: Colors.textSecondary }}>
                  {time}
                </ThemedText>
              )}
            </Card>

            {/* Location with Map */}
            <LocationCard location={opportunity.location} />

            {/* Spots Available: spots left / "All welcome" / "Full" / paused,
                plus how many have signed up. Never the target itself. */}
            {availability && (
              // Tap to go straight to Offer to Help (when they can sign up).
              <TouchableOpacity
                onPress={() => setShowApplicationModal(true)}
                disabled={!canOfferFromAvailability}
                activeOpacity={0.7}
                accessibilityRole={canOfferFromAvailability ? 'button' : undefined}
                accessibilityHint={canOfferFromAvailability ? 'Opens Offer to Help' : undefined}
              >
                <Card
                  shadow="sm"
                  padding="lg"
                  backgroundColor={canSignUp ? Colors.primaryTintBg : Colors.surfaceMuted}
                >
                  <ThemedText
                    style={{
                      color: canSignUp ? Colors.primary : Colors.textSecondary,
                      fontSize: 12,
                      marginBottom: Spacing.sm,
                      fontWeight: '600',
                    }}
                  >
                    AVAILABILITY
                  </ThemedText>
                  <ThemedText
                    style={{
                      color: canSignUp ? availability.color : Colors.textPrimary,
                      fontSize: 18,
                      fontWeight: '600',
                    }}
                  >
                    {availability.label}
                  </ThemedText>

                  {/* Progress toward the limit (only when there is one) */}
                  {canSignUp && availability.progress !== null && (
                    <View
                      style={{
                        height: 8,
                        borderRadius: 4,
                        backgroundColor: Colors.cardBg,
                        marginTop: Spacing.md,
                        overflow: 'hidden',
                      }}
                    >
                      <View
                        style={{
                          height: '100%',
                          width: `${availability.progress * 100}%`,
                          borderRadius: 4,
                          backgroundColor: Colors.accent, // progress bars are marigold on the volunteer side
                        }}
                      />
                    </View>
                  )}

                  <ThemedText
                    style={{
                      color: Colors.textSecondary,
                      fontSize: 13,
                      marginTop: Spacing.sm,
                    }}
                  >
                    {availability.message}
                  </ThemedText>
                  {canOfferFromAvailability && (
                    <ThemedText style={{ color: Colors.primary, fontSize: 13, fontWeight: '600', marginTop: Spacing.sm }}>
                      Tap to offer to help ›
                    </ThemedText>
                  )}
                </Card>
              </TouchableOpacity>
            )}
          </View>

          {/* Delivery: pick up & drop off with map links, or the area */}
          {isDeliveryType(opportunity.type) && (
            <DeliveryDetailsCard info={opportunity} area={opportunity.location} />
          )}

          {/* What to know: requirements and custom tags */}
          <WhatToKnow requirements={opportunity.requirements} customTags={opportunity.custom_tags} />

          {/* Description */}
          <View>
            <ThemedText
              style={{
                color: Colors.textSecondary,
                fontSize: 12,
                marginBottom: Spacing.md,
              }}
            >
              ABOUT THIS OPPORTUNITY
            </ThemedText>
            <ThemedText
              style={{
                color: Colors.textPrimary,
                fontSize: 16,
                lineHeight: 24,
              }}
            >
              {opportunity.description || 'No description available'}
            </ThemedText>
          </View>

          {/* Photos: numbered, so the description can refer to "Photo 2" */}
          <PhotoGallery photos={opportunity.photos} />

          {/* About the charity (moved here from the top) */}
          <TouchableOpacity
            onPress={() => {
              if (opportunity.charities?.id) {
                router.push(`/charity/${opportunity.charities.id}`);
              }
            }}
            activeOpacity={0.7}
          >
            <Card shadow="md" padding="lg">
              <ThemedText
                style={{
                  color: Colors.textSecondary,
                  fontSize: 12,
                  marginBottom: Spacing.sm,
                }}
              >
                ABOUT THE CHARITY
              </ThemedText>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.sm }}>
                <AvatarDisplay
                  avatarUrl={opportunity.charities?.avatar_url}
                  fullName={opportunity.charities?.name}
                  size="sm"
                />
                <ThemedText type="h3" style={{ color: Colors.primary, flex: 1 }}>
                  {`${opportunity.charities?.name || 'Unknown Charity'} →`}
                </ThemedText>
              </View>
              {opportunity.charities?.verified && (
                <View style={{ marginBottom: Spacing.sm }}>
                  <VerifiedBadge />
                </View>
              )}
              {opportunity.charities?.description && (
                <ThemedText
                  style={{
                    color: Colors.textSecondary,
                    lineHeight: 20,
                  }}
                >
                  {opportunity.charities.description}
                </ThemedText>
              )}
            </Card>
          </TouchableOpacity>

          <ReportLink kind="opportunity" id={opportunity.id} name={opportunity.title} />

          {/* Spacer for button */}
          <View style={{ height: Spacing.xxl }} />
        </View>
      </ScrollView>

      {/* Fixed Bottom Button */}
      <View
        style={{
          paddingHorizontal: Spacing.lg,
          paddingVertical: Spacing.lg,
          backgroundColor: Colors.cardBg,
          borderTopWidth: 1,
          borderTopColor: Colors.surfaceMuted,
        }}
      >
        {role === 'charity' ? (
          // Charity accounts never sign up as volunteers. The owner gets
          // shortcuts to manage the listing; other charities just read it.
          isOwner ? (
            <View style={{ flexDirection: 'row', gap: Spacing.sm, alignItems: 'center' }}>
              <TouchableOpacity
                onPress={() => router.push({ pathname: '/edit-opportunity/[id]', params: { id: opportunity!.id } })}
                accessibilityLabel="Edit this opportunity"
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: Colors.border,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Pencil size={20} color={Colors.primary} strokeWidth={1.75} />
              </TouchableOpacity>
              <View style={{ flex: 1 }}>
                <Button
                  label="Sign-ups"
                  onPress={() => router.push({ pathname: '/opportunity/[id]/applications', params: { id: opportunity!.id } })}
                  variant="primary"
                  size="lg"
                />
              </View>
            </View>
          ) : (
            <ThemedText style={{ color: Colors.textSecondary, textAlign: 'center' }}>
              {"This is how volunteers see this opportunity. Charity accounts can't sign up."}
            </ThemedText>
          )
        ) : (userApplicationStatus === 'confirmed' || userApplicationStatus === 'approved') &&
          !!opportunity?.starts_at &&
          new Date(opportunity.starts_at) > new Date() ? (
          // Confirmed and still ahead: offer to put it in their calendar.
          <View style={{ gap: Spacing.sm }}>
            <ThemedText style={{ color: Colors.primary, textAlign: 'center', fontWeight: '600' }}>
              {"✓ You're confirmed"}
            </ThemedText>
            <Button
              label="📅 Add to calendar"
              onPress={() => addOpportunityToCalendar(opportunity!.id, userPartySize)}
              variant="primary"
              size="lg"
            />
          </View>
        ) : (
          <Button
            label={
              userApplicationStatus
                ? `${userApplicationStatus.charAt(0).toUpperCase() + userApplicationStatus.slice(1)}`
                : canSignUp
                  ? 'Offer to Help'
                  : availability?.label ?? 'Offer to Help'
            }
            onPress={() => {
              if (!userApplicationStatus) {
                setShowApplicationModal(true);
              }
            }}
            disabled={!canSignUp || !!userApplicationStatus}
            variant={userApplicationStatus ? 'ghost' : 'primary'}
            size="lg"
          />
        )}
      </View>

      {/* Application Modal */}
      {opportunity && role !== 'charity' && (
        <ApplicationModal
          visible={showApplicationModal}
          opportunityId={opportunity.id}
          opportunityTitle={opportunity.title}
          onClose={() => setShowApplicationModal(false)}
          onSuccess={handleApplySuccess}
        />
      )}
    </SafeAreaView>
  );
}
