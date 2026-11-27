import { describe, expect, it } from 'vitest';
import { applyDemo, scopeDemoData } from './data';
import { makeDemo, demoSuperIdentity } from './demo';

describe('renomeação de membros no modo de demonstração', () => {
  it('permite ao membro editar somente o próprio nome', () => {
    const data = makeDemo();
    const next = applyDemo(data, { type: 'ownName', member_id: 'p2', name: ' Ana Silva ' }, 'u2');
    expect(next.members.find((m) => m.id === 'p2')).toEqual({
      ...data.members.find((m) => m.id === 'p2'),
      name: 'Ana Silva',
    });
    expect(() =>
      applyDemo(data, { type: 'ownName', member_id: 'p1', name: 'Outro' }, 'u2'),
    ).toThrow('próprio nome');
    expect(() => applyDemo(data, { type: 'ownName', member_id: 'p2', name: ' ' }, 'u2')).toThrow(
      '2 caracteres',
    );
  });

  it('permite ao administrador renomear sem alterar os demais dados', () => {
    const data = makeDemo();
    const member = data.members.find((m) => m.id === 'p2')!;
    const next = applyDemo(
      data,
      { type: 'member', member: { ...member, name: ' Ana Carolina Silva ' } },
      'demo-user',
    );
    expect(next.members.find((m) => m.id === member.id)).toEqual({
      ...member,
      name: 'Ana Carolina Silva',
    });
    expect(next.assignments).toEqual(data.assignments);
    expect(data.members.find((m) => m.id === member.id)?.name).toBe('Ana Carolina');
  });

  it('rejeita nomes vazios e alterações por membros sem permissão', () => {
    const data = makeDemo();
    const member = data.members.find((m) => m.id === 'p2')!;
    expect(() =>
      applyDemo(data, { type: 'member', member: { ...member, name: '  ' } }, 'demo-user'),
    ).toThrow('Use pelo menos 2 caracteres.');
    expect(() =>
      applyDemo(data, { type: 'member', member: { ...member, name: 'Outro nome' } }, 'u2'),
    ).toThrow('Apenas administradores');
  });
});

