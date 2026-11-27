import { z } from 'zod';
import type { Data } from '../types';

export const emailSchema = z.email('Informe um e-mail válido.');
export const textSchema = z
  .string()
  .trim()
  .min(2, 'Use pelo menos 2 caracteres.')
  .max(200, 'Use no máximo 200 caracteres.');

export function overlaps(start: string, end: string, otherStart: string, otherEnd: string) {
  return (
    new Date(start).getTime() < new Date(otherEnd).getTime() &&
    new Date(end).getTime() > new Date(otherStart).getTime()
  );
}

export function validatePeriod(start: string, end: string) {
  if (
    !Number.isFinite(Date.parse(start)) ||
    !Number.isFinite(Date.parse(end)) ||
    Date.parse(end) <= Date.parse(start)
  ) {
    throw new Error('O término deve ser posterior ao início.');
  }
}

export function assignmentProblem(
  data: Data,
  memberId: string,
  eventId: string,
  roleId: string,
): string | null {
  const member = data.members.find((m) => m.id === memberId);
  const event = data.events.find((e) => e.id === eventId);
  if (!member || !event || member.ministry_id !== event.ministry_id)
    return 'Membro inválido para este ministério.';
  if (!member.role_ids.includes(roleId)) return 'Este membro não exerce a função selecionada.';
  if (data.assignments.some((a) => a.event_id === eventId && a.member_id === memberId))
    return 'Este membro já está na escala deste evento.';
  if (
    data.availability.some(
      (a) =>
        a.ministry_id === event.ministry_id &&
        a.member_id === memberId &&
        overlaps(event.starts_at, event.ends_at, a.starts_at, a.ends_at),
    )
  )
    return 'O membro está indisponível neste período.';
  if (
    data.assignments.some((a) => {
      const assignedMember = data.members.find((m) => m.id === a.member_id);
      const samePerson =
        a.member_id === memberId ||
        (member.user_id && a.user_id === member.user_id) ||
        assignedMember?.email.toLowerCase() === member.email.toLowerCase();
      const other = data.events.find((e) => e.id === a.event_id);
      return (
        samePerson &&
        other &&
        overlaps(event.starts_at, event.ends_at, other.starts_at, other.ends_at)
      );
    })
  )
    return 'O membro já possui um compromisso neste horário.';
  return null;
}

export function initials(name: string) {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0])
    .join('')
    .toUpperCase();
}
export function dateLabel(value: string, options?: Intl.DateTimeFormatOptions) {
  return new Date(value).toLocaleDateString('pt-BR', options ?? { day: '2-digit', month: 'long' });
}
export function timeLabel(value: string) {
  return new Date(value).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}
export function localInput(value: Date) {
  return new Date(value.getTime() - value.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
