import { expect, test } from '@playwright/test';

// Substitui somente o cliente Supabase; exercita a interface sem enviar e-mails reais.
test.beforeEach(async ({ page }) => {
  await page.route('**/src/lib/supabase.ts', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `
      import { makeDemo, demoIdentity } from '/src/lib/demo.ts';
      let listener;
      let session = JSON.parse(localStorage.getItem('auth-test-session') || 'null');
      const calls = [];
      window.authCalls = calls;
      const emit = (event) => {
        localStorage.setItem('auth-test-session', JSON.stringify(session));
        listener?.(event, session);
      };
      export const supabase = {
        auth: {
          getSession: async () => ({ data: { session } }),
          onAuthStateChange: (callback) => {
            listener = callback;
            return { data: { subscription: { unsubscribe() { listener = undefined; } } } };
          },
          signInWithOtp: async (args) => { calls.push(['link', args]); return {}; },
          resetPasswordForEmail: async (...args) => { calls.push(['recovery', ...args]); return {}; },
          signInWithPassword: async (args) => {
            calls.push(['password', args]);
            if (args.password === 'incorreta') return { error: new Error('E-mail ou senha incorretos.') };
            session = { user: { ...demoIdentity, user_metadata: { password_setup_complete: true } } };
            emit('SIGNED_IN');
            return {};
          },
          updateUser: async (args) => {
            calls.push(['update', args]);
            session.user.user_metadata = { ...session.user.user_metadata, ...args.data };
            emit('USER_UPDATED');
            return {};
          },
          signOut: async () => { session = null; emit('SIGNED_OUT'); return {}; },
        },
        rpc: async () => ({ data: { is_super_user: false, super_users: [] } }),
        from: (table) => ({ select: () => ({ order: () => ({ range: async () => ({ data: makeDemo()[table] }) }) }) }),
      };
    `,
    }),
  );
});

async function startSession(page: import('@playwright/test').Page, complete = false) {
  await page.addInitScript((complete) => {
    if (!localStorage.getItem('auth-test-session')) {
      localStorage.setItem(
        'auth-test-session',
        JSON.stringify({
          user: {
            id: 'test-user',
            email: 'teste@example.com',
            user_metadata: complete ? { password_setup_complete: true } : {},
          },
        }),
      );
    }
  }, complete);
}

for (const email of ['', 'teste@example.com']) {
  test(`ao entrar com senha, foca ${email ? 'a senha quando o e-mail está preenchido' : 'o e-mail quando está vazio'}`, async ({ page }) => {
    await page.goto('/');
    await page.getByLabel('Seu e-mail').fill(email);
    await page.getByRole('button', { name: 'Entrar com senha', exact: true }).click();
    await expect(page.getByLabel(email ? 'Senha' : 'Seu e-mail', { exact: true })).toBeFocused();
  });
}

test('envia link e permite alternar para senha e recuperação', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Seu e-mail').fill('teste@example.com');
  await page.getByRole('button', { name: 'Receber link de acesso', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Olhe sua caixa de entrada' })).toBeVisible();
  await page.getByRole('button', { name: 'Entrar com senha', exact: true }).click();
  await expect(page.getByLabel('Senha', { exact: true })).toBeFocused();
  await page.getByLabel('Senha', { exact: true }).fill('incorreta');
  await page.getByRole('button', { name: 'Entrar com senha', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('incorretos');
  await page.getByRole('button', { name: 'Esqueci minha senha' }).click();
  await page.getByRole('button', { name: 'Enviar link de redefinição' }).click();
  await expect(page.getByText('Se houver uma conta', { exact: false })).toBeVisible();
  const calls = await page.evaluate(
    () => (window as unknown as { authCalls: unknown[] }).authCalls,
  );
  const origin = new URL(page.url()).origin;
  expect(calls).toEqual([
    ['link', { email: 'teste@example.com', options: { emailRedirectTo: origin } }],
    ['password', { email: 'teste@example.com', password: 'incorreta' }],
    ['recovery', 'teste@example.com', { redirectTo: `${origin}/?auth=recovery` }],
  ]);
});

test('pula a senha e não repete a oferta após recarregar', async ({ page }) => {
  await startSession(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Pular por enquanto' }).click();
  await expect(page.getByText('Você ainda não participa de nenhum ministério.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Você ainda não participa de nenhum ministério.')).toBeVisible();
  expect(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem('auth-test-session')!).user.user_metadata,
    ),
  ).toEqual({ password_setup_complete: true });
});

test('valida confirmação e salva senha no primeiro acesso', async ({ page }) => {
  await startSession(page);
  await page.goto('/');
  await page.getByLabel('Nova senha', { exact: true }).fill('senha-segura');
  await page.getByLabel('Confirmar senha').fill('outra-senha');
  await page.getByRole('button', { name: 'Salvar senha' }).click();
  await expect(page.getByRole('alert')).toContainText('não coincidem');
  await page.getByLabel('Confirmar senha').fill('senha-segura');
  await page.getByRole('button', { name: 'Salvar senha' }).click();
  await expect(page.getByText('Você ainda não participa de nenhum ministério.')).toBeVisible();
});

test('link de recuperação abre redefinição mesmo com configuração concluída', async ({ page }) => {
  await startSession(page, true);
  await page.goto('/?auth=recovery');
  await expect(page.getByRole('heading', { name: 'Redefinir senha' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Pular por enquanto' })).toHaveCount(0);
  await page.getByLabel('Nova senha', { exact: true }).fill('nova-senha-segura');
  await page.getByLabel('Confirmar senha').fill('nova-senha-segura');
  await page.getByRole('button', { name: 'Salvar senha' }).click();
  await expect(page.getByText('Você ainda não participa de nenhum ministério.')).toBeVisible();
  await expect(page).toHaveURL('/');
});

test('entra com senha e permite alterá-la nas configurações', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Entrar com senha', exact: true }).click();
  await page.getByLabel('Seu e-mail').fill('teste@example.com');
  await page.getByLabel('Senha', { exact: true }).fill('senha-segura');
  await page.getByRole('button', { name: 'Entrar com senha', exact: true }).click();
  await expect(page.locator('h1')).toBeVisible();
  await page.goto('/configuracoes');
  await page.getByRole('tab', { name: 'Conta', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Senha da sua conta' })).toBeVisible();
  await page.getByLabel('Nova senha', { exact: true }).fill('nova-senha-segura');
  await page.getByLabel('Confirmar senha').fill('nova-senha-segura');
  await page.getByRole('button', { name: 'Salvar senha', exact: true }).click();
  await expect(page.getByRole('status')).toHaveText('Senha salva com sucesso.');
  await expect(page.getByLabel('Nova senha', { exact: true })).toHaveValue('');
});

test('solicita alteração do e-mail da conta com confirmação', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Entrar com senha', exact: true }).click();
  await page.getByLabel('Seu e-mail').fill('teste@example.com');
  await page.getByLabel('Senha', { exact: true }).fill('senha-segura');
  await page.getByRole('button', { name: 'Entrar com senha', exact: true }).click();
  await expect(page.locator('h1')).toBeVisible();
  await page.goto('/configuracoes');
  await page.getByRole('tab', { name: 'Conta', exact: true }).click();
  await page.getByLabel('E-mail', { exact: true }).fill('novo@example.com');
  await page.getByRole('button', { name: 'Salvar e-mail', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Confira seus e-mails');
  const calls = await page.evaluate(
    () => (window as unknown as { authCalls: unknown[] }).authCalls,
  );
  expect(calls).toContainEqual(['update', { email: 'novo@example.com' }]);
});
