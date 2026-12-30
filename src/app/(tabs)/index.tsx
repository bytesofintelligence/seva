import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { FlatList, ScrollView, TouchableOpacity, View, Text } from "react-native";
import { CalendarDays, MapPin, Repeat2, SlidersHorizontal, X } from "lucide-react-native";

import { AvatarDisplay } from "@/components/AvatarDisplay";
import { Button, Card, Input, Screen, Tag } from "@/components/ui";
import { DateSelectionSheet } from "@/components/DateSelectionSheet";
import { RequirementIconsRow } from "@/components/Requirements";
import { SignupRing } from "@/components/SignupRing";
import { DeliveryMode, DeliverySummary, isDeliveryType } from "@/components/DeliveryDetails";
import { Colors, Spacing, Typography, BorderRadius, Layout } from "@/constants/design-tokens";
import { useAuth } from "@/context/auth-context";
import { supabase } from "@/lib/supabase";
import { greeting } from "@/lib/greeting";
import { AppHeader } from "@/components/AppHeader";
import { useTabRefresh } from "@/lib/tab-refresh";
import { fetchHiddenCharityIds } from "@/lib/blocking";
import { useAutoRefresh } from "@/hooks/use-auto-refresh";
import { volunteerAvailability } from "@/lib/capacity";
import {
  TagFilters,
  TagFilterSheet,
  matchesTagFilters,
  tagFilterLabel,
} from "@/components/TagFilterSheet";
import { withRoleGuard } from "@/components/auth/RoleGate";

interface Opportunity {
  id: string;
  title: string;
  location: string;
  type: string | null;
  description: string;
  featured: boolean;
  target_volunteers: number | null;
  max_volunteers: number | null;
  allow_overflow: boolean | null;
  signups_paused: boolean | null;
  starts_at: string | null;
  series_id: string | null;
  requirements: string[] | null;
  custom_tags: string[] | null;
  delivery_mode: DeliveryMode | null;
  pickup_location: string | null;
  dropoff_location: string | null;
  duration_minutes: number | null;
  charities: {
    name: string;
    avatar_url: string | null;
  } | null;
  opportunity_volunteer_counts?: {
    volunteers_count: number;
  } | null;
}

type FilterType = "all" | "delivery" | "on-site" | "remote";

const FILTER_OPTIONS: { label: string; value: FilterType }[] = [
  { label: "All", value: "all" },
  { label: "Delivery", value: "delivery" },
  { label: "On-site", value: "on-site" },
  { label: "Remote", value: "remote" },
];

const typeToCategory: Record<string, "coral" | "blue" | "purple" | "teal"> = {
  delivery: "coral",
  "on-site": "blue",
  remote: "purple",
  flagship: "coral",
};

const formatTagLabel = (type: string | null): string => {
  if (!type) return '';
  return type.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join('-');
};

// The charity's logo (its profile picture), or its initials if it has none,
// so volunteers can tell at a glance who is running each opportunity.
function CharityLogo({ charity }: { charity: Opportunity["charities"] }) {
  return <AvatarDisplay avatarUrl={charity?.avatar_url} fullName={charity?.name} size="sm" />;
}

