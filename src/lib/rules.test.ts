import { describe, expect, it } from 'vitest';
import { makeDemo } from './demo';
import { applyDemo } from './data';
import { assignmentProblem, overlaps, validatePeriod } from './rules';

describe('intervalos de horário', () => {
  it('considera sobreposição parcial e total', () => {
    expect(
      overlaps('2026-12-01T18:00Z', '2026-12-01T20:00Z', '2026-12-01T19:00Z', '2026-12-01T21:00Z'),
    ).toBe(true);
    expect(
      overlaps('2026-12-01T18:00Z', '2026-12-01T20:00Z', '2026-12-01T18:30Z', '2026-12-01T19:00Z'),
    ).toBe(true);
  });
  it('permite eventos consecutivos e rejeita intervalos inválidos', () => {
    expect(
      overlaps('2026-12-01T18:00Z', '2026-12-01T20:00Z', '2026-12-01T20:00Z', '2026-12-01T21:00Z'),
    ).toBe(false);
    expect(() => validatePeriod('inválido', '2026-12-01T20:00Z')).toThrow();
    expect(() => validatePeriod('2026-12-01T20:00Z', '2026-12-01T20:00Z')).toThrow();
  });
});

describe('regras da escala', () => {
  it('valida vínculo, função e duplicação', () => {
    const d = makeDemo();
    expect(assignmentProblem(d, 'p7', 'e1', 'r6')).toContain('ministério');
    expect(assignmentProblem(d, 'p5', 'e1', 'r4')).toContain('função');
    expect(assignmentProblem(d, 'p1', 'e1', 'r2')).toContain('já está');
    expect(assignmentProblem(d, 'p5', 'e1', 'r1')).toBeNull();
  });
  it('bloqueia compromissos simultâneos entre ministérios', () => {
    const d = makeDemo();
    d.events.push({ ...d.events[0], id: 'other-event', ministry_id: 'm2' });
    expect(assignmentProblem(d, 'p7', 'other-event', 'r6')).toContain('compromisso');
  });
  it('bloqueia convites ainda sem conta em ministérios diferentes pelo e-mail', () => {
    const d = makeDemo();
    d.members.push({
      ...d.members[4],
      id: 'invited-other',
      ministry_id: 'm2',
      user_id: null,
      role_ids: ['r6'],
    });
    d.events.push({ ...d.events[0], id: 'invited-event', ministry_id: 'm2' });
    d.assignments.push({
      id: 'invited-assignment',
      ministry_id: 'm1',
      event_id: 'e1',
      member_id: 'p5',
      user_id: null,
      role_id: 'r1',
      status: 'pending',
    });
    expect(assignmentProblem(d, 'invited-other', 'invited-event', 'r6')).toContain('compromisso');
  });
  it('retorna as confirmações para pendente após alteração de horário', () => {
    const d = makeDemo();
    const edit = {
      ...d.events[1],
      starts_at: new Date(Date.parse(d.events[1].starts_at) + 3600000).toISOString(),
      ends_at: new Date(Date.parse(d.events[1].ends_at) + 3600000).toISOString(),
    };
    expect(
      applyDemo(d, { type: 'event', event: edit }, 'demo-user').assignments.find(
        (a) => a.id === 'a6',
      )?.status,
    ).toBe('pending');
  });
  it('mantém o horário reservado após resposta negativa até a remoção', () => {
    let d = makeDemo();
    d = applyDemo(d, { type: 'attendance', id: 'a1', status: 'declined' }, 'demo-user');
    d.events.push({ ...d.events[0], id: 'other-event', ministry_id: 'm2' });
    expect(assignmentProblem(d, 'p7', 'other-event', 'r6')).toContain('compromisso');
    d = applyDemo(d, { type: 'unassign', id: 'a1' }, 'demo-user');
    expect(assignmentProblem(d, 'p7', 'other-event', 'r6')).toBeNull();
  });
  it('não permite que um administrador confirme presença de outro membro', () => {
    expect(() =>
      applyDemo(makeDemo(), { type: 'attendance', id: 'a4', status: 'confirmed' }, 'demo-user'),
    ).toThrow('Somente o membro');
  });
  it('rejeita mudança de horário com conflito sem alterar os dados originais', () => {
    const d = makeDemo();
    const edit = { ...d.events[1], starts_at: d.events[0].starts_at, ends_at: d.events[0].ends_at };
    expect(() => applyDemo(d, { type: 'event', event: edit }, 'demo-user')).toThrow('compromisso');
    expect(d.events[1].starts_at).not.toBe(d.events[0].starts_at);
  });
});

