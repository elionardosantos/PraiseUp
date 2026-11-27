import type {
  Assignment,
  Attendance,
  Availability,
  Data,
  Event,
  Member,
  Ministry,
  Role,
  Song,
} from '../types';
import { assignmentProblem, emailSchema, overlaps, textSchema, validatePeriod } from './rules';
import { supabase } from './supabase';
import { demoProfiles } from './demo';
import { randomUUID } from './id';

export type Action =
  | { type: 'ministry'; ministry: Ministry; admin_name: string; admin_email: string }
  | { type: 'deleteMinistry'; id: string; confirmation: string }
  | { type: 'grantSuper'; email: string }
  | { type: 'revokeSuper'; user_id: string }
  | { type: 'renameSuper'; user_id: string; name: string }
  | { type: 'settings'; ministry: Ministry }
  | { type: 'invite'; member: Member }
  | { type: 'member'; member: Member }
  | { type: 'ownName'; member_id: string; name: string }
  | { type: 'role'; role: Role }
  | { type: 'song'; song: Song }
  | { type: 'deleteSong'; id: string }
  | { type: 'events'; events: Event[] }
  | { type: 'event'; event: Event }
  | { type: 'deleteEvent'; id: string; series: boolean }
  | { type: 'assign'; assignment: Assignment }
  | { type: 'unassign'; id: string }
  | { type: 'attendance'; id: string; status: Attendance }
  | { type: 'availability'; entries: Availability[] }
  | { type: 'deleteAvailability'; id: string };

