import type { Data } from '../types';

export const demoIdentity = {
  id: 'demo-user',
  name: 'Gabriel Oliveira',
  email: 'gabriel@exemplo.com',
};
export const demoSuperIdentity = {
  id: 'demo-super',
  name: 'Sofia Administradora',
  email: 'sofia@exemplo.com',
};
export const demoProfiles = [
  { ...demoIdentity, label: 'Administrador' },
  { ...demoSuperIdentity, label: 'Super Usuário' },
  { id: 'u5', name: 'Beatriz Lima', email: 'bia@exemplo.com', label: 'Membro' },
  {
    id: 'demo-outside',
    name: 'Visitante',
    email: 'visitante@exemplo.com',
    label: 'Sem ministério',
  },
];
export function makeDemo(): Data {
  const sunday = new Date();
  sunday.setDate(sunday.getDate() + ((7 - sunday.getDay()) % 7 || 7));
  sunday.setHours(18, 0, 0, 0);
  const at = (days: number, hour = 18) => {
    const d = new Date(sunday);
    d.setDate(d.getDate() + days);
    d.setHours(hour);
    return d.toISOString();
  };
  return {
    is_super_user: false,
    super_users: [
      {
        user_id: demoSuperIdentity.id,
        name: demoSuperIdentity.name,
        email: demoSuperIdentity.email,
      },
    ],
    ministries: [
      {
        id: 'm1',
        name: 'Louvor • Igreja Esperança',
        description: 'Servindo juntos, com propósito.',
        self_availability: true,
      },
      {
        id: 'm2',
        name: 'Comunidade da Graça',
        description: 'Uma só voz, um só coração.',
        self_availability: false,
      },
    ],
    roles: [
      { id: 'r1', ministry_id: 'm1', name: 'Vocal' },
      { id: 'r2', ministry_id: 'm1', name: 'Guitarra' },
      { id: 'r3', ministry_id: 'm1', name: 'Teclado' },
      { id: 'r4', ministry_id: 'm1', name: 'Bateria' },
      { id: 'r5', ministry_id: 'm1', name: 'Contrabaixo' },
      { id: 'r6', ministry_id: 'm2', name: 'Vocal' },
    ],
    members: [
      {
        id: 'p1',
        ministry_id: 'm1',
        user_id: 'demo-user',
        name: 'Gabriel Oliveira',
        email: 'gabriel@exemplo.com',
        permission: 'admin',
        role_ids: ['r2', 'r1'],
      },
      {
        id: 'p2',
        ministry_id: 'm1',
        user_id: 'u2',
        name: 'Ana Carolina',
        email: 'ana@exemplo.com',
        permission: 'member',
        role_ids: ['r1'],
      },
      {
        id: 'p3',
        ministry_id: 'm1',
        user_id: 'u3',
        name: 'Lucas Martins',
        email: 'lucas@exemplo.com',
        permission: 'member',
        role_ids: ['r3'],
      },
      {
        id: 'p4',
        ministry_id: 'm1',
        user_id: 'u4',
        name: 'Pedro Santos',
        email: 'pedro@exemplo.com',
        permission: 'member',
        role_ids: ['r4'],
      },
      {
        id: 'p5',
        ministry_id: 'm1',
        user_id: 'u5',
        name: 'Beatriz Lima',
        email: 'bia@exemplo.com',
        permission: 'member',
        role_ids: ['r1'],
      },
      {
        id: 'p6',
        ministry_id: 'm1',
        user_id: 'u6',
        name: 'Rafael Costa',
        email: 'rafael@exemplo.com',
        permission: 'member',
        role_ids: ['r5'],
      },
      {
        id: 'p7',
        ministry_id: 'm2',
        user_id: 'demo-user',
        name: 'Gabriel Oliveira',
        email: 'gabriel@exemplo.com',
        permission: 'admin',
        role_ids: ['r6'],
      },
    ],
    songs: [
      {
        id: 's1',
        ministry_id: 'm1',
        title: 'Bondade de Deus',
        artist: 'Isaías Saad',
        musical_key: 'G',
        url: '',
      },
      {
        id: 's2',
        ministry_id: 'm1',
        title: 'A Casa É Sua',
        artist: 'Casa Worship',
        musical_key: 'A',
        url: '',
      },
      {
        id: 's3',
        ministry_id: 'm1',
        title: 'Aquieta Minh’alma',
        artist: 'Ministério Zoe',
        musical_key: 'D',
        url: '',
      },
      {
        id: 's4',
        ministry_id: 'm1',
        title: 'Ousado Amor',
        artist: 'Isaias Saad',
        musical_key: 'F#',
        url: '',
      },
    ],
    events: [
      {
        id: 'e1',
        ministry_id: 'm1',
        title: 'Culto de celebração',
        starts_at: at(0),
        ends_at: at(0, 20),
        notes:
          'Encontro da equipe às 17h para passagem de som. Vamos preparar nossos corações para servir juntos!',
        song_ids: ['s1', 's2', 's3'],
        series_id: null,
      },
      {
        id: 'e2',
        ministry_id: 'm1',
        title: 'Ensaio da equipe',
        starts_at: at(3, 19),
        ends_at: at(3, 21),
        notes: 'Trazer os arranjos das músicas do próximo domingo.',
        song_ids: ['s1', 's4'],
        series_id: null,
      },
      {
        id: 'e3',
        ministry_id: 'm1',
        title: 'Culto de celebração',
        starts_at: at(7),
        ends_at: at(7, 20),
        notes: '',
        song_ids: ['s2', 's4'],
        series_id: null,
      },
    ],
    assignments: [
      {
        id: 'a1',
        ministry_id: 'm1',
        event_id: 'e1',
        member_id: 'p1',
        user_id: 'demo-user',
        role_id: 'r2',
        status: 'pending',
      },
      {
        id: 'a2',
        ministry_id: 'm1',
        event_id: 'e1',
        member_id: 'p2',
        user_id: 'u2',
        role_id: 'r1',
        status: 'confirmed',
      },
      {
        id: 'a3',
        ministry_id: 'm1',
        event_id: 'e1',
        member_id: 'p3',
        user_id: 'u3',
        role_id: 'r3',
        status: 'confirmed',
      },
      {
        id: 'a4',
        ministry_id: 'm1',
        event_id: 'e1',
        member_id: 'p4',
        user_id: 'u4',
        role_id: 'r4',
        status: 'pending',
      },
      {
        id: 'a5',
        ministry_id: 'm1',
        event_id: 'e1',
        member_id: 'p6',
        user_id: 'u6',
        role_id: 'r5',
        status: 'confirmed',
      },
      {
        id: 'a6',
        ministry_id: 'm1',
        event_id: 'e2',
        member_id: 'p1',
        user_id: 'demo-user',
        role_id: 'r2',
        status: 'confirmed',
      },
    ],
    availability: [],
  };
}