function HomeScreen() {
  const router = useRouter();
  const { session, profileRefreshToken } = useAuth();
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedFilter, setSelectedFilter] = useState<FilterType>("all");
  // "What does this need?" filters, e.g. heavy lifting: no (TagFilterSheet).
  const [tagFilters, setTagFilters] = useState<TagFilters>({});
  const [showTagFilters, setShowTagFilters] = useState(false);
  const [userProfile, setUserProfile] = useState<{
    avatar_url: string | null;
    full_name: string | null;
  } | null>(null);
  const [userApplications, setUserApplications] = useState<
    Map<string, { status: string }>
  >(new Map());
  const [seriesRecurrence, setSeriesRecurrence] = useState<Map<string, 'weekly' | 'daily'>>(new Map());
  const [dateSheetSeries, setDateSheetSeries] = useState<{ id: string; title: string } | null>(null);

  useEffect(() => {
    fetchOpportunities();
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!session?.user.id) {
        return;
      }

      fetchOpportunities();
      fetchUserProfile();
    }, [session?.user.id]),
  );

  // Tap Browse again, or pull down, to refresh; also on app resume and every 5 min.
  const refreshAll = () => Promise.all([fetchOpportunities(), fetchUserProfile()]);
  useTabRefresh("index", refreshAll);
  useAutoRefresh(refreshAll);

  useEffect(() => {
    if (!session?.user.id) {
      return;
    }

    fetchUserProfile();
  }, [session?.user.id, profileRefreshToken]);

  const fetchUserProfile = async () => {
    if (!session?.user.id) return;
    try {
      const { data } = await supabase
        .from("profiles")
        .select("avatar_url, full_name")
        .eq("id", session.user.id)
        .single();
      if (data) {
        setUserProfile(data);
      }
    } catch (err) {
      console.error("Error fetching user profile:", err);
    }
  };

  const fetchOpportunities = async () => {
    // No spinner on reloads: the page keeps showing what it has (and
    // its scroll position) and updates in place. The first load still
    // shows the spinner, since `loading` starts true.
    setError(null);
    try {
      const { data, error: supabaseError } = await supabase
        .from("opportunities")
        .select(
          `
          id,
          title,
          location,
          type,
          description,
          featured,
          target_volunteers,
          max_volunteers,
          allow_overflow,
          signups_paused,
          starts_at,
          series_id,
          requirements,
          custom_tags,
          delivery_mode,
          pickup_location,
          dropoff_location,
          duration_minutes,
          charity_id,
          charities(name, avatar_url)
        `,
        )
        .eq("status", "active")
        .order("featured", { ascending: false })
        .order("created_at", { ascending: false });

      if (supabaseError) {
        throw supabaseError;
      }

      // Fetch volunteer counts and user's applications
      if (data && data.length > 0) {
        const allIds = data.map((opp) => opp.id);

        // Get volunteer counts
        const { data: countData } = await supabase
          .from("opportunity_volunteer_counts")
          .select("id, volunteers_count")
          .in("id", allIds);

        // Get user's applications for these opportunities
        const { data: appData } = await supabase
          .from("applications")
          .select("opportunity_id, status")
          .eq("volunteer_id", session?.user.id)
          .in("opportunity_id", allIds);

        // Build maps
        const countMap = new Map(countData?.map((c) => [c.id, c]) || []);
        const applicationsMap = new Map(
          appData?.map((a) => [a.opportunity_id, a]) || []
        );

        // Filter opportunities: show if no application OR if cancelled (withdrawn - they can re-apply)
        // Hide if: rejected, confirmed, approved, in_progress, or completed
        // Also hide opportunities that are at max capacity (pinned ones too: they behave like any other)
        // Also exclude opportunities with past dates (starts_at is in the past)
        const now = new Date();
        // Charities this volunteer hid, or that blocked them (043).
        const hiddenCharities = session?.user.id ? await fetchHiddenCharityIds(session.user.id) : new Set<string>();
        const enrichedData = data
          .filter((opp) => {
            // Exclude opportunities with past start dates
            if (opp.starts_at && new Date(opp.starts_at) <= now) {
              return false;
            }

            if (hiddenCharities.has(opp.charity_id)) {
              return false;
            }

            const app = applicationsMap.get(opp.id);
            const volunteerCount = countMap.get(opp.id)?.volunteers_count || 0;

            // Only allow re-apply if status is 'cancelled' (withdrawn)
            // All other statuses (rejected, confirmed, approved, in_progress, completed) prevent re-apply
            if (app && app.status !== 'cancelled') {
              return false;
            }

            // Hide sessions that are full or have sign-ups paused (036).
            if (volunteerAvailability(opp, volunteerCount).state !== "open") {
              return false;
            }

            return true;
          })
          .map((opp) => ({
            ...opp,
            opportunity_volunteer_counts: countMap.get(opp.id),
          }));

        // Deduplicate by series (client-side): a series can have a dozen
        // generated occurrence rows, all `status = 'active'` and all in the
        // future, so without this step the same recurring event would
        // render one card per week. We keep every standalone opportunity
        // (series_id null) as-is, and for each series keep only the single
        // occurrence with the smallest starts_at — the next upcoming one.
        // This is the client-side equivalent of `DISTINCT ON (series_id)
        // ORDER BY series_id, starts_at ASC`; we do it in JS rather than SQL
        // because Supabase's PostgREST query builder has no DISTINCT ON
        // support, and the rest of this function's filtering (application
        // status, capacity) is already client-side, so adding one more
        // reduce step here avoids introducing a bespoke SQL view or RPC
        // just for this. Since the featured Jalaram row is a normal
        // opportunities row within this same result set, this single dedup
        // step also fixes the featured hero card showing multiple times —
        // there's no separate query for it to duplicate the fix in.
        const standalone = enrichedData.filter((o) => !o.series_id);
        const seriesRepresentatives = new Map<string, (typeof enrichedData)[number]>();
        for (const opp of enrichedData) {
          if (!opp.series_id) continue;
          const existing = seriesRepresentatives.get(opp.series_id);
          const oppTime = opp.starts_at ? new Date(opp.starts_at).getTime() : Infinity;
          const existingTime = existing?.starts_at ? new Date(existing.starts_at).getTime() : Infinity;
          if (!existing || oppTime < existingTime) {
            seriesRepresentatives.set(opp.series_id, opp);
          }
        }

        const deduped = [...standalone, ...Array.from(seriesRepresentatives.values())].sort(
          (a, b) => {
            const aTime = a.starts_at ? new Date(a.starts_at).getTime() : Infinity;
            const bTime = b.starts_at ? new Date(b.starts_at).getTime() : Infinity;
            return aTime - bTime;
          }
        );

        setUserApplications(applicationsMap);
        // Supabase infers to-one joins (charities) as arrays without generated
        // DB types; at runtime these are single objects (see access sites below).
        setOpportunities(deduped as unknown as Opportunity[]);

        // Fetch recurrence type for any series these opportunities belong to,
        // so the "Weekly"/"Daily" badge can be rendered without an extra
        // round trip per card.
        const seriesIds = Array.from(
          new Set(deduped.map((o) => o.series_id).filter((sid): sid is string => !!sid))
        );
        if (seriesIds.length > 0) {
          const { data: seriesData } = await supabase
            .from("opportunity_series")
            .select("id, recurrence_type")
            .in("id", seriesIds);

          setSeriesRecurrence(
            new Map((seriesData || []).map((s) => [s.id, s.recurrence_type]))
          );
        }
      } else {
        setOpportunities((data as unknown as Opportunity[]) || []);
      }
    } catch (err: any) {
      const errorMsg = err?.message || "Failed to fetch opportunities";
      if (
        errorMsg.includes("relation") ||
        errorMsg.includes("does not exist")
      ) {
        setError("Opportunities table not yet set up in Supabase");
      } else {
        setError(errorMsg);
      }
      console.error("Error fetching opportunities:", err);
    } finally {
      setLoading(false);
    }
  };

  // Filter and search logic: type chip, search text, then tag filters.
  const matchesFilters = (opp: Opportunity, tags: TagFilters) => {
    if (selectedFilter !== "all" && opp.type !== selectedFilter) {
      return false;
    }

    // Search filter (title or charity name)
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      const matchesTitle = opp.title.toLowerCase().includes(query);
      const matchesCharity = opp.charities?.name.toLowerCase().includes(query);
      if (!matchesTitle && !matchesCharity) return false;
    }

    return matchesTagFilters(opp.requirements, tags);
  };

  const visibleOpportunities = useMemo(() => {
    const filtered = opportunities.filter((opp) => matchesFilters(opp, tagFilters));

    // Pinned opportunities go first; otherwise keep the date order.
    return [...filtered.filter((opp) => opp.featured), ...filtered.filter((opp) => !opp.featured)];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opportunities, selectedFilter, searchQuery, tagFilters]);

  const tagFilterCount = Object.keys(tagFilters).length;
  const anyFilter = !!searchQuery || selectedFilter !== "all" || tagFilterCount > 0;

  const formatDateTime = (isoString: string | null) => {
    if (!isoString) return { date: "", time: "" };
    const date = new Date(isoString);
    // e.g. "Sat 9 Jan"
    const dateStr = date.toLocaleDateString("en-GB", {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone: "Europe/London",
    });
    const timeStr = date.toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
      timeZone: "Europe/London",
    });
    return { date: dateStr, time: timeStr };
  };

  const formatNextOccurrenceLabel = (isoString: string) =>
    new Date(isoString).toLocaleDateString("en-GB", {
      weekday: "long",
      day: "numeric",
      month: "long",
      timeZone: "Europe/London",
    });

  const handleCardPress = (item: Opportunity) => {
    if (item.series_id) {
      setDateSheetSeries({ id: item.series_id, title: item.title });
    } else {
      router.push(`/opportunity/${item.id}`);
    }
  };

  // The small "ascending date order" note sits above the first card that
  // isn't pinned (so straight after the pinned one, when there is one).
  const firstUnpinnedIndex = visibleOpportunities.findIndex((opp) => !opp.featured);

  const renderOpportunityCard = ({ item, index }: { item: Opportunity; index: number }) => {
    const volunteersCount =
      item.opportunity_volunteer_counts?.volunteers_count || 0;
    // Spots left (or "More needed" / "All welcome"); never the target itself.
    const availability = volunteerAvailability(item, volunteersCount);

    const categoryColor = item.type
      ? typeToCategory[item.type.toLowerCase()] || "teal"
      : "teal";

    const { date, time } = formatDateTime(item.starts_at);
    const recurrenceType = item.series_id ? seriesRecurrence.get(item.series_id) : undefined;

    const isPinned = item.featured;

    // When it is, made easy to spot: a teal pill with a calendar icon.
    const whenLabel = item.starts_at
      ? item.series_id
        ? `Next: ${formatNextOccurrenceLabel(item.starts_at)} at ${time}`
        : `${date} at ${time}`
      : null;

    const details = (
      <>
        {whenLabel && (
          <View
            style={{
              flexDirection: "row",
              alignSelf: "flex-start",
              alignItems: "center",
              gap: Spacing.xs,
              backgroundColor: Colors.category.teal.bg,
              paddingHorizontal: Spacing.sm,
              paddingVertical: 5,
              borderRadius: BorderRadius.pill,
              marginBottom: Spacing.md,
            }}
          >
            <CalendarDays size={14} color={Colors.category.teal.text} strokeWidth={2} />
            <Text style={[Typography.meta, { color: Colors.category.teal.text, fontWeight: "600" }]}>
              {whenLabel}
            </Text>
          </View>
        )}

        {/* Delivery: route or area, one line */}
        {isDeliveryType(item.type) && (
          <View style={{ marginBottom: Spacing.md, marginTop: -Spacing.xs }}>
            <DeliverySummary info={item} area={item.location} />
          </View>
        )}

        {/* What it needs: up to 3 icons, "+N" for the rest */}
        {((item.requirements?.length ?? 0) > 0 || (item.custom_tags?.length ?? 0) > 0) && (
          <View style={{ marginBottom: Spacing.md }}>
            <RequirementIconsRow requirements={item.requirements} customTags={item.custom_tags} />
          </View>
        )}
      </>
    );

    return (
      <View>
        {index === firstUnpinnedIndex && (
          <Text
            style={{
              fontSize: 11,
              lineHeight: 14,
              color: Colors.textTertiary,
              marginBottom: Spacing.sm,
              marginTop: index > 0 ? Spacing.xs : 0,
              paddingHorizontal: Spacing.xs,
            }}
          >
            Ascending date order
          </Text>
        )}
      <TouchableOpacity onPress={() => handleCardPress(item)}>
        <Card
          padding="md"
          style={isPinned ? { borderWidth: 2, borderColor: Colors.accent } : undefined}
        >
          <View style={{ flexDirection: "row", alignItems: "flex-start", gap: Spacing.md }}>
            <View style={{ flex: 1 }}>
              {/* Category tag + repeating badge */}
              {(item.featured || item.type || recurrenceType) && (
                <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: Spacing.sm, marginBottom: Spacing.md }}>
                  {item.featured && <Tag label="📌 Pinned" color="marigold" />}
                  {item.type && (
                    <Tag
                      label={formatTagLabel(item.type)}
                      color={categoryColor}
                    />
                  )}
                  {recurrenceType && (
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: Spacing.xs,
                        backgroundColor: Colors.category.teal.bg,
                        paddingHorizontal: Spacing.sm,
                        paddingVertical: 4,
                        borderRadius: BorderRadius.pill,
                      }}
                    >
                      <Repeat2 size={12} color={Colors.category.teal.text} strokeWidth={2} />
                      <Text style={[Typography.badge, { color: Colors.category.teal.text }]}>
                        {recurrenceType === "weekly" ? "Weekly" : "Daily"}
                      </Text>
                    </View>
                  )}
                </View>
              )}

              {/* Title: 16px / 500 */}
              <Text style={[Typography.cardTitle, { color: Colors.textPrimary, marginBottom: Spacing.sm }]}>
                {item.title}
              </Text>

              {/* Org name: 13px / 400 */}
              <Text style={[Typography.body, { color: Colors.textSecondary, marginBottom: Spacing.md }]}>
                {item.charities?.name || "Unknown Charity"}
              </Text>

              {/* Pinned: details sit beside the logo and ring */}
              {isPinned && details}
            </View>

            {/* Logo; on the pinned card, how many are coming next time */}
            <View style={{ alignItems: "center", gap: Spacing.md }}>
              <CharityLogo charity={item.charities} />
              {isPinned && <SignupRing count={volunteersCount} target={item.target_volunteers} />}
            </View>
          </View>

          {!isPinned && details}

          {/* Divider */}
          <View style={{ height: 1, backgroundColor: Colors.border, marginBottom: Spacing.md }} />

          {/* Footer row: location + spots */}
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <View style={{ flexDirection: "row", gap: Spacing.sm, alignItems: "center", flexShrink: 1, marginRight: Spacing.sm }}>
              <MapPin size={14} color={Colors.textTertiary} strokeWidth={1.5} />
              <Text style={[Typography.meta, { color: Colors.textSecondary, flexShrink: 1 }]} numberOfLines={1}>
                {item.location}
              </Text>
            </View>

            <Text
              style={[
                Typography.badge,
                { color: availability.color },
              ]}
            >
              {availability.label}
            </Text>
          </View>
        </Card>
      </TouchableOpacity>
      </View>
    );
  };

  const renderLoadingSkeleton = () => (
    <View style={{ gap: Layout.cardGap }}>
      {[1, 2, 3].map((i) => (
        <Card key={i} padding="md">
          <View
            style={{
              height: 16,
              backgroundColor: Colors.surfaceMuted,
              borderRadius: BorderRadius.sm,
              marginBottom: Spacing.md,
            }}
          />
          <View
            style={{
              height: 20,
              backgroundColor: Colors.surfaceMuted,
              borderRadius: BorderRadius.sm,
              marginBottom: Spacing.md,
            }}
          />
          <View
            style={{
              height: 12,
              backgroundColor: Colors.surfaceMuted,
              borderRadius: BorderRadius.sm,
              width: "60%",
            }}
          />
        </Card>
      ))}
    </View>
  );

  const renderEmptyState = () => (
    <View
      style={{
        alignItems: "center",
        justifyContent: "center",
        paddingVertical: Spacing.xl,
      }}
    >
      <Text style={[Typography.screenTitle, { color: Colors.textPrimary, marginBottom: Spacing.md }]}>
        No opportunities found
      </Text>
      <Text
        style={{
          textAlign: "center",
          ...Typography.body,
          color: Colors.textSecondary,
          marginBottom: Spacing.xl,
        }}
      >
        {anyFilter
          ? "Try adjusting your search or filters"
          : "Check back soon for new volunteer opportunities"}
      </Text>
      {anyFilter && (
        <Button
          label="Clear Filters"
          onPress={() => {
            setSearchQuery("");
            setSelectedFilter("all");
            setTagFilters({});
          }}
          variant="ghost"
        />
      )}
    </View>
  );

  return (
    <Screen scrollable onRefresh={refreshAll}>
      {/* Header: logo + SEVA and profile photo (same on every main page) */}
      <AppHeader />
      <View style={{ marginBottom: Spacing.lg }}>
        <Text style={{ fontSize: 17, fontWeight: '500', color: Colors.textPrimary, marginBottom: Spacing.md }}>
          {greeting(userProfile?.full_name)}
        </Text>

        {/* Screen title */}
        <Text style={[Typography.pageTitle, { color: Colors.textPrimary }]}>
          Discover ways to help
        </Text>
      </View>

      {error && (
        <Card padding="md" style={{ marginBottom: Spacing.lg }}>
          <Text style={{ color: Colors.category.coral.text, marginBottom: Spacing.md }}>
            {error}
          </Text>
          <Button label="Retry" onPress={fetchOpportunities} variant="primary" />
        </Card>
      )}

      {!loading && (
        <>
          {/* Search Bar + Filter button */}
          <View
            style={{
              flexDirection: "row",
              // stretch: the Filter button takes the search box's exact height
              alignItems: "stretch",
              gap: Spacing.sm,
              marginBottom: tagFilterCount > 0 ? Spacing.md : Layout.sectionGap,
            }}
          >
            <View style={{ flex: 1 }}>
              <Input
                placeholder="Search opportunities"
                value={searchQuery}
                onChangeText={setSearchQuery}
                isSearchBar={true}
                icon={true}
                returnKeyType="search"
                autoCorrect={false}
              />
            </View>
            <TouchableOpacity
              onPress={() => setShowTagFilters(true)}
              accessibilityRole="button"
              accessibilityLabel={
                tagFilterCount > 0 ? `Filter, ${tagFilterCount} active` : "Filter by what's needed"
              }
              style={{
                // Square: as wide as the search bar is tall.
                aspectRatio: 1,
                borderRadius: BorderRadius.md,
                backgroundColor: tagFilterCount > 0 ? Colors.primary : Colors.surfaceMuted,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <SlidersHorizontal
                size={17}
                color={tagFilterCount > 0 ? Colors.cardBg : Colors.textPrimary}
                strokeWidth={1.75}
              />
              {tagFilterCount > 0 && (
                <View
                  style={{
                    position: "absolute",
                    top: -5,
                    right: -5,
                    minWidth: 18,
                    height: 18,
                    borderRadius: 9,
                    paddingHorizontal: 4,
                    backgroundColor: Colors.accent,
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Text style={{ color: Colors.textPrimary, fontSize: 11, fontWeight: "700" }}>
                    {tagFilterCount}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
          </View>

          {/* Active tag filters: tap one to remove it */}
          {tagFilterCount > 0 && (
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                gap: Spacing.sm,
                marginBottom: Layout.sectionGap,
              }}
            >
              {Object.entries(tagFilters).map(([key, choice]) => (
                <TouchableOpacity
                  key={key}
                  onPress={() =>
                    setTagFilters((f) => {
                      const next = { ...f };
                      delete next[key];
                      return next;
                    })
                  }
                  accessibilityLabel={`Remove filter ${tagFilterLabel(key, choice)}`}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    paddingLeft: 12,
                    paddingRight: 10,
                    paddingVertical: 6,
                    borderRadius: BorderRadius.pill,
                    backgroundColor: choice === "yes" ? Colors.category.teal.bg : Colors.surfaceMuted,
                  }}
                >
                  <Text
                    style={[
                      Typography.chip,
                      { color: choice === "yes" ? Colors.category.teal.text : Colors.textPrimary },
                    ]}
                  >
                    {tagFilterLabel(key, choice)}
                  </Text>
                  <X size={13} color={Colors.textSecondary} strokeWidth={2} />
                </TouchableOpacity>
              ))}
              <TouchableOpacity onPress={() => setTagFilters({})} style={{ paddingVertical: 6, paddingHorizontal: 4 }}>
                <Text style={[Typography.chip, { color: Colors.primary }]}>Clear</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Filter Chips */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ marginBottom: Layout.sectionGap }}
            contentContainerStyle={{ gap: Layout.chipGap }}
          >
            {FILTER_OPTIONS.map((filter) => (
              <TouchableOpacity
                key={filter.value}
                onPress={() => setSelectedFilter(filter.value)}
                style={{
                  paddingHorizontal: 14,
                  paddingVertical: 7,
                  borderRadius: BorderRadius.pill,
                  backgroundColor:
                    selectedFilter === filter.value
                      ? Colors.primary
                      : Colors.surfaceMuted,
                }}
              >
                <Text
                  style={[
                    Typography.chip,
                    {
                      color:
                        selectedFilter === filter.value
                          ? Colors.cardBg
                          : Colors.textSecondary,
                      fontWeight: selectedFilter === filter.value ? "500" : "400",
                    },
                  ]}
                >
                  {filter.label}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </>
      )}

      {/* Opportunities List */}
      {loading ? (
        renderLoadingSkeleton()
      ) : visibleOpportunities.length > 0 ? (
        <FlatList
          data={visibleOpportunities}
          renderItem={renderOpportunityCard}
          keyExtractor={(item) => item.id}
          scrollEnabled={false}
          contentContainerStyle={{
            gap: Layout.cardGap,
            paddingBottom: Spacing.xl,
          }}
        />
      ) : (
        renderEmptyState()
      )}

      <TagFilterSheet
        visible={showTagFilters}
        filters={tagFilters}
        countFor={(tags) => opportunities.filter((opp) => matchesFilters(opp, tags)).length}
        onApply={setTagFilters}
        onClose={() => setShowTagFilters(false)}
      />

      {dateSheetSeries && (
        <DateSelectionSheet
          visible={!!dateSheetSeries}
          seriesId={dateSheetSeries.id}
          seriesTitle={dateSheetSeries.title}
          onClose={() => setDateSheetSeries(null)}
          onSelectOccurrence={(occurrenceId) => {
            setDateSheetSeries(null);
            router.push(`/opportunity/${occurrenceId}`);
          }}
        />
      )}
    </Screen>
  );
}

// Volunteer-only route: a coordinator is sent to their dashboard instead.
export default withRoleGuard(HomeScreen, "volunteer");