export function applyDemo(current: Data, action: Action, userId: string): Data {
  const d = structuredClone(current);
  const isSuper = d.super_users.some((s) => s.user_id === userId);
  const superOnly = () => {
    if (!isSuper) throw new Error('Somente Super Usuários podem realizar esta ação.');
  };
  const admin = (ministryId: string) => {
    if (
      !isSuper &&
      !d.members.some(
        (m) => m.ministry_id === ministryId && m.user_id === userId && m.permission === 'admin',
      )
    )
      throw new Error('Apenas administradores podem realizar esta ação.');
  };
  const validateEventRoles = (event: Event) => {
    if (
      (event.role_ids ?? []).some(
        (id) => !d.roles.some((r) => r.id === id && r.ministry_id === event.ministry_id),
      )
    )
      throw new Error('Uma função selecionada não pertence ao ministério.');
    if (new Set(event.role_ids ?? []).size !== (event.role_ids ?? []).length)
      throw new Error('O evento não pode conter funções repetidas.');
  };
  switch (action.type) {
    case 'ministry':
      superOnly();
      textSchema.parse(action.ministry.name);
      textSchema.parse(action.admin_name);
      emailSchema.parse(action.admin_email);
      d.ministries.push(action.ministry);
      d.members.push({
        id: randomUUID(),
        ministry_id: action.ministry.id,
        user_id:
          demoProfiles.find((p) => p.email.toLowerCase() === action.admin_email.toLowerCase())
            ?.id ??
          d.members.find((m) => m.email.toLowerCase() === action.admin_email.toLowerCase())
            ?.user_id ??
          null,
        name: action.admin_name,
        email: action.admin_email.toLowerCase(),
        permission: 'admin',
        role_ids: [],
      });
      break;
    case 'deleteMinistry': {
      superOnly();
      const ministry = d.ministries.find((m) => m.id === action.id);
      if (!ministry) throw new Error('Ministério não encontrado.');
      if (action.confirmation !== ministry.name)
        throw new Error('Digite o nome exato do ministério para confirmar.');
      d.ministries = d.ministries.filter((m) => m.id !== action.id);
      d.members = d.members.filter((m) => m.ministry_id !== action.id);
      d.roles = d.roles.filter((r) => r.ministry_id !== action.id);
      d.songs = d.songs.filter((s) => s.ministry_id !== action.id);
      d.events = d.events.filter((e) => e.ministry_id !== action.id);
      d.assignments = d.assignments.filter((a) => a.ministry_id !== action.id);
      d.availability = d.availability.filter((a) => a.ministry_id !== action.id);
      break;
    }
    case 'grantSuper': {
      superOnly();
      emailSchema.parse(action.email);
      const email = action.email.toLowerCase().trim();
      const known = demoProfiles.find((p) => p.email.toLowerCase() === email);
      const member = d.members.find((m) => m.email.toLowerCase() === email && m.user_id);
      const target = known
        ? { user_id: known.id, name: known.name, email }
        : member?.user_id
          ? { user_id: member.user_id, name: member.name, email }
          : null;
      if (!target)
        throw new Error(
          'A conta precisa existir e ter o e-mail confirmado. Peça à pessoa que acesse o aplicativo primeiro.',
        );
      if (d.super_users.some((s) => s.user_id === target.user_id))
        throw new Error('Esta conta já é Super Usuário.');
      d.super_users.push(target);
      break;
    }
    case 'renameSuper': {
      superOnly();
      const user = d.super_users.find((s) => s.user_id === action.user_id);
      if (!user) throw new Error('Super Usuário não encontrado.');
      user.name = textSchema.parse(action.name);
      break;
    }
    case 'revokeSuper':
      superOnly();
      if (!d.super_users.some((s) => s.user_id === action.user_id))
        throw new Error('Super Usuário não encontrado.');
      if (d.super_users.length === 1)
        throw new Error('O sistema precisa manter pelo menos um Super Usuário.');
      d.super_users = d.super_users.filter((s) => s.user_id !== action.user_id);
      break;
    case 'settings':
      admin(action.ministry.id);
      textSchema.parse(action.ministry.name);
      d.ministries = d.ministries.map((m) => (m.id === action.ministry.id ? action.ministry : m));
      break;
    case 'invite':
      admin(action.member.ministry_id);
      emailSchema.parse(action.member.email);
      textSchema.parse(action.member.name);
      if (
        d.members.some(
          (m) =>
            m.ministry_id === action.member.ministry_id &&
            m.email.toLowerCase() === action.member.email.toLowerCase(),
        )
      )
        throw new Error('Este e-mail já participa do ministério.');
      d.members.push({
        ...action.member,
        user_id:
          demoProfiles.find((p) => p.email.toLowerCase() === action.member.email.toLowerCase())
            ?.id ??
          d.members.find((m) => m.email.toLowerCase() === action.member.email.toLowerCase())
            ?.user_id ??
          null,
      });
      break;
    case 'ownName': {
      const member = d.members.find((m) => m.id === action.member_id && m.user_id === userId);
      if (!member) throw new Error('Você só pode alterar o próprio nome.');
      member.name = textSchema.parse(action.name);
      break;
    }
    case 'member': {
      admin(action.member.ministry_id);
      const name = textSchema.parse(action.member.name);
      const previous = d.members.find((m) => m.id === action.member.id);
      if (
        previous?.permission === 'admin' &&
        action.member.permission !== 'admin' &&
        d.members.filter((m) => m.ministry_id === previous.ministry_id && m.permission === 'admin')
          .length === 1
      )
        throw new Error('O ministério precisa manter pelo menos um administrador.');
      if (
        d.assignments.some(
          (a) => a.member_id === action.member.id && !action.member.role_ids.includes(a.role_id),
        )
      )
        throw new Error('Remova as escalas desta função antes de retirar a função do membro.');
      d.members = d.members.map((m) =>
        m.id === action.member.id ? { ...action.member, name } : m,
      );
      break;
    }
    case 'role':
      admin(action.role.ministry_id);
      textSchema.parse(action.role.name);
      if (
        d.roles.some(
          (r) =>
            r.ministry_id === action.role.ministry_id &&
            r.name.toLowerCase() === action.role.name.toLowerCase(),
        )
      )
        throw new Error('Esta função já existe.');
      d.roles.push(action.role);
      break;
    case 'song':
      admin(action.song.ministry_id);
      textSchema.parse(action.song.title);
      d.songs = [...d.songs.filter((s) => s.id !== action.song.id), action.song];
      break;
    case 'deleteSong': {
      const s = d.songs.find((s) => s.id === action.id);
      if (s) admin(s.ministry_id);
      d.songs = d.songs.filter((s) => s.id !== action.id);
      d.events.forEach((e) => {
        e.song_ids = e.song_ids.filter((id) => id !== action.id);
      });
      break;
    }
    case 'events':
      for (const e of action.events) {
        admin(e.ministry_id);
        validateEventRoles(e);
        textSchema.parse(e.title);
        validatePeriod(e.starts_at, e.ends_at);
        d.events.push(e);
      }
      break;
    case 'event': {
      admin(action.event.ministry_id);
      validateEventRoles(action.event);
      validatePeriod(action.event.starts_at, action.event.ends_at);
      const previous = d.events.find((e) => e.id === action.event.id);
      const rescheduled =
        previous?.starts_at !== action.event.starts_at ||
        previous?.ends_at !== action.event.ends_at;
      const assigned = d.assignments.filter((a) => a.event_id === action.event.id);
      d.assignments = d.assignments.filter((a) => a.event_id !== action.event.id);
      d.events = d.events.map((e) => (e.id === action.event.id ? action.event : e));
      for (const a of assigned) {
        const problem = assignmentProblem(d, a.member_id, a.event_id, a.role_id);
        if (problem) throw new Error(problem);
        d.assignments.push({ ...a, status: rescheduled ? 'pending' : a.status });
      }
      break;
    }
    case 'deleteEvent': {
      const e = d.events.find((e) => e.id === action.id);
      if (!e) break;
      admin(e.ministry_id);
      const ids = d.events
        .filter(
          (other) =>
            other.id === e.id || (action.series && e.series_id && other.series_id === e.series_id),
        )
        .map((e) => e.id);
      d.events = d.events.filter((e) => !ids.includes(e.id));
      d.assignments = d.assignments.filter((a) => !ids.includes(a.event_id));
      break;
    }
    case 'assign': {
      admin(action.assignment.ministry_id);
      const problem = assignmentProblem(
        d,
        action.assignment.member_id,
        action.assignment.event_id,
        action.assignment.role_id,
      );
      if (problem) throw new Error(problem);
      d.assignments.push(action.assignment);
      break;
    }
    case 'unassign': {
      const a = d.assignments.find((a) => a.id === action.id);
      if (a) admin(a.ministry_id);
      d.assignments = d.assignments.filter((a) => a.id !== action.id);
      break;
    }
    case 'attendance': {
      const a = d.assignments.find((a) => a.id === action.id);
      if (!a || (!isSuper && a.user_id !== userId))
        throw new Error('Somente o membro escalado ou um Super Usuário pode responder.');
      a.status = action.status;
      break;
    }
    case 'availability':
      for (const entry of action.entries) {
        validatePeriod(entry.starts_at, entry.ends_at);
        const member = d.members.find(
          (m) => m.id === entry.member_id && m.ministry_id === entry.ministry_id,
        );
        const isAdmin =
          isSuper ||
          d.members.some(
            (m) =>
              m.ministry_id === entry.ministry_id &&
              m.user_id === userId &&
              m.permission === 'admin',
          );
        if (
          !member ||
          (!isAdmin &&
            !(
              member.user_id === userId &&
              d.ministries.find((m) => m.id === entry.ministry_id)?.self_availability
            ))
        )
          throw new Error('Sem permissão para registrar neste ministério.');
        if (
          d.assignments.some(
            (a) =>
              a.member_id === entry.member_id &&
              d.events.some(
                (e) =>
                  e.id === a.event_id &&
                  overlaps(e.starts_at, e.ends_at, entry.starts_at, entry.ends_at),
              ),
          )
        )
          throw new Error(
            'Existe uma escala neste período. Peça a remoção da escala antes de registrar a indisponibilidade.',
          );
        d.availability.push(entry);
      }
      break;
    case 'deleteAvailability': {
      const entry = d.availability.find((a) => a.id === action.id);
      if (!entry) break;
      const own = d.members.find((m) => m.id === entry.member_id)?.user_id === userId;
      const isAdmin =
        isSuper ||
        d.members.some(
          (m) =>
            m.ministry_id === entry.ministry_id && m.user_id === userId && m.permission === 'admin',
        );
      if (
        !isAdmin &&
        !(own && d.ministries.find((m) => m.id === entry.ministry_id)?.self_availability)
      )
        throw new Error('Somente o administrador pode alterar este registro.');
      d.availability = d.availability.filter((a) => a.id !== action.id);
      break;
    }
  }
  return d;
}

