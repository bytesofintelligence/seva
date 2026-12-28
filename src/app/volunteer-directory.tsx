import { useState, useEffect, useCallback } from 'react';
import { View, FlatList, TouchableOpacity, Text, TextInput, ActivityIndicator } from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { Search, CheckCircle2 } from 'lucide-react-native';

import { Screen, Card, Button, BackButton } from '@/components/ui';
import { AvatarDisplay } from '@/components/AvatarDisplay';
import { Spacing, Colors, BorderRadius, Typography, Layout } from '@/constants/design-tokens';
import { supabase } from '@/lib/supabase';
import { withRoleGuard } from '@/components/auth/RoleGate';
import { SkillChips } from '@/components/Requirements';

interface VolunteerProfile {
  id: string;
  full_name: string | null;
  avatar_url: string | null;
  volunteer_id: string;
  bio: string | null;
  location: string | null;
  skills: string[] | null;
  custom_skills: string[] | null;
}

function VolunteerDirectoryScreen() {
  const router = useRouter();
  const [volunteers, setVolunteers] = useState<VolunteerProfile[]>([]);
  const [filteredVolunteers, setFilteredVolunteers] = useState<VolunteerProfile[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      fetchVolunteers();
    }, [])
  );

  const fetchVolunteers = async () => {
    try {
      // No spinner on reloads: the page keeps showing what it has (and
      // its scroll position) and updates in place. The first load still
      // shows the spinner, since `loading` starts true.
      setError(null);

      const { data, error: fetchError } = await supabase
        .from('profiles')
        .select('id, full_name, avatar_url, volunteer_id, bio, location, skills, custom_skills')
        .eq('role', 'volunteer')
        .order('created_at', { ascending: false });

      if (fetchError) throw fetchError;

      setVolunteers(data || []);
      setFilteredVolunteers(data || []);
    } catch (err) {
      console.error('Error fetching volunteers:', err);
      setError('Failed to load volunteers');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (searchQuery.trim() === '') {
      setFilteredVolunteers(volunteers);
    } else {
      const query = searchQuery.toLowerCase();
      const filtered = volunteers.filter((v) => {
        const matchesId = v.volunteer_id?.toLowerCase().includes(query);
        const matchesName = v.full_name?.toLowerCase().includes(query);
        const matchesLocation = v.location?.toLowerCase().includes(query);
        return matchesId || matchesName || matchesLocation;
      });
      setFilteredVolunteers(filtered);
    }
  }, [searchQuery, volunteers]);

  const renderVolunteerCard = ({ item }: { item: VolunteerProfile }) => (
    <TouchableOpacity
      onPress={() => router.push(`/volunteer/${item.id}`)}
      activeOpacity={0.7}
    >
      <Card padding="md" style={{ marginBottom: Spacing.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md }}>
          {/* Avatar */}
          <AvatarDisplay
            avatarUrl={item.avatar_url}
            fullName={item.full_name}
            size="md"
            zoomable
          />

          {/* Info */}
          <View style={{ flex: 1 }}>
            {/* Name + ID */}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginBottom: Spacing.xs }}>
              <Text style={[Typography.cardTitle, { color: Colors.textPrimary, flex: 1 }]}>
                {item.full_name || 'Unnamed'}
              </Text>
              <CheckCircle2 size={16} color={Colors.primary} strokeWidth={2} />
            </View>

            {/* Volunteer ID */}
            <Text style={[Typography.meta, { color: Colors.textTertiary, marginBottom: Spacing.sm, fontFamily: 'Courier New' }]}>
              ID: {item.volunteer_id}
            </Text>

            {/* Bio */}
            {item.bio && (
              <Text
                style={[Typography.body, { color: Colors.textSecondary, marginBottom: Spacing.sm }]}
                numberOfLines={2}
              >
                {item.bio}
              </Text>
            )}

            {/* Location */}
            {item.location && (
              <Text style={[Typography.meta, { color: Colors.textSecondary, marginBottom: Spacing.sm }]}>
                📍 {item.location}
              </Text>
            )}

            {/* Skills */}
            <SkillChips skills={item.skills} customSkills={item.custom_skills} />
          </View>
        </View>
      </Card>
    </TouchableOpacity>
  );

  const renderEmptyState = () => (
    <View
      style={{
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: Spacing.xl * 2,
      }}
    >
      <Text style={[Typography.screenTitle, { color: Colors.textPrimary, marginBottom: Spacing.md }]}>
        No volunteers found
      </Text>
      <Text
        style={{
          textAlign: 'center',
          ...Typography.body,
          color: Colors.textSecondary,
        }}
      >
        {searchQuery ? 'Try adjusting your search' : 'Volunteers will appear here'}
      </Text>
    </View>
  );

  return (
    <Screen scrollable={false} padding="lg">
      {/* Header */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          marginBottom: Spacing.lg,
          gap: Spacing.md,
        }}
      >
        <BackButton iconOnly />
        <Text style={[Typography.screenTitle, { color: Colors.textPrimary }]}>
          Volunteer Directory
        </Text>
      </View>

      {/* Search Bar */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: Colors.surfaceMuted,
          borderRadius: BorderRadius.md,
          paddingHorizontal: Spacing.md,
          marginBottom: Spacing.lg,
          height: 44,
        }}
      >
        <Search size={18} color={Colors.textTertiary} strokeWidth={1.5} />
        <TextInput
          placeholder="Search by ID, name, or location"
          placeholderTextColor={Colors.textTertiary}
          value={searchQuery}
          onChangeText={setSearchQuery}
          style={{
            flex: 1,
            marginLeft: Spacing.sm,
            ...Typography.body,
            color: Colors.textPrimary,
          }}
        />
      </View>

      {/* Content */}
      {error && (
        <Card padding="md" style={{ marginBottom: Spacing.lg }}>
          <Text style={{ color: Colors.category.coral.text, marginBottom: Spacing.md }}>
            {error}
          </Text>
          <Button label="Retry" onPress={fetchVolunteers} variant="primary" />
        </Card>
      )}

      {loading ? (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <ActivityIndicator size="large" color={Colors.primary} />
        </View>
      ) : (
        <FlatList
          data={filteredVolunteers}
          renderItem={renderVolunteerCard}
          keyExtractor={(item) => item.id}
          scrollEnabled={true}
          ListEmptyComponent={renderEmptyState()}
          contentContainerStyle={{
            flexGrow: 1,
            paddingBottom: Spacing.xl,
          }}
        />
      )}
    </Screen>
  );
}

// Coordinator-only route. RLS in Postgres is the real boundary; this stops
// the screen rendering at all for a volunteer who reaches it by deep link.
export default withRoleGuard(VolunteerDirectoryScreen, 'charity');
