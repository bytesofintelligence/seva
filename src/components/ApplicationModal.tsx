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
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui';
import { Spacing, Colors, BorderRadius, Typography } from '@/constants/design-tokens';
import { supabase } from '@/lib/supabase';
import { haptics } from '@/lib/haptics';
import { useAuth } from '@/context/auth-context';
import { ApplicationStatus } from '@/types/status';
import { isValidPhone } from '@/lib/phone';
import { Requirement, missingRequirements } from '@/constants/requirements';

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
  const [targetVolunteers, setTargetVolunteers] = useState<number | null>(null);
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
        .select('requires_additional_info, additional_info_prompt, target_volunteers, requirements')
        .eq('id', opportunityId)
        .single();

      if (oppError) throw oppError;

      setRequiresAdditionalInfo(data?.requires_additional_info || false);
      setAdditionalInfoPrompt(data?.additional_info_prompt || '');
      setTargetVolunteers(data?.target_volunteers || null);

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
    }
  }, [visible]);

  const handlePartySize = (newSize: number) => {
    const max = targetVolunteers || 999;
    if (newSize >= 1 && newSize <= max) {
      setPartySize(newSize);
      setPartySizeInput(newSize.toString());
    }
  };

  const handlePartySizeInputChange = (text: string) => {
    setPartySizeInput(text);
    const num = parseInt(text, 10);
    if (!isNaN(num) && num >= 1) {
      const max = targetVolunteers || 999;
      if (num <= max) {
        setPartySize(num);
      }
    }
  };

  const finishEditingPartySize = () => {
    const num = parseInt(partySizeInput, 10);
    if (isNaN(num) || num < 1) {
      setPartySizeInput('1');
      setPartySize(1);
    }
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
      // Fetch opportunity details (signup_mode, target_volunteers, max_volunteers) - already fetched, but fetch again for fresh data
      const { data: opportunityData, error: oppError } = await supabase
        .from('opportunities')
        .select('signup_mode, target_volunteers, max_volunteers')
        .eq('id', opportunityId)
        .single();

      if (oppError) {
        throw oppError;
      }

      const { signup_mode, target_volunteers, max_volunteers } = opportunityData || {};

      // Determine effective cap: use max_volunteers if set, otherwise use target_volunteers (no overbooking)
      const effectiveCap = max_volunteers !== null ? max_volunteers : target_volunteers;

      // Check volunteer cap
      if (effectiveCap !== null) {
        const { data: countData, error: countError } = await supabase
          .from('opportunity_volunteer_counts')
          .select('volunteers_count')
          .eq('id', opportunityId)
          .single();

        if (countError && countError.code !== 'PGRST116') {
          throw countError;
        }

        const currentCount = countData?.volunteers_count || 0;
        const newTotal = currentCount + partySize;

        if (newTotal > effectiveCap) {
          const spotsRemaining = Math.max(0, effectiveCap - currentCount);
          setError(
            `Only ${spotsRemaining} spot${spotsRemaining === 1 ? '' : 's'} remaining for this opportunity (you're trying to register ${partySize} people).`
          );
          setState('error');
          return;
        }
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

      setApplicationStatus(savedRows[0].status as ApplicationStatus);
      setState('success');
      await haptics.success();

      // Auto-close and navigate after 2 seconds
      setTimeout(() => {
        onSuccess();
        handleClose();
      }, 2000);
    } catch (err: any) {
      console.error('Error submitting application:', err);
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
        {/* Header */}
        <View
          style={{
            paddingHorizontal: Spacing.lg,
            paddingVertical: Spacing.lg,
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
          <TouchableOpacity onPress={handleClose} disabled={state === 'loading'}>
            <ThemedText style={{ color: Colors.primary, fontSize: 16 }}>
              ✕
            </ThemedText>
          </TouchableOpacity>
        </View>

        {/* Content */}
        <ScrollView
          contentContainerStyle={{
            padding: Spacing.lg,
            gap: Spacing.lg,
          }}
        >
          {/* Form State */}
          {state === 'form' && (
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
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 22,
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
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 22,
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
                  {targetVolunteers
                    ? `1–${targetVolunteers} people available`
                    : 'Enter any number of people'}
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
                    Tell them about yourself *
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
                  backgroundColor: Colors.primary,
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
                  ? 'You\'re all set for this opportunity. Check your schedule for details.'
                  : 'The charity will review your offer soon.'}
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
                Something went wrong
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
        {state === 'form' && (
          <View
            style={{
              paddingHorizontal: Spacing.lg,
              paddingVertical: Spacing.lg,
              gap: Spacing.md,
              borderTopWidth: 1,
              borderTopColor: Colors.surfaceMuted,
            }}
          >
            <Button
              label="Offer to Help"
              onPress={handleSubmit}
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

        {state === 'error' && (
          <View
            style={{
              paddingHorizontal: Spacing.lg,
              paddingVertical: Spacing.lg,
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
