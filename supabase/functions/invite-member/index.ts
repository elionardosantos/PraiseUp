// Deploy with: supabase functions deploy invite-member
// JWT validation is performed with auth.getUser(), including newer signing keys.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { invitationRedirect } from './redirect.ts';

const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Content-Type': 'application/json' };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers });
  if (request.method !== 'POST') return reply({ error: 'Método não permitido.' }, 405);
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const secret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const authorization = request.headers.get('Authorization');
    if (!authorization?.startsWith('Bearer ')) return reply({ error: 'Entre na sua conta.' }, 401);
    const caller = createClient(url, anonKey, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
    const { data: { user }, error: authError } = await caller.auth.getUser(authorization.slice(7));
    if (authError || !user) return reply({ error: 'Sessão inválida.' }, 401);
    const body = await request.json();
    if (typeof body.email !== 'string' || typeof body.name !== 'string' || !Array.isArray(body.role_ids)) return reply({ error: 'Confira os dados do membro.' }, 400);
    const redirectTo = invitationRedirect(request.headers.get('Origin'), Deno.env.get('APP_URL'));
    if (!redirectTo) return reply({ error: 'Não foi possível identificar o endereço do aplicativo para o convite.' }, 400);
    const email = body.email.trim().toLowerCase();
    const { error } = await caller.rpc('add_ministry_invite', {
      p_id: body.id, p_ministry: body.ministry_id, p_name: body.name,
      p_email: email, p_permission: body.permission, p_roles: body.role_ids,
    });
    if (error) return reply({ error: error.code === '23505' ? 'Este e-mail já participa do ministério.' : error.message }, 400);
    // Only after the authenticated RPC authorizes and records the membership
    // may the service-role client send the email invitation.
    const server = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error: inviteError } = await server.auth.admin.inviteUserByEmail(email, {
      data: { full_name: body.name }, redirectTo,
    });
    if (inviteError) {
      if (inviteError.code === 'email_exists' || inviteError.code === 'user_already_exists') return reply({ ok: true });
      console.error('Invitation email failed:', inviteError.code);
      return reply({ ok: true, warning: 'Membro adicionado, mas o e-mail não foi enviado. Ele pode acessar pela tela de login usando o e-mail cadastrado. Confira o SMTP do Supabase.' });
    }
    return reply({ ok: true });
  } catch {
    return reply({ error: 'Não foi possível processar o convite.' }, 500);
  }
});
