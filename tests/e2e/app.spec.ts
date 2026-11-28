import { expect, test } from '@playwright/test';
import { makeDemo } from '../../src/lib/demo';

for (const { profile, canSeeAdmins } of [
  { profile: 'demo-user', canSeeAdmins: true },
  { profile: 'u5', canSeeAdmins: false },
]) {
  test(`identificação de administradores para ${canSeeAdmins ? 'administrador' : 'membro'}`, async ({ page }) => {
    await page.addInitScript((id) => {
      localStorage.setItem('iescala.demo.profile', id);
      localStorage.setItem('iescala.active', 'm1');
    }, profile);
    await page.goto('/equipe');
    await expect(page.locator('.auth-page, .app-shell')).toBeVisible();
    const explore = page.getByRole('button', { name: 'Explorar demonstração' });
    if (await explore.isVisible()) {
      await explore.click();
      const menu = page.getByRole('button', { name: 'Abrir menu' });
      if (await menu.isVisible()) await menu.click();
      await page.locator('.main-nav').getByRole('link', { name: 'Equipe', exact: true }).click();
    }
    await expect(page.getByRole('list', { name: 'Membros da equipe' })).toBeVisible();
    if (canSeeAdmins) {
      await expect(page.locator('.admin-tag').first()).toHaveText('Admin');
    } else {
      await expect(page.locator('.admin-tag')).toHaveCount(0);
    }
  });
}

test('exibe na sidebar e na saudação o nome cadastrado no ministério em vez do nome da autenticação', async ({ page }) => {
  const data = makeDemo();
  const member = data.members.find((m) => m.ministry_id === 'm1' && m.user_id === 'demo-user')!;
  member.name = 'Lucas Santos';
  await page.addInitScript((saved) => {
    localStorage.setItem('iescala.demo.v1', JSON.stringify(saved));
    localStorage.setItem('iescala.active', 'm1');
  }, data);
  await page.goto('/');
  await expect(page.locator('.auth-page, .app-shell')).toBeVisible();
  const explore = page.getByRole('button', { name: 'Explorar demonstração' });
  if (await explore.isVisible()) await explore.click();
  await expect(page.locator('.sidebar .profile strong')).toHaveText('Lucas Santos');
  await expect(page.locator('.sidebar .profile .avatar')).toHaveText('LS');
  await expect(page.getByRole('heading', { name: 'Olá, Lucas 👋', exact: true })).toBeVisible();
});

test('dashboard, navegação e layout sem rolagem horizontal', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  for (const path of [
    '/',
    '/agenda',
    '/equipe',
    '/repertorio',
    '/disponibilidade',
    '/configuracoes',
  ]) {
    await page.goto(path);
    await expect(page.locator('h1')).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBe(true);
  }
  expect(errors).toEqual([]);
});

test('confirma presença e persiste após recarregar', async ({ page }) => {
  await page.goto('/eventos/e1');
  await page.getByRole('button', { name: 'Confirmar presença' }).click();
  await expect(page.getByRole('button', { name: 'Confirmar presença' })).toBeDisabled();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Confirmar presença' })).toBeDisabled();
});

test('aplica a paleta laranja sem alterar as cores dos status', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.sidebar')).toHaveCSS('background-color', 'rgb(81, 35, 15)');
  await expect(page.getByRole('button', { name: 'Novo evento' })).toHaveCSS(
    'background-color',
    'rgb(196, 81, 22)',
  );
  await expect(page.locator('.event-date').first()).toHaveCSS(
    'background-color',
    'rgb(255, 241, 227)',
  );
  await expect(page.locator('.badge.confirmed').first()).toHaveCSS(
    'background-color',
    'rgb(234, 243, 230)',
  );
});

test('não exibe os blocos promocionais removidos', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.locator('.purpose-card, .welcome-banner')).toHaveCount(0);
  for (const message of [
    'Mais organização.',
    'Mais tempo para servir.',
    'Juntos, em um só propósito.',
    'UM SÓ PROPÓSITO',
    'Sua equipe.',
    'Em perfeita sintonia.',
    'Cuide dos detalhes. Compartilhe o repertório.',
    'Deixe mais espaço para o que realmente importa.',
  ]) {
    await expect(page.getByText(message, { exact: true })).toHaveCount(0);
  }
  await expect(page.locator('.stats-grid')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Novo evento' })).toBeVisible();
});

