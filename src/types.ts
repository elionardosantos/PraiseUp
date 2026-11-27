export type Permission = 'admin' | 'member';
export type Attendance = 'pending' | 'confirmed' | 'declined';
export type Ministry = {
  id: string;
  name: string;
  description: string;
  self_availability: boolean;
};
export type Member = {
  id: string;
  ministry_id: string;
  user_id: string | null;
  name: string;
  email: string;
  permission: Permission;
  role_ids: string[];
};
export type Role = { id: string; ministry_id: string; name: string };
export type Song = {
  id: string;
  ministry_id: string;
  title: string;
  artist: string;
  musical_key: string;
  url: string;
};
export type Event = {
  id: string;
  ministry_id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  notes: string;
  song_ids: string[];
  role_ids?: string[];
  series_id: string | null;
};
export type Assignment = {
  id: string;
  ministry_id: string;
  event_id: string;
  member_id: string;
  user_id: string | null;
  role_id: string;
  status: Attendance;
};
export type Availability = {
  id: string;
  ministry_id: string;
  member_id: string;
  starts_at: string;
  ends_at: string;
  reason: string;
};
export type Data = {
  is_super_user: boolean;
  super_users: SuperUser[];
  ministries: Ministry[];
  members: Member[];
  roles: Role[];
  songs: Song[];
  events: Event[];
  assignments: Assignment[];
  availability: Availability[];
};
export type Identity = { id: string; name: string; email: string };
export type SuperUser = { user_id: string; name: string; email: string };
