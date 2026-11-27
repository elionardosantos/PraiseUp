import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { beforeAll, afterAll, describe, expect, it } from 'vitest';

const ids = {
  admin: '00000000-0000-4000-a000-000000000001',
  member: '00000000-0000-4000-a000-000000000002',
  outsider: '00000000-0000-4000-a000-000000000003',
  super: '00000000-0000-4000-a000-000000000004',
  candidate: '00000000-0000-4000-a000-000000000005',
  m1: '10000000-0000-4000-a000-000000000001',
  m2: '10000000-0000-4000-a000-000000000002',
  role1: '20000000-0000-4000-a000-000000000001',
  role2: '20000000-0000-4000-a000-000000000002',
  person1: '30000000-0000-4000-a000-000000000001',
  person2: '30000000-0000-4000-a000-000000000002',
  event1: '40000000-0000-4000-a000-000000000001',
  event2: '40000000-0000-4000-a000-000000000002',
  assignment1: '50000000-0000-4000-a000-000000000001',
  assignment2: '50000000-0000-4000-a000-000000000002',
};
let db: PGlite;
async function asUser(user: string, sql: string, params: unknown[] = []) {
  await db.exec(
    `reset role; set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false);`,
  );
  return db.query(sql, params);
}

beforeAll(async () => {
  db = new PGlite({ extensions: { btree_gist } });
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth;
    create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;
    insert into auth.users(id, email, email_confirmed_at) values
      ('${ids.admin}', 'admin@example.com', now()), ('${ids.member}', 'member@example.com', now()), ('${ids.outsider}', 'outside@example.com', now()),
      ('${ids.super}', 'super@example.com', now()), ('${ids.candidate}', 'candidate@example.com', now());
  `);
  await db.exec(readFileSync('supabase/migrations/202611270001_initial.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/202611270002_rename_super_user.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/202611270003_event_roles.sql', 'utf8'));
  await db.query('insert into private.super_users(user_id) values ($1)', [ids.super]);
  await asUser(
    ids.super,
    `select public.create_ministry_with_admin($1, 'Esperança', '', 'Admin', 'admin@example.com');`,
    [ids.m1],
  );
  await asUser(
    ids.super,
    `select public.create_ministry_with_admin($1, 'Graça', '', 'Admin', 'admin@example.com');`,
    [ids.m2],
  );
  await asUser(
    ids.admin,
    `insert into public.roles(id, ministry_id, name) values ($1, $2, 'Vocal'), ($3, $4, 'Vocal')`,
    [ids.role1, ids.m1, ids.role2, ids.m2],
  );
  await asUser(
    ids.admin,
    `select public.add_ministry_invite($1, $2, 'Membro', 'member@example.com', 'member', array[$3::uuid])`,
    [ids.person1, ids.m1, ids.role1],
  );
  await asUser(
    ids.admin,
    `select public.add_ministry_invite($1, $2, 'Membro', 'member@example.com', 'member', array[$3::uuid])`,
    [ids.person2, ids.m2, ids.role2],
  );
  await asUser(ids.admin, 'select public.create_events($1::jsonb)', [
    JSON.stringify([
      {
        id: ids.event1,
        ministry_id: ids.m1,
        title: 'Culto Esperança',
        starts_at: '2027-01-03T18:00:00Z',
        ends_at: '2027-01-03T20:00:00Z',
        song_ids: [],
      },
      {
        id: ids.event2,
        ministry_id: ids.m2,
        title: 'Culto Graça',
        starts_at: '2027-01-03T19:00:00Z',
        ends_at: '2027-01-03T21:00:00Z',
        song_ids: [],
      },
    ]),
  ]);
  await db.exec('reset role;');
}, 60_000);
afterAll(async () => {
  await db?.close();
});

describe('funções necessárias do evento', () => {
  it('persiste funções na criação e edição do evento', async () => {
    const eventId = '40000000-0000-4000-a000-000000000099';
    await asUser(ids.admin, 'select public.create_events($1::jsonb)', [
      JSON.stringify([
        {
          id: eventId,
          ministry_id: ids.m1,
          title: 'Evento com funções',
          starts_at: '2028-01-01T18:00:00Z',
          ends_at: '2028-01-01T20:00:00Z',
          song_ids: [],
          role_ids: [ids.role1],
        },
      ]),
    ]);
    const result = await asUser(ids.admin, 'select role_ids from public.events where id = $1', [
      eventId,
    ]);
    expect(result.rows[0]).toEqual({ role_ids: [ids.role1] });
    await expect(
      asUser(ids.admin, 'update public.events set role_ids = array[$1::uuid] where id = $2', [
        ids.role2,
        eventId,
      ]),
    ).rejects.toThrow('não pertence');
    await expect(
      asUser(
        ids.admin,
        'update public.events set role_ids = array[$1::uuid, $1::uuid] where id = $2',
        [ids.role1, eventId],
      ),
    ).rejects.toThrow('repetidas');
    await asUser(ids.admin, 'update public.events set role_ids = $1::uuid[] where id = $2', [
      [],
      eventId,
    ]);
    await asUser(ids.admin, 'select public.delete_event($1, false)', [eventId]);
  });
});

describe('renomeação de Super Usuários', () => {
  it('permite renomear sem alterar e-mail, acesso ou outros metadados', async () => {
    await db.exec('reset role');
    await db.query(
      'update auth.users set raw_user_meta_data = \'{"custom": true}\'::jsonb where id=$1',
      [ids.super],
    );
    await asUser(ids.super, 'select public.rename_super_user($1, $2)', [
      ids.super,
      ' Sofia Silva ',
    ]);
    const access = await asUser(ids.super, 'select public.get_global_access() as access');
    expect(access.rows[0].access).toMatchObject({
      is_super_user: true,
      super_users: [{ user_id: ids.super, name: 'Sofia Silva', email: 'super@example.com' }],
    });
    await db.exec('reset role');
    const metadata = await db.query('select raw_user_meta_data from auth.users where id=$1', [
      ids.super,
    ]);
    expect(metadata.rows[0].raw_user_meta_data).toEqual({ custom: true, full_name: 'Sofia Silva' });
  });

  it('bloqueia administradores, membros, nomes inválidos e alvos sem acesso global', async () => {
    for (const user of [ids.admin, ids.member, ids.outsider]) {
      await expect(
        asUser(user, 'select public.rename_super_user($1, $2)', [ids.super, 'Inválido']),
      ).rejects.toThrow('Somente Super Usuários');
    }
    for (const name of ['', ' ', 'A', 'A'.repeat(201), null]) {
      await expect(
        asUser(ids.super, 'select public.rename_super_user($1, $2)', [ids.super, name]),
      ).rejects.toThrow('pelo menos 2');
    }
    await expect(
      asUser(ids.super, 'select public.rename_super_user($1, $2)', [ids.member, 'Outro nome']),
    ).rejects.toThrow('Super Usuário não encontrado');
  });
});

describe('renomeação de membros', () => {
  it('permite editar o próprio nome pela função sem alterar outro vínculo ou permissões', async () => {
    await asUser(ids.member, 'select public.update_own_member_name($1, $2)', [
      ids.person1,
      ' Novo nome ',
    ]);
    expect(
      (
        await asUser(ids.member, 'select name, permission from public.members where id=$1', [
          ids.person1,
        ])
      ).rows,
    ).toEqual([{ name: 'Novo nome', permission: 'member' }]);
    expect(
      (await asUser(ids.member, 'select name from public.members where id=$1', [ids.person2])).rows,
    ).toEqual([{ name: 'Membro' }]);
    await expect(
      asUser(ids.outsider, 'select public.update_own_member_name($1, $2)', [
        ids.person1,
        'Proibido',
      ]),
    ).rejects.toThrow('próprio nome');
    await expect(
      asUser(ids.member, 'select public.update_own_member_name($1, $2)', [ids.person1, ' ']),
    ).rejects.toThrow();
    await asUser(ids.member, 'select public.update_own_member_name($1, $2)', [
      ids.person1,
      'Membro',
    ]);
  });

  it('permite ao administrador renomear apenas o vínculo do ministério escolhido', async () => {
    const before = await asUser(ids.admin, 'select * from public.members where id=$1', [
      ids.person1,
    ]);
    await asUser(ids.admin, 'update public.members set name=$1 where id=$2', [
      'Nome atualizado',
      ids.person1,
    ]);
    expect(
      (await asUser(ids.admin, 'select * from public.members where id=$1', [ids.person1])).rows,
    ).toEqual([{ ...before.rows[0], name: 'Nome atualizado' }]);
    expect(
      (await asUser(ids.admin, 'select name from public.members where id=$1', [ids.person2])).rows,
    ).toEqual([{ name: 'Membro' }]);
    await asUser(ids.admin, 'update public.members set name=$1 where id=$2', [
      'Membro',
      ids.person1,
    ]);
  });

  it('não permite ao membro renomear o próprio vínculo', async () => {
    const result = await asUser(
      ids.member,
      "update public.members set name='Não autorizado' where id=$1 returning id",
      [ids.person1],
    );
    expect(result.rows).toEqual([]);
    expect(
      (await asUser(ids.member, 'select name from public.members where id=$1', [ids.person1])).rows,
    ).toEqual([{ name: 'Membro' }]);
  });
});

describe.sequential('Super Usuários e gestão global', () => {
  const ministry = '10000000-0000-4000-a000-000000000003';
  const role = '20000000-0000-4000-a000-000000000003';
  const event = '40000000-0000-4000-a000-000000000005';
  const song = '60000000-0000-4000-a000-000000000001';
  let member: string;

  it('nega criação e exclusão de ministérios a administradores e membros, inclusive pela API antiga', async () => {
    for (const user of [ids.admin, ids.member, ids.outsider]) {
      await expect(
        asUser(user, "select public.create_ministry(gen_random_uuid(), 'Proibido', '')"),
      ).rejects.toThrow('Somente Super Usuários');
      await expect(
        asUser(
          user,
          "select public.create_ministry_with_admin(gen_random_uuid(), 'Proibido', '', 'Admin', 'admin@example.com')",
        ),
      ).rejects.toThrow('Somente Super Usuários');
      await expect(
        asUser(user, "select public.delete_ministry($1, 'Esperança')", [ids.m1]),
      ).rejects.toThrow('Somente Super Usuários');
    }
  });

  it('não permite autopromoção, escrita direta ou permissões vindas de metadados', async () => {
    await db.exec(
      `reset role; update auth.users set raw_user_meta_data='{"is_super_user":true,"role":"super_user"}' where id='${ids.admin}';`,
    );
    expect((await asUser(ids.admin, 'select public.get_global_access() as access')).rows).toEqual([
      { access: { is_super_user: false, super_users: [] } },
    ]);
    await expect(
      asUser(ids.admin, "select public.grant_super_user('admin@example.com')"),
    ).rejects.toThrow('Somente Super Usuários');
    await expect(
      asUser(ids.admin, 'select public.revoke_super_user($1)', [ids.super]),
    ).rejects.toThrow('Somente Super Usuários');
    await expect(
      asUser(ids.admin, 'insert into private.super_users(user_id) values ($1)', [ids.admin]),
    ).rejects.toThrow('permission denied');
    await expect(asUser(ids.super, 'delete from private.super_users')).rejects.toThrow(
      'permission denied',
    );
  });

  it('somente Super Usuários podem conceder e remover acesso, preservando o último', async () => {
    await expect(
      asUser(ids.super, "select public.grant_super_user('unknown@example.com')"),
    ).rejects.toThrow('A conta precisa existir');
    await asUser(ids.super, "select public.grant_super_user('CANDIDATE@example.com')");
    const granted = await asUser(ids.candidate, 'select public.get_global_access() as access');
    expect(
      (granted.rows[0] as { access: { is_super_user: boolean; super_users: unknown[] } }).access
        .is_super_user,
    ).toBe(true);
    expect(
      (granted.rows[0] as { access: { super_users: unknown[] } }).access.super_users,
    ).toHaveLength(2);
    await asUser(ids.super, 'select public.revoke_super_user($1)', [ids.candidate]);
    expect(
      (await asUser(ids.candidate, 'select public.get_global_access() as access')).rows,
    ).toEqual([{ access: { is_super_user: false, super_users: [] } }]);
    await expect(
      asUser(ids.super, 'select public.revoke_super_user($1)', [ids.super]),
    ).rejects.toThrow('pelo menos um Super Usuário');
  });

  it('cria ministério com administrador indicado sem vincular o Super Usuário', async () => {
    await asUser(
      ids.super,
      "select public.create_ministry_with_admin($1, 'Ministério Global', 'Descrição', 'Administrador escolhido', 'candidate@example.com')",
      [ministry],
    );
    const members = await asUser(
      ids.super,
      'select id, user_id, permission from public.members where ministry_id=$1',
      [ministry],
    );
    expect(members.rows).toHaveLength(1);
    expect(members.rows[0]).toMatchObject({ user_id: ids.candidate, permission: 'admin' });
    member = (members.rows[0] as { id: string }).id;
    expect(
      (await asUser(ids.admin, 'select id from public.ministries where id=$1', [ministry])).rows,
    ).toHaveLength(0);
    expect((await asUser(ids.candidate, 'select id from public.ministries')).rows).toHaveLength(1);
    expect((await asUser(ids.super, 'select id from public.ministries')).rows).toHaveLength(3);
  });

  it('gerencia todos os dados e confirmações sem vínculo, preservando as regras de horário', async () => {
    await asUser(
      ids.super,
      "update public.ministries set description='Editado globalmente', self_availability=false where id=$1",
      [ministry],
    );
    await asUser(
      ids.super,
      "insert into public.roles(id, ministry_id, name) values ($1, $2, 'Vocal')",
      [role, ministry],
    );
    await asUser(ids.super, 'update public.members set role_ids=array[$1::uuid] where id=$2', [
      role,
      member,
    ]);
    await asUser(
      ids.super,
      "insert into public.songs(id, ministry_id, title) values ($1, $2, 'Canção de teste')",
      [song, ministry],
    );
    await asUser(ids.super, 'select public.create_events($1::jsonb)', [
      JSON.stringify([
        {
          id: event,
          ministry_id: ministry,
          title: 'Evento global',
          starts_at: '2027-04-01T18:00Z',
          ends_at: '2027-04-01T20:00Z',
          song_ids: [song],
        },
      ]),
    ]);
    const assignment = crypto.randomUUID();
    await asUser(ids.super, 'select public.assign_member($1, $2, $3, $4)', [
      assignment,
      event,
      member,
      role,
    ]);
    await asUser(ids.super, "select public.respond_to_assignment($1, 'confirmed')", [assignment]);
    expect(
      (await asUser(ids.super, 'select status from public.assignments where id=$1', [assignment]))
        .rows,
    ).toEqual([{ status: 'confirmed' }]);
    await expect(
      asUser(ids.super, 'select public.create_availability($1::jsonb)', [
        JSON.stringify([
          {
            id: crypto.randomUUID(),
            ministry_id: ministry,
            member_id: member,
            starts_at: '2027-04-01T18:00Z',
            ends_at: '2027-04-01T19:00Z',
            reason: '',
          },
        ]),
      ]),
    ).rejects.toThrow('Existe uma escala');
    await asUser(ids.super, 'select public.create_availability($1::jsonb)', [
      JSON.stringify([
        {
          id: crypto.randomUUID(),
          ministry_id: ministry,
          member_id: member,
          starts_at: '2027-04-02T18:00Z',
          ends_at: '2027-04-02T19:00Z',
          reason: 'Privado',
        },
      ]),
    ]);
    expect(
      (
        await asUser(ids.super, 'select reason from public.availability where ministry_id=$1', [
          ministry,
        ])
      ).rows,
    ).toEqual([{ reason: 'Privado' }]);
    expect(
      (
        await asUser(ids.admin, 'select reason from public.availability where ministry_id=$1', [
          ministry,
        ])
      ).rows,
    ).toHaveLength(0);
  });

  it('exige confirmação exata e remove apenas o ministério escolhido, preservando contas', async () => {
    await expect(
      asUser(ids.super, "select public.delete_ministry($1, 'nome incorreto')", [ministry]),
    ).rejects.toThrow('nome exato');
    await asUser(ids.super, "select public.delete_ministry($1, 'Ministério Global')", [ministry]);
    for (const table of ['members', 'roles', 'songs', 'events', 'assignments', 'availability']) {
      expect(
        (await asUser(ids.super, `select id from public.${table} where ministry_id=$1`, [ministry]))
          .rows,
      ).toHaveLength(0);
    }
    expect((await asUser(ids.super, 'select id from public.ministries')).rows).toHaveLength(2);
    await db.exec('reset role;');
    expect((await db.query('select id from auth.users')).rows).toHaveLength(5);
    expect((await db.query('select user_id from private.super_users')).rows).toEqual([
      { user_id: ids.super },
    ]);
  });
});

describe.sequential('banco de dados e RLS', () => {
  it('aplica a migração e vincula automaticamente o convite a contas verificadas', async () => {
    const result = await asUser(ids.member, 'select id from public.ministries');
    expect(result.rows).toHaveLength(2);
  });
  it('isola todos os dados de usuários externos', async () => {
    for (const table of [
      'ministries',
      'members',
      'roles',
      'songs',
      'events',
      'assignments',
      'availability',
    ]) {
      const result = await asUser(ids.outsider, `select * from public.${table}`);
      expect(result.rows).toHaveLength(0);
    }
  });
  it('não permite criar convites sem ser administrador', async () => {
    await expect(
      asUser(
        ids.member,
        `select public.add_ministry_invite(gen_random_uuid(), $1, 'Outro membro', 'other@example.com', 'member', '{}')`,
        [ids.m1],
      ),
    ).rejects.toThrow('Somente administradores');
  });
  it('cria escala pendente e bloqueia conflito entre ministérios sem revelar detalhes', async () => {
    await asUser(ids.admin, 'select public.assign_member($1, $2, $3, $4)', [
      ids.assignment1,
      ids.event1,
      ids.person1,
      ids.role1,
    ]);
    const status = await asUser(ids.member, 'select status from public.assignments where id=$1', [
      ids.assignment1,
    ]);
    expect(status.rows).toEqual([{ status: 'pending' }]);
    await expect(
      asUser(ids.admin, 'select public.assign_member($1, $2, $3, $4)', [
        ids.assignment2,
        ids.event2,
        ids.person2,
        ids.role2,
      ]),
    ).rejects.toThrow('O membro já possui um compromisso neste horário.');
  });
  it('somente o próprio membro pode confirmar presença', async () => {
    await expect(
      asUser(ids.admin, "select public.respond_to_assignment($1, 'confirmed')", [ids.assignment1]),
    ).rejects.toThrow('Somente o membro');
    await asUser(ids.member, "select public.respond_to_assignment($1, 'confirmed')", [
      ids.assignment1,
    ]);
    const result = await asUser(ids.member, 'select status from public.assignments where id=$1', [
      ids.assignment1,
    ]);
    expect(result.rows).toEqual([{ status: 'confirmed' }]);
  });
  it('permite horários consecutivos e revalida edições de eventos', async () => {
    await asUser(
      ids.admin,
      "update public.events set starts_at='2027-01-03T20:00Z', ends_at='2027-01-03T22:00Z' where id=$1",
      [ids.event2],
    );
    await asUser(ids.admin, 'select public.assign_member($1, $2, $3, $4)', [
      ids.assignment2,
      ids.event2,
      ids.person2,
      ids.role2,
    ]);
    await expect(
      asUser(ids.admin, "update public.events set starts_at='2027-01-03T19:00Z' where id=$1", [
        ids.event2,
      ]),
    ).rejects.toThrow('compromisso');
    const event = await asUser(ids.admin, 'select starts_at from public.events where id=$1', [
      ids.event2,
    ]);
    expect(new Date(String((event.rows[0] as { starts_at: string }).starts_at)).toISOString()).toBe(
      '2027-01-03T20:00:00.000Z',
    );
  });
  it('respeita a configuração e mantém indisponibilidades privadas', async () => {
    await asUser(ids.admin, 'update public.ministries set self_availability=false where id=$1', [
      ids.m1,
    ]);
    const entries = [
      {
        id: crypto.randomUUID(),
        ministry_id: ids.m1,
        member_id: ids.person1,
        starts_at: '2027-02-01T10:00Z',
        ends_at: '2027-02-01T12:00Z',
        reason: 'Particular',
      },
    ];
    await expect(
      asUser(ids.member, 'select public.create_availability($1::jsonb)', [JSON.stringify(entries)]),
    ).rejects.toThrow('Sem permissão');
    await asUser(ids.admin, 'select public.create_availability($1::jsonb)', [
      JSON.stringify(entries),
    ]);
    expect((await asUser(ids.member, 'select reason from public.availability')).rows).toEqual([
      { reason: 'Particular' },
    ]);
    await asUser(
      ids.admin,
      `select public.add_ministry_invite(gen_random_uuid(), $1, 'Outro membro', 'outside@example.com', 'member', '{}')`,
      [ids.m1],
    );
    expect((await asUser(ids.outsider, 'select * from public.availability')).rows).toHaveLength(0);
    const attempt = await asUser(ids.member, 'delete from public.availability returning id');
    expect(attempt.rows).toHaveLength(0);
  });
  it('rejeita indisponibilidade em cima de escala e reverte um lote inteiro', async () => {
    const entries = [
      {
        id: crypto.randomUUID(),
        ministry_id: ids.m2,
        member_id: ids.person2,
        starts_at: '2027-03-01T10:00Z',
        ends_at: '2027-03-01T12:00Z',
        reason: 'Rollback',
      },
      {
        id: crypto.randomUUID(),
        ministry_id: ids.m1,
        member_id: ids.person1,
        starts_at: '2027-01-03T18:00Z',
        ends_at: '2027-01-03T19:00Z',
        reason: 'Conflito',
      },
    ];
    await expect(
      asUser(ids.admin, 'select public.create_availability($1::jsonb)', [JSON.stringify(entries)]),
    ).rejects.toThrow('Existe uma escala');
    expect(
      (await asUser(ids.admin, "select * from public.availability where reason='Rollback'")).rows,
    ).toHaveLength(0);
  });
  it('não permite remover a permissão do último administrador', async () => {
    await expect(
      asUser(
        ids.admin,
        "update public.members set permission='member' where ministry_id=$1 and user_id=$2",
        [ids.m1, ids.admin],
      ),
    ).rejects.toThrow('pelo menos um administrador');
  });
  it('rejeita operações administrativas anônimas', async () => {
    await db.exec('reset role; set role anon;');
    await expect(
      db.query("select public.create_ministry(gen_random_uuid(), 'Sem acesso', '')"),
    ).rejects.toThrow('permission denied');
    await expect(db.query('select * from public.ministries')).rejects.toThrow('permission denied');
  });
  it('não permite fabricar atribuições ou mover eventos entre ministérios', async () => {
    await expect(
      asUser(
        ids.admin,
        `insert into public.assignments(id, ministry_id, event_id, member_id, role_id, status) values (gen_random_uuid(), $1, $2, $3, $4, 'confirmed')`,
        [ids.m1, ids.event1, ids.person1, ids.role1],
      ),
    ).rejects.toThrow('permission denied');
    await expect(
      asUser(ids.admin, 'update public.events set ministry_id=$1 where id=$2', [
        ids.m2,
        ids.event1,
      ]),
    ).rejects.toThrow('permission denied');
    await expect(
      asUser(ids.admin, 'update public.members set user_id=$1 where id=$2', [
        ids.admin,
        ids.person1,
      ]),
    ).rejects.toThrow('permission denied');
  });
  it('não aceita funções de outro ministério', async () => {
    await expect(
      asUser(ids.admin, 'update public.members set role_ids=array[$1::uuid] where id=$2', [
        ids.role2,
        ids.person1,
      ]),
    ).rejects.toThrow('não pertence');
  });
  it('indisponibilidade não é global e bloqueia somente o ministério registrado', async () => {
    await asUser(ids.admin, 'select public.create_events($1::jsonb)', [
      JSON.stringify([
        {
          id: '40000000-0000-4000-a000-000000000003',
          ministry_id: ids.m2,
          title: 'Disponível em Graça',
          starts_at: '2027-02-01T10:00Z',
          ends_at: '2027-02-01T12:00Z',
          song_ids: [],
        },
        {
          id: '40000000-0000-4000-a000-000000000004',
          ministry_id: ids.m1,
          title: 'Indisponível em Esperança',
          starts_at: '2027-02-01T10:00Z',
          ends_at: '2027-02-01T12:00Z',
          song_ids: [],
        },
      ]),
    ]);
    await expect(
      asUser(ids.admin, 'select public.assign_member(gen_random_uuid(), $1, $2, $3)', [
        '40000000-0000-4000-a000-000000000004',
        ids.person1,
        ids.role1,
      ]),
    ).rejects.toThrow('indisponível');
    await asUser(ids.admin, 'select public.assign_member(gen_random_uuid(), $1, $2, $3)', [
      '40000000-0000-4000-a000-000000000003',
      ids.person2,
      ids.role2,
    ]);
  });
});