describe('permissões globais no modo de demonstração', () => {
  it('não confia em uma flag de interface para autorizar criação ou autopromoção', () => {
    const data = { ...makeDemo(), is_super_user: true };
    const ministry = {
      id: 'm3',
      name: 'Novo ministério',
      description: '',
      self_availability: true,
    };
    expect(() =>
      applyDemo(
        data,
        { type: 'ministry', ministry, admin_name: 'Admin', admin_email: 'admin@example.com' },
        'demo-user',
      ),
    ).toThrow('Somente Super Usuários');
    expect(() =>
      applyDemo(data, { type: 'grantSuper', email: 'gabriel@exemplo.com' }, 'demo-user'),
    ).toThrow('Somente Super Usuários');
    expect(() =>
      applyDemo(
        data,
        { type: 'deleteMinistry', id: 'm1', confirmation: data.ministries[0].name },
        'demo-user',
      ),
    ).toThrow('Somente Super Usuários');
  });

  it('limita a leitura dos usuários comuns aos ministérios com vínculo', () => {
    const data = makeDemo();
    expect(scopeDemoData(data, 'u5').ministries.map((m) => m.id)).toEqual(['m1']);
    expect(scopeDemoData(data, 'demo-outside').ministries).toEqual([]);
    expect(scopeDemoData(data, 'demo-user').super_users).toEqual([]);
    expect(scopeDemoData(data, demoSuperIdentity.id).ministries).toHaveLength(2);
  });

  it('mantém indisponibilidades privadas, exceto para Super Usuários', () => {
    const data = makeDemo();
    data.availability.push({
      id: 'v',
      ministry_id: 'm1',
      member_id: 'p2',
      starts_at: '2028-01-01T10:00Z',
      ends_at: '2028-01-01T12:00Z',
      reason: 'Privado',
    });
    expect(scopeDemoData(data, 'u5').availability).toEqual([]);
    expect(scopeDemoData(data, 'u2').availability).toHaveLength(1);
    expect(scopeDemoData(data, demoSuperIdentity.id).availability).toHaveLength(1);
  });

  it('permite gerenciar ministério e presença sem vínculo, sem ignorar conflitos', () => {
    const data = makeDemo();
    expect(data.members.some((m) => m.user_id === demoSuperIdentity.id)).toBe(false);
    const next = applyDemo(
      data,
      { type: 'attendance', id: 'a4', status: 'confirmed' },
      demoSuperIdentity.id,
    );
    expect(next.assignments.find((a) => a.id === 'a4')?.status).toBe('confirmed');
    expect(() =>
      applyDemo(
        data,
        {
          type: 'assign',
          assignment: {
            id: 'conflict',
            ministry_id: 'm1',
            event_id: 'e1',
            member_id: 'p1',
            user_id: 'demo-user',
            role_id: 'r2',
            status: 'pending',
          },
        },
        demoSuperIdentity.id,
      ),
    ).toThrow('já está');
  });

  it('cria ministério com administrador indicado, sem vincular o Super Usuário', () => {
    const next = applyDemo(
      makeDemo(),
      {
        type: 'ministry',
        ministry: { id: 'm3', name: 'Novo ministério', description: '', self_availability: true },
        admin_name: 'Beatriz',
        admin_email: 'bia@exemplo.com',
      },
      demoSuperIdentity.id,
    );
    expect(next.members.filter((m) => m.ministry_id === 'm3')).toEqual([
      expect.objectContaining({ user_id: 'u5', permission: 'admin' }),
    ]);
  });

  it('exige confirmação exata e apaga somente os dados do ministério selecionado', () => {
    const data = makeDemo();
    expect(() =>
      applyDemo(
        data,
        { type: 'deleteMinistry', id: 'm1', confirmation: 'errado' },
        demoSuperIdentity.id,
      ),
    ).toThrow('nome exato');
    const next = applyDemo(
      data,
      { type: 'deleteMinistry', id: 'm1', confirmation: data.ministries[0].name },
      demoSuperIdentity.id,
    );
    for (const table of [
      'members',
      'roles',
      'songs',
      'events',
      'assignments',
      'availability',
    ] as const)
      expect(next[table].some((row) => row.ministry_id === 'm1')).toBe(false);
    expect(next.ministries.map((m) => m.id)).toEqual(['m2']);
    expect(next.members.find((m) => m.id === 'p7')).toBeDefined();
    expect(next.super_users).toEqual(data.super_users);
  });

  it('somente Super Usuários podem gerenciar os demais e o último é preservado', () => {
    const data = makeDemo();
    expect(() =>
      applyDemo(data, { type: 'revokeSuper', user_id: demoSuperIdentity.id }, demoSuperIdentity.id),
    ).toThrow('pelo menos um Super Usuário');
    const promoted = applyDemo(
      data,
      { type: 'grantSuper', email: 'bia@exemplo.com' },
      demoSuperIdentity.id,
    );
    expect(scopeDemoData(promoted, 'u5').is_super_user).toBe(true);
    const revoked = applyDemo(
      promoted,
      { type: 'revokeSuper', user_id: 'u5' },
      demoSuperIdentity.id,
    );
    expect(scopeDemoData(revoked, 'u5').is_super_user).toBe(false);
    expect(scopeDemoData(revoked, 'u5').ministries.map((m) => m.id)).toEqual(['m1']);
  });

  it('somente Super Usuários podem renomear os demais sem alterar vínculos ou permissões', () => {
    const data = makeDemo();
    const action = {
      type: 'renameSuper' as const,
      user_id: demoSuperIdentity.id,
      name: ' Sofia Silva ',
    };
    for (const user of ['demo-user', 'u5', 'demo-outside']) {
      expect(() => applyDemo(data, action, user)).toThrow('Somente Super Usuários');
    }
    const renamed = applyDemo(data, action, demoSuperIdentity.id);
    expect(renamed.super_users[0]).toEqual({ ...data.super_users[0], name: 'Sofia Silva' });
    expect(renamed.members).toEqual(data.members);
    expect(() => applyDemo(data, { ...action, name: ' ' }, demoSuperIdentity.id)).toThrow();
    expect(() => applyDemo(data, { ...action, user_id: 'u5' }, demoSuperIdentity.id)).toThrow(
      'Super Usuário não encontrado',
    );
  });
});
