import type { User } from '@supabase/supabase-js';

export function needsPasswordSetup(user: Pick<User, 'user_metadata'>) {
  return user.user_metadata.password_setup_complete !== true;
}

export function validatePassword(password: string, confirmation: string) {
  if (password.length < 8) throw new Error('Use uma senha com pelo menos 8 caracteres.');
  if (password !== confirmation) throw new Error('As senhas não coincidem.');
}