export function scopeDemoData(data: Data, userId: string): Data {
  const isSuper = data.super_users.some((s) => s.user_id === userId);
  if (isSuper) return { ...data, is_super_user: true };
  const ids = new Set(data.members.filter((m) => m.user_id === userId).map((m) => m.ministry_id));
  const adminIds = new Set(
    data.members
      .filter((m) => m.user_id === userId && m.permission === 'admin')
      .map((m) => m.ministry_id),
  );
  const ownIds = new Set(data.members.filter((m) => m.user_id === userId).map((m) => m.id));
  return {
    is_super_user: false,
    super_users: [],
    ministries: data.ministries.filter((m) => ids.has(m.id)),
    members: data.members.filter((m) => ids.has(m.ministry_id)),
    roles: data.roles.filter((r) => ids.has(r.ministry_id)),
    songs: data.songs.filter((s) => ids.has(s.ministry_id)),
    events: data.events.filter((e) => ids.has(e.ministry_id)),
    assignments: data.assignments.filter((a) => ids.has(a.ministry_id)),
    availability: data.availability.filter(
      (a) => adminIds.has(a.ministry_id) || ownIds.has(a.member_id),
    ),
  };
}

export async function loadData(): Promise<Data> {
  if (!supabase) throw new Error('Supabase não configurado.');
  const claimed = await supabase.rpc('claim_invitations');
  if (claimed.error) throw claimed.error;
  const access = await supabase.rpc('get_global_access');
  if (access.error) throw access.error;
  const tables = [
    'ministries',
    'members',
    'roles',
    'songs',
    'events',
    'assignments',
    'availability',
  ] as const;
  const results = await Promise.all(
    tables.map(async (table) => {
      const rows: unknown[] = [];
      for (let offset = 0; ; offset += 1000) {
        const result = await supabase!
          .from(table)
          .select('*')
          .order('id')
          .range(offset, offset + 999);
        if (result.error) throw result.error;
        rows.push(...(result.data ?? []));
        if (!result.data || result.data.length < 1000) break;
      }
      return rows;
    }),
  );
  return { ...Object.fromEntries(tables.map((t, i) => [t, results[i]])), ...access.data } as Data;
}

