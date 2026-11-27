import { describe, expect, it } from 'vitest';
import { allDayEnd, availabilityPeriods } from './availability';
import { overlaps } from './rules';

describe('períodos de indisponibilidade', () => {
  it('inclui o dia final inteiro, sem bloquear o dia seguinte', () => {
    const [period] = availabilityPeriods('2027-05-02', '2027-05-03', true, 'none', 1);
    expect(new Date(period.starts_at).getTime()).toBe(new Date('2027-05-02T00:00:00').getTime());
    expect(new Date(period.ends_at).getTime()).toBe(new Date('2027-05-04T00:00:00').getTime());
    expect(
      overlaps(period.starts_at, period.ends_at, '2027-05-03T23:59:00', '2027-05-04T00:00:00'),
    ).toBe(true);
    expect(
      overlaps(period.starts_at, period.ends_at, '2027-05-04T00:00:00', '2027-05-04T01:00:00'),
    ).toBe(false);
    expect(allDayEnd(period.starts_at, period.ends_at)?.getDate()).toBe(3);
  });

  it('aceita o mesmo dia e rejeita datas invertidas', () => {
    expect(availabilityPeriods('2027-05-02', '2027-05-02', true, 'none', 1)).toHaveLength(1);
    expect(() => availabilityPeriods('2027-05-03', '2027-05-02', true, 'none', 1)).toThrow();
    expect(() => availabilityPeriods('inválido', '', true, 'none', 1)).toThrow();
  });

  it.each([
    ['daily', 1],
    ['weekly', 7],
    ['biweekly', 14],
  ])('repete %s mantendo os horários', (recurrence, days) => {
    const periods = availabilityPeriods(
      '2027-05-02T18:00',
      '2027-05-02T20:00',
      false,
      String(recurrence),
      3,
    );
    expect(periods).toHaveLength(3);
    const expected = new Date('2027-05-02T18:00');
    expected.setDate(expected.getDate() + Number(days) * 2);
    expect(periods[2].starts_at).toBe(expected.toISOString());
    expect(new Date(periods[2].ends_at).getHours()).toBe(20);
    expect(allDayEnd(periods[0].starts_at, periods[0].ends_at)).toBeNull();
  });

  it('repete dias inteiros e valida o limite de ocorrências', () => {
    const periods = availabilityPeriods('2027-05-02', '2027-05-02', true, 'weekly', 4);
    expect(periods).toHaveLength(4);
    expect(allDayEnd(periods[3].starts_at, periods[3].ends_at)?.getDate()).toBe(23);
    for (const count of [0, 1, 53, 2.5, NaN])
      expect(() =>
        availabilityPeriods('2027-05-02', '2027-05-02', true, 'weekly', count),
      ).toThrow();
  });
});
