import { useState, useEffect } from 'react';
import {
  Modal,
  View,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ThemedText } from '@/components/themed-text';
import { Button, CloseButton } from '@/components/ui';
import { Spacing, Colors, BorderRadius, Typography } from '@/constants/design-tokens';
import { supabase } from '@/lib/supabase';
import { haptics } from '@/lib/haptics';
import { useAuth } from '@/context/auth-context';
import { ApplicationStatus } from '@/types/status';
import { isValidPhone } from '@/lib/phone';
import { addOpportunityToCalendar } from '@/lib/calendar';
import { Requirement, missingRequirements } from '@/constants/requirements';
import {
  CapacityRow,
  MAX_GROUP_SIZE,
  capacityLimit,
  groupSizeHint,
  maxGroupSize,
  volunteerAvailability,
} from '@/lib/capacity';

const CAPACITY_COLUMNS = 'target_volunteers, max_volunteers, allow_overflow, signups_paused, status, starts_at';

/** Fresh numbers: the biggest group allowed now, or why sign-ups are closed. */
async function loadRoom(opportunityId: string) {
  const [{ data: opp }, { data: countData }] = await Promise.all([
    supabase.from('opportunities').select(CAPACITY_COLUMNS).eq('id', opportunityId).single(),
    supabase.from('opportunity_volunteer_counts').select('volunteers_count').eq('id', opportunityId).maybeSingle(),
  ]);
  if (!opp) return null;
  const row = opp as CapacityRow;
  const count = countData?.volunteers_count ?? 0;
  const availability = volunteerAvailability(row, count);
  return {
    // A withdrawn sign-up holds no place, so a re-apply starts from zero too.
    maxGroup: maxGroupSize(row, count, 0),
    limited: capacityLimit(row) !== null,
    closedMessage: availability.state === 'open' ? null : availability.message,
    closedTitle: availability.state === 'open' ? null : availability.label,
  };
}

interface ApplicationModalProps {
  visible: boolean;
  opportunityId: string;
  opportunityTitle: string;
  onClose: () => void;
  onSuccess: () => void;
}

type ModalState = 'form' | 'loading' | 'success' | 'error';

