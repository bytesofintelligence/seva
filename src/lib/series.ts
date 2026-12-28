import { supabase } from '@/lib/supabase';

/** "2026-01-09" + n days, done in UTC so no time zone can shift the date. */
export function addDays(dateString: string, days: number): string {
  const [y, m, d] = dateString.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + days));
  return next.toISOString().slice(0, 10);
}

export function todayString(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/**
 * Add `weeks` more dates to a weekly series, starting the day after
 * `lastDate` (or today if there are none yet). Dates the coordinator marked
 * as skipped (exception_dates) are cancelled straight away, as the Post form
 * does, so they never show to volunteers. Returns how many were added.
 */
export async function generateMoreDates(seriesId: string, lastDate: string | null, weeks: number): Promise<number> {
  const fromDate = lastDate ? addDays(lastDate, 1) : todayString();

  const { data: count, error } = await supabase.rpc('generate_series_occurrences', {
    p_series_id: seriesId,
    p_from_date: fromDate,
    p_weeks: weeks,
  });
  if (error) throw error;

  const { data: seriesRow } = await supabase
    .from('opportunity_series')
    .select('exception_dates')
    .eq('id', seriesId)
    .maybeSingle();
  const skipped = ((seriesRow?.exception_dates as string[] | null) ?? []).filter((d) => d >= fromDate);
  if (skipped.length > 0) {
    const { error: cancelError } = await supabase
      .from('opportunities')
      .update({ status: 'cancelled' })
      .eq('series_id', seriesId)
      .in('occurrence_date', skipped)
      .eq('status', 'active');
    if (cancelError) throw cancelError;
  }

  return (count as number | null) ?? 0;
}
