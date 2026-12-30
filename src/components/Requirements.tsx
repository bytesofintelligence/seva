import { useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Check, Plus, X } from 'lucide-react-native';

import { Card } from '@/components/ui';
import { BorderRadius, Colors, Spacing, Typography } from '@/constants/design-tokens';
import {
  EXTRA_SKILLS,
  MAX_CUSTOM_LENGTH,
  REQUIREMENTS,
  Requirement,
  SKILL_OPTIONS,
  cleanCustomText,
  getRequirement,
  skillLabel as skillLabelFor,
  sortedRequirements,
} from '@/constants/requirements';

const ICON_COLOR = Colors.category.teal.text;

/** One requirement's icon, or a small text badge for ones without (18+). */
export function RequirementIcon({ requirement, size = 16 }: { requirement: Requirement; size?: number }) {
  const { Icon } = requirement;
  if (Icon) return <Icon size={size} color={ICON_COLOR} strokeWidth={1.75} />;
  return (
    <Text
      numberOfLines={1}
      allowFontScaling={false}
      style={{ fontSize: size * 0.75, fontWeight: '700', color: ICON_COLOR, lineHeight: size }}>
      {requirement.key === 'age_18' ? '18+' : requirement.label}
    </Text>
  );
}

/**
 * Compact row for cards: up to `max` icons, then "+N" for everything else
 * (remaining presets plus custom tags). The full list is on the opportunity page.
 */
export function RequirementIconsRow({
  requirements,
  customTags,
  max = 3,
}: {
  requirements: string[] | null | undefined;
  customTags?: string[] | null;
  max?: number;
}) {
  const reqs = sortedRequirements(requirements);
  const extra = Math.max(0, reqs.length - max) + (customTags?.length ?? 0);
  if (reqs.length === 0 && extra === 0) return null;

  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}
      accessibilityLabel={`Needs: ${[...reqs.map((r) => r.label), ...(customTags ?? [])].join(', ')}`}
    >
      {reqs.slice(0, max).map((r) => (
        <View
          key={r.key}
          style={{
            backgroundColor: Colors.category.teal.bg,
            borderRadius: BorderRadius.pill,
            minWidth: 26,
            height: 26,
            paddingHorizontal: 5,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <RequirementIcon requirement={r} size={15} />
        </View>
      ))}
      {extra > 0 && <Text style={[Typography.badge, { color: Colors.textSecondary }]}>+{extra}</Text>}
    </View>
  );
}

/** Opportunity page section: every requirement as a sentence, then custom tags. */
export function WhatToKnow({
  requirements,
  customTags,
}: {
  requirements: string[] | null | undefined;
  customTags?: string[] | null;
}) {
  const reqs = sortedRequirements(requirements);
  const tags = customTags ?? [];
  if (reqs.length === 0 && tags.length === 0) return null;

  return (
    <Card shadow="sm" padding="lg">
      <Text style={{ color: Colors.textSecondary, fontSize: 12, fontWeight: '600', marginBottom: Spacing.md }}>
        WHAT TO KNOW
      </Text>
      <View style={{ gap: Spacing.md }}>
        {reqs.map((r) => (
          <View key={r.key} style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md }}>
            <View style={{ width: 28, alignItems: 'center' }}>
              <RequirementIcon requirement={r} size={18} />
            </View>
            <Text style={[Typography.body, { color: Colors.textPrimary, flex: 1 }]}>{r.sentence}</Text>
          </View>
        ))}
      </View>
      {tags.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: reqs.length ? Spacing.md : 0 }}>
          {tags.map((t) => (
            <Chip key={t} label={t} />
          ))}
        </View>
      )}
    </Card>
  );
}

function Chip({ label, onRemove }: { label: string; onRemove?: () => void }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        backgroundColor: Colors.surfaceMuted,
        borderRadius: BorderRadius.pill,
        paddingHorizontal: Spacing.md,
        paddingVertical: 6,
      }}
    >
      <Text style={[Typography.badge, { color: Colors.textPrimary }]}>{label}</Text>
      {onRemove && (
        <TouchableOpacity onPress={onRemove} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityLabel={`Remove ${label}`}>
          <X size={14} color={Colors.textSecondary} />
        </TouchableOpacity>
      )}
    </View>
  );
}