export function ApplicationModal({
  visible,
  opportunityId,
  opportunityTitle,
  onClose,
  onSuccess,
}: ApplicationModalProps) {
  // Keeps the header and buttons clear of the notch and home bar.
  const insets = useSafeAreaInsets();
  const { session } = useAuth();
  const [additionalInfo, setAdditionalInfo] = useState('');
  const [partySize, setPartySize] = useState(1);
  const [partySizeInput, setPartySizeInput] = useState('1');
  const [state, setState] = useState<ModalState>('form');
  const [error, setError] = useState<string | null>(null);
  const [requiresAdditionalInfo, setRequiresAdditionalInfo] = useState(false);
  const [additionalInfoPrompt, setAdditionalInfoPrompt] = useState('');
  const [loadingOpportunity, setLoadingOpportunity] = useState(true);
  const [applicationStatus, setApplicationStatus] = useState<ApplicationStatus | null>(null);
  // Biggest group this sign-up can be right now (places left, at most 20),
  // and whether that comes from a real limit (vs. the 20-per-sign-up cap).
  const [maxGroup, setMaxGroup] = useState(MAX_GROUP_SIZE);
  const [limited, setLimited] = useState(false);
  // Set when the session is full / paused / over: the form isn't shown.
  const [closed, setClosed] = useState<{ title: string; message: string } | null>(null);
  const [errorTitle, setErrorTitle] = useState('Something went wrong');
  const [editingPartySize, setEditingPartySize] = useState(false);
  // Charities need a way to reach volunteers on the day. Older accounts (and
  // anyone who skipped onboarding) may have no phone yet, so ask for it here.
  const [needsPhone, setNeedsPhone] = useState(false);
  const [phone, setPhone] = useState('');
  // Requirements the volunteer's profile doesn't list. Shown as a gentle
  // note only; anyone can still apply.
  const [notOnProfile, setNotOnProfile] = useState<Requirement[]>([]);

  // Fetch opportunity details when modal opens
  useEffect(() => {
    if (visible) {
      fetchOpportunityDetails();
    }
  }, [visible, opportunityId]);

  const fetchOpportunityDetails = async () => {
    try {
      const { data, error: oppError } = await supabase
        .from('opportunities')
        .select('requires_additional_info, additional_info_prompt, requirements')
        .eq('id', opportunityId)
        .single();

      if (oppError) throw oppError;

      setRequiresAdditionalInfo(data?.requires_additional_info || false);
      setAdditionalInfoPrompt(data?.additional_info_prompt || '');
      await refreshRoom();

      if (session?.user.id) {
        const { data: profileData } = await supabase
          .from('profiles')
          .select('phone, skills')
          .eq('id', session.user.id)
          .single();
        setNeedsPhone(!profileData?.phone?.trim());
        setNotOnProfile(missingRequirements(data?.requirements, profileData?.skills));
      }
    } catch (err) {
      console.error('Error fetching opportunity details:', err);
    } finally {
      setLoadingOpportunity(false);
    }
  };

  const refreshRoom = async () => {
    const room = await loadRoom(opportunityId);
    if (!room) return;
    setMaxGroup(room.maxGroup);
    setLimited(room.limited);
    setClosed(room.closedMessage ? { title: room.closedTitle ?? 'Not available', message: room.closedMessage } : null);
    // Keep the chosen group within what's left.
    setPartySize((size) => {
      const clamped = Math.max(1, Math.min(size, room.maxGroup || 1));
      setPartySizeInput(String(clamped));
      return clamped;
    });
  };

  // Reset form state when modal closes
  useEffect(() => {
    if (!visible) {
      setAdditionalInfo('');
      setPartySize(1);
      setPartySizeInput('1');
      setState('form');
      setError(null);
      setLoadingOpportunity(true);
      setApplicationStatus(null);
      setEditingPartySize(false);
      setNeedsPhone(false);
      setPhone('');
      setNotOnProfile([]);
      setMaxGroup(MAX_GROUP_SIZE);
      setLimited(false);
      setClosed(null);
      setErrorTitle('Something went wrong');
    }
  }, [visible]);

  const handlePartySize = (newSize: number) => {
    if (newSize >= 1 && newSize <= maxGroup) {
      setPartySize(newSize);
      setPartySizeInput(newSize.toString());
    }
  };

  const handlePartySizeInputChange = (text: string) => {
    setPartySizeInput(text);
    const num = parseInt(text, 10);
    if (!isNaN(num) && num >= 1) {
      setPartySize(Math.min(num, maxGroup));
    }
  };

  // Typed numbers are pulled back into 1..maxGroup when the box closes.
  const finishEditingPartySize = () => {
    const num = parseInt(partySizeInput, 10);
    const clamped = isNaN(num) || num < 1 ? 1 : Math.min(num, maxGroup);
    setPartySizeInput(String(clamped));
    setPartySize(clamped);
    setEditingPartySize(false);
  };

  const handleSubmit = async () => {
    if (!session?.user.id) {
      setError('You must be logged in to offer to help');
      setState('error');
      return;
    }

    if (requiresAdditionalInfo && !additionalInfo.trim()) {
      setError('Please answer the additional information question');
      setState('error');
      return;
    }

    if (needsPhone && !isValidPhone(phone)) {
      setError('Please enter a valid phone number so the charity can reach you');
      setState('error');
      return;
    }

    setState('loading');
    setError(null);

    try {
      if (needsPhone) {
        const { error: phoneError } = await supabase
          .from('profiles')
          .update({ phone: phone.trim() })
          .eq('id', session.user.id);
        if (phoneError) throw phoneError;
        setNeedsPhone(false);
      }

      // Check if user has already applied to this opportunity
      const { data: existingApp, error: checkError } = await supabase
        .from('applications')
        .select('status, id')
        .eq('volunteer_id', session.user.id)
        .eq('opportunity_id', opportunityId);

      // If they already have an application, check if they can re-apply
      let existingAppId: string | null = null;
      if (existingApp && existingApp.length > 0) {
        const appStatus = existingApp[0].status;
        existingAppId = existingApp[0].id;

        // Only allow re-applying if they previously withdrew (cancelled status)
        // Block if: rejected, confirmed, approved, in_progress, or completed
        if (appStatus !== 'cancelled') {
          setError(`You've already applied to this opportunity (status: ${appStatus})`);
          setState('error');
          await haptics.warning();
          return;
        }
      }

      if (checkError) {
        throw checkError;
      }
      const { data: opportunityData, error: oppError } = await supabase
        .from('opportunities')
        .select('signup_mode')
        .eq('id', opportunityId)
        .single();

      if (oppError) {
        throw oppError;
      }

      const { signup_mode } = opportunityData || {};

      // Fresh check of the room left, for a friendly answer before saving.
      // The database (036) has the final say either way.
      const room = await loadRoom(opportunityId);
      if (room?.closedMessage) {
        setClosed({ title: room.closedTitle ?? 'Not available', message: room.closedMessage });
        setState('form');
        await haptics.warning();
        return;
      }
      if (room && partySize > room.maxGroup) {
        setMaxGroup(room.maxGroup);
        setLimited(room.limited);
        setPartySize(room.maxGroup);
        setPartySizeInput(String(room.maxGroup));
        setErrorTitle('Not quite enough room');
        setError(
          `Some spots have just been taken. ${groupSizeHint(room.maxGroup, room.limited) ?? ''} We've set your group to ${room.maxGroup}; tap Try Again to offer that.`
        );
        setState('error');
        await haptics.warning();
        return;
      }

      // Determine status based on signup_mode
      const applicationStatus: ApplicationStatus = signup_mode === 'auto_confirm' ? 'confirmed' : 'pending';

      // The database has the final say on both status and capacity (migration
      // 029): the checks above are a fast first answer, not the authority. So
      // read back the status it actually stored rather than assuming ours.
      let savedRows: { status: string }[] | null = null;

      // If they're re-applying after withdrawal, update the cancelled application
      // Otherwise, insert a new application
      if (existingAppId) {
        // Re-applying after withdrawal - update the cancelled application
        const { data, error: updateError } = await supabase
          .from('applications')
          .update({
            additional_info: requiresAdditionalInfo ? additionalInfo.trim() : null,
            party_size: partySize,
            status: applicationStatus,
          })
          .eq('id', existingAppId)
          .select('status');

        if (updateError) {
          throw updateError;
        }
        savedRows = data;
      } else {
        // New application - insert into database
        // RLS policy ensures volunteer_id = auth.uid()
        const { data, error: insertError } = await supabase
          .from('applications')
          .insert({
            volunteer_id: session.user.id,
            opportunity_id: opportunityId,
            additional_info: requiresAdditionalInfo ? additionalInfo.trim() : null,
            party_size: partySize,
            status: applicationStatus,
          })
          .select('status');

        if (insertError) {
          throw insertError;
        }
        savedRows = data;
      }

      // An update that RLS filters out is not an error, just zero rows.
      if (!savedRows || savedRows.length === 0) {
        throw new Error('Your sign-up could not be saved. Please try again.');
      }

      const savedStatus = savedRows[0].status as ApplicationStatus;
      setApplicationStatus(savedStatus);
      setState('success');
      await haptics.success();

      // Confirmed straight away: stay open so they can add it to their
      // calendar, then tap Done. Pending: close and go to Schedule.
      if (savedStatus !== 'confirmed') {
        setTimeout(() => {
          onSuccess();
          handleClose();
        }, 2000);
      }
    } catch (err: any) {
      console.error('Error submitting application:', err);
      // P0001 = capacity / pause rules in the database (029, 036); their
      // messages are written for volunteers. Refresh the numbers for a retry.
      if (err?.code === 'P0001') {
        setErrorTitle(String(err?.message).includes('paused') ? 'Sign-ups paused' : 'Not quite enough room');
        refreshRoom();
      }
      // 23505 = the one-sign-up-per-opportunity unique index (a double submit).
      setError(
        err?.code === '23505'
          ? "You've already signed up for this opportunity."
          : err?.message || 'Failed to submit application'
      );
      setState('error');
    }
  };

  const handleClose = () => {
    setAdditionalInfo('');
    setPartySize(1);
    setError(null);
    setState('form');
    onClose();
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      onRequestClose={handleClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1, backgroundColor: Colors.cardBg }}
      >
        {/* Header: clear of the iPhone's notch / Dynamic Island */}
        <View
          style={{
            paddingHorizontal: Spacing.lg,
            paddingTop: insets.top + Spacing.md,
            paddingBottom: Spacing.lg,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottomWidth: 1,
            borderBottomColor: Colors.surfaceMuted,
          }}
        >
          <ThemedText type="h3" style={{ color: Colors.textPrimary, flex: 1 }}>
            Offer to Help
          </ThemedText>
          <CloseButton onPress={handleClose} disabled={state === 'loading'} />
        </View>

        {/* Content */}
        <ScrollView
          contentContainerStyle={{
            padding: Spacing.lg,
            gap: Spacing.lg,
          }}
        >
          {state === 'form' && loadingOpportunity && (
            <View style={{ paddingVertical: Spacing.xxl, alignItems: 'center' }}>
              <ActivityIndicator size="large" color={Colors.primary} />
            </View>
          )}

          {/* Full, paused or over: explain instead of showing the form */}
          {state === 'form' && !loadingOpportunity && closed && (
            <View style={{ alignItems: 'center', paddingVertical: Spacing.xl, gap: Spacing.md }}>
              <ThemedText type="h2" style={{ textAlign: 'center', color: Colors.textPrimary }}>
                {closed.title}
              </ThemedText>
              <ThemedText style={{ textAlign: 'center', color: Colors.textSecondary, fontSize: 14 }}>
                {closed.message}
              </ThemedText>
            </View>
          )}

          {/* Form State */}
          {state === 'form' && !loadingOpportunity && !closed && (
            <>
              <View>
                <ThemedText style={{ color: Colors.textSecondary, marginBottom: Spacing.md }}>
                  Applying to:
                </ThemedText>
                <ThemedText
                  type="h3"
                  style={{
                    color: Colors.textPrimary,
                  }}
                >
                  {opportunityTitle}
                </ThemedText>
              </View>

              {/* Party Size Stepper */}
              <View
                style={{
                  backgroundColor: Colors.surfaceMuted,
                  padding: Spacing.lg,
                  borderRadius: BorderRadius.md,
                }}
              >
                <ThemedText
                  style={{
                    color: Colors.textPrimary,
                    fontSize: 14,
                    fontWeight: '600',
                    marginBottom: Spacing.md,
                    textAlign: 'center',
                  }}
                >
                  How many of you are coming?
                </ThemedText>

                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: Spacing.lg,
                  }}
                >
                  <TouchableOpacity
                    onPress={() => handlePartySize(partySize - 1)}
                    disabled={partySize <= 1}
                    accessibilityLabel="One fewer person"
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 22,
                      opacity: partySize <= 1 ? 0.35 : 1,
                      backgroundColor: Colors.primary,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <ThemedText
                      style={{
                        color: Colors.cardBg,
                        fontSize: 20,
                        fontWeight: '700',
                      }}
                    >
                      −
                    </ThemedText>
                  </TouchableOpacity>

                  {editingPartySize ? (
                    <TextInput
                      style={{
                        color: Colors.textPrimary,
                        fontSize: 28,
                        fontWeight: '700',
                        minWidth: 80,
                        textAlign: 'center',
                        borderWidth: 2,
                        borderColor: Colors.primary,
                        borderRadius: BorderRadius.md,
                        paddingVertical: Spacing.sm,
                        paddingHorizontal: Spacing.md,
                        backgroundColor: Colors.cardBg,
                      }}
                      value={partySizeInput}
                      onChangeText={handlePartySizeInputChange}
                      onBlur={finishEditingPartySize}
                      keyboardType="number-pad"
                      autoFocus
                    />
                  ) : (
                    <TouchableOpacity
                      onPress={() => setEditingPartySize(true)}
                      style={{
                        minWidth: 80,
                        paddingVertical: Spacing.sm,
                        paddingHorizontal: Spacing.md,
                      }}
                    >
                      <ThemedText
                        style={{
                          color: Colors.textPrimary,
                          fontSize: 28,
                          fontWeight: '700',
                          textAlign: 'center',
                        }}
                      >
                        {partySize}
                      </ThemedText>
                    </TouchableOpacity>
                  )}

                  <TouchableOpacity
                    onPress={() => handlePartySize(partySize + 1)}
                    disabled={partySize >= maxGroup}
                    accessibilityLabel="One more person"
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 22,
                      opacity: partySize >= maxGroup ? 0.35 : 1,
                      backgroundColor: Colors.primary,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <ThemedText
                      style={{
                        color: Colors.cardBg,
                        fontSize: 20,
                        fontWeight: '700',
                      }}
                    >
                      +
                    </ThemedText>
                  </TouchableOpacity>
                </View>

                <ThemedText
                  style={{
                    color: Colors.textSecondary,
                    fontSize: 12,
                    marginTop: Spacing.md,
                    textAlign: 'center',
                  }}
                >
                  {groupSizeHint(maxGroup, limited)}
                </ThemedText>
              </View>

              {notOnProfile.length > 0 && (
                <ThemedText style={{ color: Colors.textSecondary, fontSize: 13, lineHeight: 18 }}>
                  {`This one asks for ${joinLabels(notOnProfile.map((r) => r.label))}, which ${notOnProfile.length === 1 ? "isn't" : "aren't"} on your profile yet. You're still very welcome to offer to help.`}
                </ThemedText>
              )}

              {needsPhone && (
                <View>
                  <ThemedText
                    style={{
                      color: Colors.textPrimary,
                      fontSize: 14,
                      fontWeight: '600',
                      marginBottom: Spacing.xs,
                    }}
                  >
                    Your phone number *
                  </ThemedText>
                  <ThemedText
                    style={{
                      color: Colors.textSecondary,
                      fontSize: 13,
                      marginBottom: Spacing.md,
                    }}
                  >
                    So the charity can reach you on the day. It will also be saved to your profile.
                  </ThemedText>
                  <TextInput
                    style={{
                      borderWidth: 1,
                      borderColor: Colors.border,
                      borderRadius: BorderRadius.md,
                      padding: Spacing.md,
                      color: Colors.textPrimary,
                      fontSize: 16,
                    }}
                    placeholder="e.g. 07700 900123"
                    placeholderTextColor={Colors.textSecondary}
                    value={phone}
                    onChangeText={setPhone}
                    keyboardType="phone-pad"
                    autoComplete="tel"
                    textContentType="telephoneNumber"
                  />
                </View>
              )}

              {requiresAdditionalInfo && (
                <View>
                  <ThemedText
                    style={{
                      color: Colors.textPrimary,
                      fontSize: 14,
                      fontWeight: '600',
                      marginBottom: Spacing.md,
                    }}
                  >
                    Additional information required *
                  </ThemedText>
                  {additionalInfoPrompt && (
                    <ThemedText
                      style={{
                        color: Colors.textSecondary,
                        fontSize: 13,
                        marginBottom: Spacing.md,
                        fontStyle: 'italic',
                      }}
                    >
                      {additionalInfoPrompt}
                    </ThemedText>
                  )}

                  <TextInput
                    style={{
                      borderWidth: 1,
                      borderColor: Colors.border,
                      borderRadius: BorderRadius.md,
                      padding: Spacing.md,
                      minHeight: 160,
                      maxHeight: 240,
                      color: Colors.textPrimary,
                      fontSize: 14,
                      textAlignVertical: 'top',
                    }}
                    placeholder="Write your response..."
                    placeholderTextColor={Colors.border}
                    value={additionalInfo}
                    onChangeText={setAdditionalInfo}
                    multiline
                    editable={state === 'form'}
                  />
                </View>
              )}

              {error && (
                <View
                  style={{
                    backgroundColor: Colors.category.coral.text,
                    padding: Spacing.md,
                    borderRadius: BorderRadius.md,
                  }}
                >
                  <ThemedText style={{ color: Colors.cardBg }}>
                    {error}
                  </ThemedText>
                </View>
              )}
            </>
          )}

          {/* Loading State */}
          {state === 'loading' && (
            <View
              style={{
                alignItems: 'center',
                justifyContent: 'center',
                paddingVertical: Spacing.xxl,
                gap: Spacing.md,
              }}
            >
              <ActivityIndicator size="large" color={Colors.primary} />
              <ThemedText style={{ color: Colors.textSecondary }}>
                Submitting your offer...
              </ThemedText>
            </View>
          )}

          {/* Success State */}
          {state === 'success' && (
            <View
              style={{
                alignItems: 'center',
                justifyContent: 'center',
                paddingVertical: Spacing.xxl,
                gap: Spacing.md,
              }}
            >
              <View
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: 32,
                  // Brand marigold with a teal tick for the "you're in" moment.
                  backgroundColor: Colors.accent,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <ThemedText
                  style={{
                    fontSize: 32,
                    lineHeight: 38,
                    fontWeight: '700',
                    color: Colors.primary,
                  }}
                >
                  ✓
                </ThemedText>
              </View>
              <ThemedText
                type="h2"
                style={{
                  textAlign: 'center',
                  color: Colors.textPrimary,
                }}
              >
                {applicationStatus === 'confirmed' ? 'You\'re confirmed!' : 'Thank you for offering!'}
              </ThemedText>
              <ThemedText
                style={{
                  textAlign: 'center',
                  color: Colors.textSecondary,
                  fontSize: 14,
                }}
              >
                {applicationStatus === 'confirmed'
                  ? 'You\'re all set. Add it to your calendar so you don\'t forget.'
                  : 'The charity will review your offer soon. Once you\'re confirmed you can add it to your calendar from Schedule.'}
              </ThemedText>
            </View>
          )}

          {/* Error State */}
          {state === 'error' && (
            <View
              style={{
                alignItems: 'center',
                justifyContent: 'center',
                paddingVertical: Spacing.xl,
                gap: Spacing.md,
              }}
            >
              <View
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: 32,
                  backgroundColor: Colors.category.coral.text,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <ThemedText
                  style={{
                    fontSize: 32,
                    color: Colors.cardBg,
                  }}
                >
                  !
                </ThemedText>
              </View>
              <ThemedText
                type="h2"
                style={{
                  textAlign: 'center',
                  color: Colors.textPrimary,
                }}
              >
                {errorTitle}
              </ThemedText>
              <ThemedText
                style={{
                  textAlign: 'center',
                  color: Colors.textSecondary,
                  fontSize: 14,
                }}
              >
                {error || 'Failed to submit application'}
              </ThemedText>
            </View>
          )}
        </ScrollView>

        {/* Footer Buttons */}
        {state === 'form' && closed && (
          <View
            style={{
              paddingHorizontal: Spacing.lg,
              paddingTop: Spacing.lg,
              paddingBottom: insets.bottom + Spacing.lg,
              borderTopWidth: 1,
              borderTopColor: Colors.surfaceMuted,
            }}
          >
            <Button label="Close" onPress={handleClose} variant="primary" size="lg" />
          </View>
        )}

        {state === 'form' && !closed && (
          <View
            style={{
              paddingHorizontal: Spacing.lg,
              paddingTop: Spacing.lg,
              paddingBottom: insets.bottom + Spacing.lg,
              gap: Spacing.md,
              borderTopWidth: 1,
              borderTopColor: Colors.surfaceMuted,
            }}
          >
            <Button
              label="Offer to Help"
              onPress={handleSubmit}
              disabled={loadingOpportunity}
              variant="primary"
              size="lg"
            />
            <Button
              label="Cancel"
              onPress={handleClose}
              variant="ghost"
              size="lg"
            />
          </View>
        )}

        {state === 'success' && applicationStatus === 'confirmed' && (
          <View
            style={{
              paddingHorizontal: Spacing.lg,
              paddingTop: Spacing.lg,
              paddingBottom: insets.bottom + Spacing.lg,
              gap: Spacing.md,
              borderTopWidth: 1,
              borderTopColor: Colors.surfaceMuted,
            }}
          >
            <Button
              label="📅 Add to calendar"
              onPress={() => addOpportunityToCalendar(opportunityId, partySize)}
              variant="primary"
              size="lg"
            />
            <Button
              label="Done"
              onPress={() => {
                onSuccess();
                handleClose();
              }}
              variant="ghost"
              size="lg"
            />
          </View>
        )}

        {state === 'error' && (
          <View
            style={{
              paddingHorizontal: Spacing.lg,
              paddingTop: Spacing.lg,
              paddingBottom: insets.bottom + Spacing.lg,
              gap: Spacing.md,
              borderTopWidth: 1,
              borderTopColor: Colors.surfaceMuted,
            }}
          >
            <Button
              label="Try Again"
              onPress={() => setState('form')}
              variant="primary"
              size="lg"
            />
            <Button
              label="Cancel"
              onPress={handleClose}
              variant="ghost"
              size="lg"
            />
          </View>
        )}
      </KeyboardAvoidingView>
    </Modal>
  );
}

// "a", "a and b", "a, b and c"
function joinLabels(items: string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}
