import type { ComponentType } from 'react';
import {
  Accessibility,
  Car,
  ChefHat,
  CloudSun,
  Dumbbell,
  FileCheck,
  Footprints,
  HeartPulse,
  Languages,
  Sandwich,
  Truck,
  Users,
} from 'lucide-react-native';

type IconComponent = ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;

/**
 * One shared list for both sides of the app: what a charity says an
 * opportunity NEEDS (opportunities.requirements) and what a volunteer says
 * they HAVE (profiles.skills) use the same keys, so the two can be matched.
 *
 * Keys are stored in the database, so never rename one; add new ones freely.
 */
export interface Requirement {
  key: string;
  /** Short name: form tick-box and screen-reader label for the card icon. */
  label: string;
  /** Full sentence on the opportunity page ("What to know"). */
  sentence: string;
  /** null = render the label as a small text badge instead (e.g. "18+"). */
  Icon: IconComponent | null;
  /** Volunteer toggle wording, for requirements a volunteer can have. */
  skillLabel?: string;
}

export const REQUIREMENTS: Requirement[] = [
  { key: 'own_car', label: 'Own car', sentence: "You'll need to drive your own car", Icon: Car, skillLabel: 'I can drive and am willing to use my own car' },
  { key: 'van', label: 'Van driver', sentence: "You'll need to drive a van", Icon: Truck, skillLabel: 'I can drive a van' },
  { key: 'heavy_lifting', label: 'Heavy lifting', sentence: 'Involves heavy lifting', Icon: Dumbbell, skillLabel: "I'm happy with heavy lifting" },
  { key: 'age_18', label: 'Aged 18+', sentence: 'You must be 18 or over', Icon: null, skillLabel: "I'm 18 or over" },
  { key: 'dbs', label: 'DBS check', sentence: "You'll need a DBS check", Icon: FileCheck, skillLabel: 'I have a DBS check' },
  { key: 'food_hygiene', label: 'Food hygiene', sentence: "You'll need a food hygiene certificate", Icon: ChefHat, skillLabel: 'I have a food hygiene certificate' },
  { key: 'speaks_gujarati', label: 'Speaks Gujarati', sentence: 'Speaking Gujarati is needed', Icon: Languages, skillLabel: 'I speak Gujarati' },
  { key: 'speaks_hindi', label: 'Speaks Hindi', sentence: 'Speaking Hindi is needed', Icon: Languages, skillLabel: 'I speak Hindi' },
  { key: 'on_feet', label: 'On your feet', sentence: 'Lots of standing or walking, so wear comfy shoes', Icon: Footprints },
  { key: 'outdoors', label: 'Outdoors', sentence: 'Outdoors, so dress for the weather', Icon: CloudSun },
  { key: 'packed_lunch', label: 'Bring a packed lunch', sentence: 'Bring a packed lunch', Icon: Sandwich },
  { key: 'good_for_families', label: 'Good for families', sentence: 'Good for families, so bring the kids along', Icon: Users },
  { key: 'step_free', label: 'Step-free access', sentence: 'Step-free access', Icon: Accessibility },
];

/** Skills a volunteer can have that aren't an opportunity requirement. */
export const EXTRA_SKILLS: { key: string; skillLabel: string; label: string; Icon: IconComponent }[] = [
  { key: 'first_aid', skillLabel: "I'm first aid trained", label: 'First aid', Icon: HeartPulse },
];

/** Every volunteer skill toggle, in display order. */
export const SKILL_OPTIONS = [
  ...REQUIREMENTS.filter((r) => r.skillLabel).map((r) => ({ key: r.key, skillLabel: r.skillLabel!, label: r.label })),
  ...EXTRA_SKILLS.map((s) => ({ key: s.key, skillLabel: s.skillLabel, label: s.label })),
];

export const MAX_CUSTOM_TAGS = 5;
export const MAX_CUSTOM_SKILLS = 10;
export const MAX_CUSTOM_LENGTH = 30;

const byKey = new Map(REQUIREMENTS.map((r) => [r.key, r]));

export function getRequirement(key: string): Requirement | undefined {
  return byKey.get(key);
}

/** Known requirements in display order (unknown keys are dropped). */
export function sortedRequirements(keys: string[] | null | undefined): Requirement[] {
  const set = new Set(keys ?? []);
  return REQUIREMENTS.filter((r) => set.has(r.key));
}

/** Short label for any skill key (preset requirement or extra skill). */
export function skillLabel(key: string): string | undefined {
  return byKey.get(key)?.label ?? EXTRA_SKILLS.find((s) => s.key === key)?.label;
}

/** Requirements of an opportunity that a volunteer could have but hasn't listed. */
export function missingRequirements(
  requirements: string[] | null | undefined,
  skills: string[] | null | undefined
): Requirement[] {
  const have = new Set(skills ?? []);
  return sortedRequirements(requirements).filter((r) => r.skillLabel && !have.has(r.key));
}

/** Tidy a free-text tag: trim, collapse spaces, cap the length. */
export function cleanCustomText(text: string): string {
  return text.trim().replace(/\s+/g, ' ').slice(0, MAX_CUSTOM_LENGTH);
}