/** Free-text list with an "add" box: custom tags or custom skills. */
export function CustomTextList({
  values,
  onChange,
  max,
  placeholder,
  disabled,
}: {
  values: string[];
  onChange: (next: string[]) => void;
  max: number;
  placeholder: string;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState('');
  const full = values.length >= max;

  const add = () => {
    const text = cleanCustomText(draft);
    if (!text || full) return;
    if (!values.some((v) => v.toLowerCase() === text.toLowerCase())) onChange([...values, text]);
    setDraft('');
  };

  return (
    <View style={{ gap: Spacing.sm }}>
      {values.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
          {values.map((v) => (
            <Chip key={v} label={v} onRemove={disabled ? undefined : () => onChange(values.filter((x) => x !== v))} />
          ))}
        </View>
      )}
      {!full && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={add}
            placeholder={placeholder}
            placeholderTextColor={Colors.textTertiary}
            maxLength={MAX_CUSTOM_LENGTH}
            returnKeyType="done"
            editable={!disabled}
            style={{
              flex: 1,
              backgroundColor: Colors.surfaceMuted,
              borderRadius: BorderRadius.md,
              paddingHorizontal: Spacing.md,
              paddingVertical: 10,
              color: Colors.textPrimary,
              fontSize: 14,
            }}
          />
          <TouchableOpacity
            onPress={add}
            disabled={disabled || !draft.trim()}
            accessibilityLabel="Add"
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: draft.trim() ? Colors.primary : Colors.border,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Plus size={20} color={Colors.onPrimary} strokeWidth={2.25} />
          </TouchableOpacity>
        </View>
      )}
      <Text style={{ fontSize: 12, color: Colors.textTertiary }}>
        {values.length} of {max} added
      </Text>
    </View>
  );
}