describe('indisponibilidade e permissões', () => {
  it('indisponibilidade de um ministério não bloqueia outro', () => {
    const d = makeDemo();
    d.assignments = [];
    d.availability.push({
      id: 'v1',
      ministry_id: 'm1',
      member_id: 'p1',
      starts_at: d.events[0].starts_at,
      ends_at: d.events[0].ends_at,
      reason: 'Viagem',
    });
    d.events.push({ ...d.events[0], id: 'e4', ministry_id: 'm2' });
    expect(assignmentProblem(d, 'p1', 'e1', 'r2')).toContain('indisponível');
    expect(assignmentProblem(d, 'p7', 'e4', 'r6')).toBeNull();
  });
  it('impede registro por membro quando a configuração não permite', () => {
    const d = makeDemo();
    d.ministries[0].self_availability = false;
    expect(() =>
      applyDemo(
        d,
        {
          type: 'availability',
          entries: [
            {
              id: 'v',
              ministry_id: 'm1',
              member_id: 'p5',
              starts_at: d.events[0].starts_at,
              ends_at: d.events[0].ends_at,
              reason: '',
            },
          ],
        },
        'u5',
      ),
    ).toThrow('Sem permissão');
  });
  it('permite registro próprio quando autorizado e bloqueia ação de terceiro', () => {
    const d = makeDemo();
    const action = {
      type: 'availability' as const,
      entries: [
        {
          id: 'v',
          ministry_id: 'm1',
          member_id: 'p5',
          starts_at: d.events[0].starts_at,
          ends_at: d.events[0].ends_at,
          reason: '',
        },
      ],
    };
    expect(applyDemo(d, action, 'u5').availability).toHaveLength(1);
    expect(() => applyDemo(d, action, 'u3')).toThrow('Sem permissão');
  });
  it('não permite indisponibilidade sobre escala existente', () => {
    const d = makeDemo();
    expect(() =>
      applyDemo(
        d,
        {
          type: 'availability',
          entries: [
            {
              id: 'v',
              ministry_id: 'm1',
              member_id: 'p1',
              starts_at: d.events[0].starts_at,
              ends_at: d.events[0].ends_at,
              reason: '',
            },
          ],
        },
        'demo-user',
      ),
    ).toThrow('Existe uma escala');
  });
  it('preserva o último administrador', () => {
    const d = makeDemo();
    expect(() =>
      applyDemo(
        d,
        { type: 'member', member: { ...d.members[0], permission: 'member' } },
        'demo-user',
      ),
    ).toThrow('pelo menos um administrador');
  });
  it('remove apenas uma ocorrência ou toda a série', () => {
    const d = makeDemo();
    d.events[0].series_id = 'series';
    d.events[1].series_id = 'series';
    const single = applyDemo(d, { type: 'deleteEvent', id: 'e1', series: false }, 'demo-user');
    expect(single.events.some((e) => e.id === 'e2')).toBe(true);
    expect(single.assignments.some((a) => a.event_id === 'e1')).toBe(false);
    const all = applyDemo(d, { type: 'deleteEvent', id: 'e1', series: true }, 'demo-user');
    expect(all.events).toHaveLength(1);
  });
});
