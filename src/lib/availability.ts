import { validatePeriod } from './rules';

export function availabilityPeriods(
  start: string,
  end: string,
  allDay: boolean,
  recurrence: string,
  count: number,
) {
  const first = new Date(allDay ? `${start}T00:00:00` : start);
  const last = new Date(allDay ? `${end}T00:00:00` : end);
  if (allDay) last.setDate(last.getDate() + 1);
  validatePeriod(first.toString(), last.toString());
  const total = recurrence === 'none' ? 1 : count;
  if (!Number.isInteger(total) || total < 1 || total > 52 || (recurrence !== 'none' && total < 2))
    throw new Error('Informe entre 2 e 52 ocorrências.');
  return Array.from({ length: total }, (_, i) => {
    const startsAt = new Date(first);
    const endsAt = new Date(last);
    const days = recurrence === 'daily' ? i : recurrence === 'biweekly' ? 14 * i : 7 * i;
    startsAt.setDate(startsAt.getDate() + days);
    endsAt.setDate(endsAt.getDate() + days);
    return { starts_at: startsAt.toISOString(), ends_at: endsAt.toISOString() };
  });
}

export function allDayEnd(start: string, end: string): Date | null {
  const first = new Date(start);
  const last = new Date(end);
  const midnight = (date: Date) =>
    date.getHours() === 0 &&
    date.getMinutes() === 0 &&
    date.getSeconds() === 0 &&
    date.getMilliseconds() === 0;
  if (!midnight(first) || !midnight(last) || last <= first) return null;
  last.setDate(last.getDate() - 1);
  return last;
}