/** Charity form: "What does this need?" tick-boxes plus custom tags. */
export function RequirementsPicker({
  selected,
  onChangeSelected,
  customTags,
  onChangeCustomTags,
  maxCustom,
  disabled,
}: {
  selected: string[];
  onChangeSelected: (next: string[]) => void;
  customTags: string[];
  onChangeCustomTags: (next: string[]) => void;
  maxCustom: number;
  disabled?: boolean;
}) {
  const toggle = (key: string) =>
    onChangeSelected(selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key]);

  return (
    <View>
      <Text style={{ color: Colors.textPrimary, fontSize: 14, fontWeight: '600', marginBottom: Spacing.xs }}>
        What does this need? (optional)
      </Text>
      <Text style={{ color: Colors.textSecondary, fontSize: 13, marginBottom: Spacing.md }}>
        Volunteers see these as icons on the card and in full on the opportunity page.
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm }}>
        {REQUIREMENTS.map((r) => {
          const on = selected.includes(r.key);
          return (
            <TouchableOpacity
              key={r.key}
              onPress={() => toggle(r.key)}
              disabled={disabled}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                paddingHorizontal: Spacing.md,
                paddingVertical: 8,
                borderRadius: BorderRadius.pill,
                borderWidth: 1,
                borderColor: on ? Colors.primary : Colors.border,
                backgroundColor: on ? Colors.category.teal.bg : Colors.cardBg,
              }}
            >
              {on ? <Check size={14} color={Colors.primary} strokeWidth={2.5} /> : <RequirementIcon requirement={r} size={14} />}
              <Text style={{ fontSize: 13, color: on ? Colors.primary : Colors.textPrimary, fontWeight: on ? '600' : '400' }}>
                {r.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={{ color: Colors.textPrimary, fontSize: 13, fontWeight: '500', marginTop: Spacing.lg, marginBottom: Spacing.sm }}>
        Anything else?
      </Text>
      <CustomTextList
        values={customTags}
        onChange={onChangeCustomTags}
        max={maxCustom}
        placeholder="e.g. Bring gloves"
        disabled={disabled}
      />
    </View>
  );
}

/** Volunteer form: skill toggles plus their own custom skills. */
export function SkillsPicker({
  skills,
  onChangeSkills,
  customSkills,
  onChangeCustomSkills,
  maxCustom,
}: {
  skills: string[];
  onChangeSkills: (next: string[]) => void;
  customSkills: string[];
  onChangeCustomSkills: (next: string[]) => void;
  maxCustom: number;
}) {
  return (
    <View>
      <View style={{ gap: Spacing.xs }}>
        {SKILL_OPTIONS.map((s) => {
          const on = skills.includes(s.key);
          return (
            <TouchableOpacity
              key={s.key}
              onPress={() => onChangeSkills(on ? skills.filter((k) => k !== s.key) : [...skills, s.key])}
              accessibilityRole="switch"
              accessibilityState={{ checked: on }}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: Spacing.sm, gap: Spacing.md }}
            >
              <Text style={{ color: Colors.textPrimary, fontSize: 15, flex: 1 }}>{s.skillLabel}</Text>
              <View
                style={{
                  width: 50,
                  height: 28,
                  borderRadius: 14,
                  backgroundColor: on ? Colors.primary : Colors.border,
                  justifyContent: 'center',
                  paddingHorizontal: 2,
                }}
              >
                <View
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 12,
                    backgroundColor: Colors.cardBg,
                    marginLeft: on ? 22 : 0,
                  }}
                />
              </View>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={{ color: Colors.textPrimary, fontSize: 13, fontWeight: '500', marginTop: Spacing.lg, marginBottom: Spacing.sm }}>
        Other skills
      </Text>
      <CustomTextList
        values={customSkills}
        onChange={onChangeCustomSkills}
        max={maxCustom}
        placeholder="e.g. Video editing, baking"
      />
    </View>
  );
}

/**
 * Applications list: how an applicant lines up with this opportunity. Shows
 * the opportunity's skill-type requirements with a tick or "not on profile";
 * with none, the applicant's first few skills. Everything else is "+N more".
 */
export function ApplicantSkills({
  requirements,
  skills,
  customSkills,
  onPressMore,
}: {
  requirements: string[] | null | undefined;
  skills: string[] | null | undefined;
  customSkills: string[] | null | undefined;
  onPressMore?: () => void;
}) {
  const have = new Set(skills ?? []);
  const needed = sortedRequirements(requirements).filter((r) => r.skillLabel);
  const neededKeys = new Set(needed.map((r) => r.key));

  const otherLabels = [
    ...(skills ?? []).filter((k) => !neededKeys.has(k)).map((k) => skillLabelFor(k)).filter((l): l is string => !!l),
    ...(customSkills ?? []),
  ];
  const shownOthers = needed.length === 0 ? otherLabels.slice(0, 3) : [];
  const moreCount = otherLabels.length - shownOthers.length;

  if (needed.length === 0 && otherLabels.length === 0) return null;

  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.xs, marginTop: Spacing.sm }}>
      {needed.map((r) => {
        const ok = have.has(r.key);
        return (
          <View
            key={r.key}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 4,
              paddingHorizontal: Spacing.sm,
              paddingVertical: 4,
              borderRadius: BorderRadius.pill,
              backgroundColor: ok ? Colors.category.teal.bg : Colors.surfaceMuted,
            }}
          >
            <RequirementIcon requirement={r} size={13} />
            <Text style={{ fontSize: 11, fontWeight: '600', color: ok ? Colors.category.teal.text : Colors.textSecondary }}>
              {r.label} {ok ? '✓' : '· not on profile'}
            </Text>
          </View>
        );
      })}
      {shownOthers.map((label) => (
        <View key={label} style={{ paddingHorizontal: Spacing.sm, paddingVertical: 4, borderRadius: BorderRadius.pill, backgroundColor: Colors.surfaceMuted }}>
          <Text style={{ fontSize: 11, fontWeight: '600', color: Colors.textPrimary }}>{label}</Text>
        </View>
      ))}
      {moreCount > 0 && (
        <TouchableOpacity onPress={onPressMore} disabled={!onPressMore} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
          <Text style={{ fontSize: 11, fontWeight: '600', color: Colors.primary }}>
            +{moreCount} more skill{moreCount === 1 ? '' : 's'} ›
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

function presetSkills(skills: string[] | null | undefined) {
  const have = new Set(skills ?? []);
  return SKILL_OPTIONS.filter((s) => have.has(s.key));
}

function SkillIcon({ skillKey, size }: { skillKey: string; size: number }) {
  const req = getRequirement(skillKey);
  if (req) return <RequirementIcon requirement={req} size={size} />;
  const extra = EXTRA_SKILLS.find((s) => s.key === skillKey);
  return extra ? <extra.Icon size={size} color={ICON_COLOR} strokeWidth={1.75} /> : null;
}

/** Volunteer profile: every skill, presets with icons then their own ones. */
export function SkillsSection({
  skills,
  customSkills,
}: {
  skills: string[] | null | undefined;
  customSkills: string[] | null | undefined;
}) {
  const presets = presetSkills(skills);
  const custom = customSkills ?? [];
  if (presets.length === 0 && custom.length === 0) return null;

  return (
    <Card shadow="sm" padding="lg" style={{ marginBottom: Spacing.lg }}>
      <Text style={{ color: Colors.textSecondary, fontSize: 12, fontWeight: '600', marginBottom: Spacing.md }}>SKILLS</Text>
      <View style={{ gap: Spacing.md }}>
        {presets.map((s) => (
          <View key={s.key} style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.md }}>
            <View style={{ width: 28, alignItems: 'center' }}>
              <SkillIcon skillKey={s.key} size={18} />
            </View>
            <Text style={[Typography.body, { color: Colors.textPrimary, flex: 1 }]}>{s.label}</Text>
          </View>
        ))}
      </View>
      {custom.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: presets.length ? Spacing.md : 0 }}>
          {custom.map((c) => (
            <Chip key={c} label={c} />
          ))}
        </View>
      )}
    </Card>
  );
}

/** Directory card: first few skills as small chips, "+N" for the rest. */
export function SkillChips({
  skills,
  customSkills,
  max = 3,
}: {
  skills: string[] | null | undefined;
  customSkills: string[] | null | undefined;
  max?: number;
}) {
  const labels = [...presetSkills(skills).map((s) => s.label), ...(customSkills ?? [])];
  if (labels.length === 0) return null;
  const more = labels.length - max;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.xs }}>
      {labels.slice(0, max).map((l) => (
        <View key={l} style={{ backgroundColor: Colors.category.teal.bg, paddingHorizontal: Spacing.sm, paddingVertical: 2, borderRadius: BorderRadius.sm }}>
          <Text style={[Typography.badge, { color: Colors.category.teal.text }]}>{l}</Text>
        </View>
      ))}
      {more > 0 && <Text style={[Typography.badge, { color: Colors.textSecondary }]}>+{more}</Text>}
    </View>
  );
}