test('mantém textos legíveis em desktop e celular', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.page-heading p')).toHaveCSS('font-size', '16px');
  await expect(page.locator('.stat-label').first()).toHaveCSS('font-size', '14px');
  await expect(page.locator('.event-card h3').first()).toHaveCSS('font-size', '18px');
  await expect(page.locator('.event-card .badge').first()).toHaveCSS('font-size', '12px');

  await page.goto('/repertorio');
  await page.getByRole('button', { name: 'Adicionar música' }).click();
  await expect(page.getByLabel('Nome da música')).toHaveCSS('font-size', '16px');
  await expect(page.locator('.modal .field > label').first()).toHaveCSS('font-size', '14px');
  await expect(page.getByRole('button', { name: 'Salvar', exact: true })).toHaveCSS(
    'font-size',
    '14px',
  );
});

test('cria música e evento recorrente com repertório e observações', async ({ page }) => {
  await page.goto('/repertorio');
  await page.getByRole('button', { name: 'Adicionar música' }).click();
  await page.getByLabel('Nome da música').fill('Grande é o Senhor');
  await page.getByLabel('Artista / Ministério').fill('Adhemar de Campos');
  await page.getByLabel('Tom', { exact: true }).selectOption('D');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByText('Grande é o Senhor', { exact: true })).toBeVisible();
  await page.goto('/agenda');
  await page.getByRole('button', { name: 'Novo evento' }).click();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    ),
  ).toBe(true);
  await page.getByLabel('Nome do evento').fill('Encontro especial');
  await page.getByRole('checkbox', { name: 'Vocal', exact: true }).check();
  await page.getByLabel('Início', { exact: true }).fill('2027-05-02T18:00');
  await page.getByLabel('Término', { exact: true }).fill('2027-05-02T20:00');
  await page.getByLabel('Repetir', { exact: true }).selectOption('weekly');
  await page.getByLabel('Número de encontros').fill('3');
  await page.getByLabel('Observações', { exact: true }).fill('Passagem de som às 17h.');
  await page.getByRole('button', { name: 'Grande é o Senhor' }).click();
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Todos', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Encontro especial' })).toHaveCount(3);
  await page
    .getByRole('link')
    .filter({ has: page.getByRole('heading', { name: 'Encontro especial' }) })
    .first()
    .click();
  await expect(page.getByText('Passagem de som às 17h.', { exact: true })).toBeVisible();
  await expect(page.getByText('Grande é o Senhor', { exact: true })).toBeVisible();
});

test('adiciona membro com função e monta escala', async ({ page }) => {
  await page.goto('/equipe');
  await page.getByRole('button', { name: 'Convidar membro' }).click();
  await page.getByLabel('Nome completo').fill('Mariana Teste');
  await page.getByLabel('E-mail', { exact: true }).fill('mariana@example.com');
  await page.getByRole('checkbox', { name: 'Vocal', exact: true }).check();
  await page.getByRole('button', { name: 'Adicionar e convidar' }).click();
  await expect(page.getByRole('heading', { name: 'Mariana Teste' })).toBeVisible();
  await page.goto('/eventos/e1');
  await page.getByRole('button', { name: 'Escalar', exact: true }).click();
  await page.getByLabel('Função', { exact: true }).selectOption('r1');
  await page.getByLabel('Membro', { exact: true }).selectOption({ label: 'Mariana Teste' });
  await page.getByRole('button', { name: 'Adicionar à escala', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Mariana Teste', { exact: true })).toBeVisible();
});

test('exibe equipe em lista e mantém busca e filtro por função', async ({ page }) => {
  await page.goto('/equipe');
  const list = page.getByRole('list', { name: 'Membros da equipe' });
  await expect(list).toBeVisible();
  await expect(page.locator('.member-card')).toHaveCount(0);
  const rows = list.getByRole('listitem');
  expect(await rows.count()).toBeGreaterThan(1);
  const bounds = await rows.evaluateAll((items) =>
    items.map((item) => {
      const { x, y, width, height } = item.getBoundingClientRect();
      return { x, y, width, height };
    }),
  );
  for (let i = 1; i < bounds.length; i++) {
    expect(bounds[i].x).toBe(bounds[0].x);
    expect(bounds[i].width).toBe(bounds[0].width);
    expect(bounds[i].y).toBeGreaterThanOrEqual(bounds[i - 1].y + bounds[i - 1].height);
  }
  await page.getByRole('textbox', { name: 'Buscar por nome ou e-mail…' }).fill('Ana Carolina');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('Ana Carolina');
  await page.getByRole('textbox', { name: 'Buscar por nome ou e-mail…' }).clear();
  await page.getByLabel('Filtrar por função').selectOption('r1');
  for (const row of await rows.all()) {
    await expect(row.locator('.role-tags')).toContainText('Vocal');
  }
});

test('administrador renomeia membro e mantém o nome após recarregar', async ({ page }) => {
  await page.goto('/equipe');
  const row = page
    .getByRole('list', { name: 'Membros da equipe' })
    .getByRole('listitem')
    .filter({ hasText: 'Ana Carolina' });
  await row.getByRole('button', { name: 'Editar membro' }).click();
  await page.getByLabel('Nome completo').fill('Ana Carolina Silva');
  await expect(page.getByLabel('E-mail', { exact: true })).toHaveAttribute('readonly', '');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: 'Ana Carolina Silva', exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'Ana Carolina Silva', exact: true }),
  ).toBeVisible();
  await page.goto('/eventos/e1');
  await expect(page.getByText('Ana Carolina Silva', { exact: true })).toBeVisible();
});

