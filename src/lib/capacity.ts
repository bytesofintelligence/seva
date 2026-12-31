// How many people a session takes, and what volunteers are told about it.
//
// Mirrors the database (migration 036), which has the final say:
//   allow_overflow = false  -> target_volunteers is the exact limit
//   allow_overflow = true   -> target_volunteers is what the charity hopes
//                              for; max_volunteers is the upper limit
//                              (null = no limit)
//   signups_paused          -> no new sign-ups, groups can't grow
//
// "count" everywhere is opportunity_volunteer_counts.volunteers_count: people
// with a confirmed place (accepted / auto-confirmed groups, plus places the
// coordinator noted as taken offline). Pending sign-ups don't hold a place.
//
// Volunteers are never shown the target or the limit, only how many have
// signed up and how many places are left.

import { Colors } from '@/constants/design-tokens';

/** One sign-up is at most this many people (applications_party_size_check). */
export const MAX_GROUP_SIZE = 20;

export interface CapacityRow {
  target_volunteers: number | null;
  max_volunteers: number | null;
  allow_overflow?: boolean | null;
  signups_paused?: boolean | null;
  status?: string | null;
  starts_at?: string | null;
}

/** Older rows and series templates saved before 036 have no allow_overflow. */
export function allowsOverflow(o: Pick<CapacityRow, 'allow_overflow' | 'max_volunteers' | 'target_volunteers'>): boolean {
  if (o.allow_overflow !== undefined && o.allow_overflow !== null) return o.allow_overflow;
  return o.max_volunteers != null && o.max_volunteers > (o.target_volunteers ?? 0);
}

/** The most people the session takes, or null for no limit. */
export function capacityLimit(o: CapacityRow): number | null {
  if (allowsOverflow(o)) return o.max_volunteers ?? null;
  return o.target_volunteers ?? 0;
}

/** Places left, or null when there's no limit. */
export function placesLeft(o: CapacityRow, count: number): number | null {
  const limit = capacityLimit(o);
  return limit === null ? null : Math.max(0, limit - count);
}

/**
 * The biggest group this sign-up can be. `ownPlaces` is how much of `count`
 * is this volunteer's own group already (0 for a new sign-up, or if their
 * sign-up is still pending and so doesn't hold a place yet).
 */
export function maxGroupSize(o: CapacityRow, count: number, ownPlaces = 0): number {
  const left = placesLeft(o, count - ownPlaces);
  return Math.min(MAX_GROUP_SIZE, left ?? MAX_GROUP_SIZE);
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export type AvailabilityState = 'open' | 'full' | 'paused' | 'closed';

export interface Availability {
  state: AvailabilityState;
  /** Short label for cards and lists, e.g. "3 spots left", "All welcome". */
  label: string;
  /** Colour for the label. */
  color: string;
  /** Friendly line for the opportunity page. */
  message: string;
  /** 0–1 fill toward the limit, or null when there's no limit to fill. */
  progress: number | null;
}

/** What a volunteer sees about places on this session. */
export function volunteerAvailability(o: CapacityRow, count: number): Availability {
  const signedUp =
    count === 0
      ? 'Be the first to sign up!'
      : `${count} ${plural(count, 'person has', 'people have')} signed up so far.`;

  if (o.status === 'cancelled') {
    return { state: 'closed', label: 'Cancelled', color: Colors.textTertiary, message: 'This session has been cancelled.', progress: null };
  }
  if (o.starts_at && new Date(o.starts_at).getTime() < Date.now()) {
    return { state: 'closed', label: 'Finished', color: Colors.textTertiary, message: 'This session has already happened.', progress: null };
  }
  if (o.signups_paused) {
    return {
      state: 'paused',
      label: 'Sign-ups paused',
      color: Colors.textTertiary,
      message: "The charity isn't taking new sign-ups for this one right now. Check back soon.",
      progress: null,
    };
  }

  const limit = capacityLimit(o);
  const target = o.target_volunteers ?? 0;

  if (limit === null) {
    const needMore = count < target;
    return {
      state: 'open',
      label: needMore ? 'More needed' : 'All welcome',
      color: Colors.primary,
      message: needMore
        ? `${signedUp} More hands are needed, everyone is welcome.`
        : `${signedUp} Everyone is welcome, the more the merrier.`,
      progress: null,
    };
  }

  const left = Math.max(0, limit - count);
  if (left === 0) {
    return {
      state: 'full',
      label: 'Full',
      color: Colors.textTertiary,
      message: 'Every spot has been taken. Thank you for wanting to help!',
      progress: 1,
    };
  }

  // Extra hands welcome, with an upper limit: count down to the TARGET first
  // (35 left, 34 left...). Once the target is met, the extra places up to the
  // limit open up ("15 extra spots left"), so the limit is never shown as if
  // it were what the charity needs.
  if (allowsOverflow(o) && target > 0) {
    if (count < target) {
      const toTarget = target - count;
      const spotsToTarget = `${toTarget} ${plural(toTarget, 'spot', 'spots')} left`;
      return {
        state: 'open',
        label: spotsToTarget,
        color: Colors.primary,
        message: signedUp,
        progress: Math.min(1, count / target),
      };
    }
    const extra = `${left} extra ${plural(left, 'spot', 'spots')} left`;
    return {
      state: 'open',
      label: extra,
      color: left <= 2 ? Colors.category.amber.text : Colors.primary,
      message: `${signedUp} We've reached our target, thank you! There's room for ${left} more, so extra hands are very welcome.`,
      progress: 1,
    };
  }

  const nearlyFull = left <= 2 || left / limit < 0.25;
  const spots = `${left} ${plural(left, 'spot', 'spots')} left`;
  return {
    state: 'open',
    label: nearlyFull ? `Only ${spots}` : spots,
    color: nearlyFull ? Colors.category.amber.text : Colors.primary,
    message: nearlyFull ? `${signedUp} Grab a spot before they go!` : signedUp,
    progress: limit > 0 ? Math.min(1, count / limit) : null,
  };
}

/** Hint under a group-size picker, or null when there's nothing to say. */
export function groupSizeHint(max: number, limited: boolean): string | null {
  if (max <= 1) return 'There’s room for just you on this one.';
  if (limited || max < MAX_GROUP_SIZE) return `You can bring up to ${max} people (including you).`;
  return `Up to ${MAX_GROUP_SIZE} people per sign-up.`;
}

/** Coordinator summary, e.g. "4 / 6 signed up · up to 10" or "8 / 6 · no limit". */
export function coordinatorCapacityLine(o: CapacityRow, count: number): string {
  const target = o.target_volunteers ?? 0;
  const limit = capacityLimit(o);
  let line = `${count} / ${target} signed up`;
  if (allowsOverflow(o)) {
    if (count > target) line += ` (+${count - target} extra)`;
    line += limit === null ? ' · no limit' : ` · up to ${limit}`;
  }
  if (o.signups_paused) line += ' · paused';
  return line;
}