export async function persistAction(action: Action): Promise<string | void> {
  if (!supabase) throw new Error('Supabase não configurado.');
  const db = supabase;
  let result;
  switch (action.type) {
    case 'ministry':
      result = await db.rpc('create_ministry_with_admin', {
        p_id: action.ministry.id,
        p_name: action.ministry.name,
        p_description: action.ministry.description,
        p_admin_name: action.admin_name,
        p_admin_email: action.admin_email,
      });
      break;
    case 'deleteMinistry':
      result = await db.rpc('delete_ministry', {
        p_id: action.id,
        p_confirmation: action.confirmation,
      });
      break;
    case 'grantSuper':
      result = await db.rpc('grant_super_user', { p_email: action.email });
      break;
    case 'revokeSuper':
      result = await db.rpc('revoke_super_user', { p_user: action.user_id });
      break;
    case 'renameSuper':
      result = await db.rpc('rename_super_user', {
        p_user: action.user_id,
        p_name: textSchema.parse(action.name),
      });
      break;
    case 'settings':
      result = await db
        .from('ministries')
        .update({
          name: action.ministry.name,
          description: action.ministry.description,
          self_availability: action.ministry.self_availability,
        })
        .eq('id', action.ministry.id);
      break;
    case 'invite': {
      const { data, error } = await db.functions.invoke('invite-member', { body: action.member });
      if (error) {
        if ('context' in error && error.context instanceof Response) {
          const detail = await error.context.json().catch(() => null);
          if (detail?.error) throw new Error(detail.error);
        }
        throw new Error(
          'Não foi possível enviar o convite. Verifique a configuração da função invite-member.',
        );
      }
      if (data?.error) throw new Error(data.error);
      return data?.warning;
    }
    case 'ownName':
      result = await db.rpc('update_own_member_name', {
        p_member: action.member_id,
        p_name: textSchema.parse(action.name),
      });
      break;
    case 'member':
      result = await db
        .from('members')
        .update({
          name: action.member.name,
          permission: action.member.permission,
          role_ids: action.member.role_ids,
        })
        .eq('id', action.member.id);
      break;
    case 'role':
      result = await db.from('roles').insert(action.role);
      break;
    case 'song': {
      const exists = await db.from('songs').select('id').eq('id', action.song.id).maybeSingle();
      if (exists.error) throw exists.error;
      const { id, ministry_id: _ministry, ...values } = action.song;
      result = exists.data
        ? await db.from('songs').update(values).eq('id', id)
        : await db.from('songs').insert(action.song);
      break;
    }
    case 'deleteSong':
      result = await db.rpc('delete_song', { p_id: action.id });
      break;
    case 'events':
      result = await db.rpc('create_events', { p_events: action.events });
      break;
    case 'event': {
      const { id, ministry_id: _ministry, series_id: _series, ...values } = action.event;
      result = await db.from('events').update(values).eq('id', id);
      break;
    }
    case 'deleteEvent':
      result = await db.rpc('delete_event', { p_id: action.id, p_series: action.series });
      break;
    case 'assign':
      result = await db.rpc('assign_member', {
        p_id: action.assignment.id,
        p_event: action.assignment.event_id,
        p_member: action.assignment.member_id,
        p_role: action.assignment.role_id,
      });
      break;
    case 'unassign':
      result = await db.from('assignments').delete().eq('id', action.id);
      break;
    case 'attendance':
      result = await db.rpc('respond_to_assignment', { p_id: action.id, p_status: action.status });
      break;
    case 'availability':
      result = await db.rpc('create_availability', { p_entries: action.entries });
      break;
    case 'deleteAvailability':
      result = await db.from('availability').delete().eq('id', action.id);
      break;
  }
  if (result?.error) {
    const e = result.error;
    if (e.code === '23505') throw new Error('Este registro já existe.');
    if (e.code === '23P01') throw new Error('O membro já possui um compromisso neste horário.');
    if (e.code === '42501') throw new Error('Você não tem permissão para realizar esta ação.');
    throw new Error(e.message);
  }
}