test('registra indisponibilidade em vários ministérios', async ({ page }) => {
  await page.goto('/disponibilidade');
  await page.getByRole('button', { name: 'Registrar período' }).first().click();
  await page.getByLabel('Início', { exact: true }).fill('2027-06-10T08:00');
  await page.getByLabel('Término', { exact: true }).fill('2027-06-12T20:00');
  await page.getByLabel('Motivo (opcional)').fill('Viagem em família');
  await page.getByRole('checkbox', { name: 'Comunidade da Graça' }).check();
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByText('Viagem em família', { exact: true })).toBeVisible();
  const ministries = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('iescala.demo.v1')!).availability.map(
      (a: { ministry_id: string }) => a.ministry_id,
    ),
  );
  expect(ministries).toEqual(['m1', 'm2']);
});

test('configura política de indisponibilidade e acessa menu mobile', async ({ page }, testInfo) => {
  await page.goto('/configuracoes');
  await page.getByRole('tab', { name: 'Ministério', exact: true }).click();
  await page.getByRole('radio', { name: 'Somente administradores' }).check();
  await page.getByRole('button', { name: 'Salvar configurações' }).click();
  await page.reload();
  await page.getByRole('tab', { name: 'Ministério', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Somente administradores' })).toBeChecked();
  if (testInfo.project.name === 'mobile') {
    await page.getByRole('button', { name: 'Abrir menu' }).click();
    await expect(page.locator('.sidebar')).toBeInViewport();
    await page.getByRole('button', { name: 'Fechar menu' }).click();
    await expect(page.locator('.sidebar')).not.toBeInViewport();
  }
});

test('separa configurações do ministério e da conta em abas', async ({ page }) => {
  await page.goto('/configuracoes');
  await expect(page.getByRole('tablist', { name: 'Configurações' }).getByRole('tab')).toHaveText([
    'Conta',
    'Ministério',
  ]);
  await expect(page.getByRole('tab', { name: 'Conta', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByRole('heading', { name: 'Seu nome', exact: true })).toBeVisible();
  await expect(page.getByLabel('E-mail', { exact: true })).toHaveValue('gabriel@exemplo.com');
  await expect(page.getByRole('heading', { name: 'Senha da sua conta' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Sobre o ministério' })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Ministério', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sobre o ministério' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Registro de indisponibilidades' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Seu nome', exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Nome do ministério', { exact: true })).toBeVisible();
});

test('membro acessa apenas configurações pessoais e edita o próprio nome', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Perfil de demonstração').selectOption('u5');
  await page.goto('/configuracoes');
  await expect(page.getByRole('tab', { name: 'Conta', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Ministério', exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Seu nome', exact: true })).toBeVisible();
  await expect(page.getByLabel('Nome do ministério', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Registro de indisponibilidades' })).toHaveCount(
    0,
  );
  await expect(page.getByRole('button', { name: 'Salvar configurações' })).toHaveCount(0);
  await page.getByLabel('Seu nome', { exact: true }).fill('Beatriz Silva');
  await page.getByRole('button', { name: 'Salvar nome', exact: true }).click();
  await expect(page.getByText('Nome atualizado com sucesso.', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Seu nome', { exact: true })).toHaveValue('Beatriz Silva');
  await page.goto('/equipe');
  await expect(
    page.getByRole('heading', { name: 'Beatriz Silva (você)', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editar membro' })).toHaveCount(0);
});
