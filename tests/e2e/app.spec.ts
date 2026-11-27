import { expect, test } from '@playwright/test';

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
  await page.getByRole('radio', { name: 'Somente administradores' }).check();
  await page.getByRole('button', { name: 'Salvar configurações' }).click();
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Somente administradores' })).toBeChecked();
  if (testInfo.project.name === 'mobile') {
    await page.getByRole('button', { name: 'Abrir menu' }).click();
    await expect(page.locator('.sidebar')).toBeInViewport();
    await page.getByRole('button', { name: 'Fechar menu' }).click();
    await expect(page.locator('.sidebar')).not.toBeInViewport();
  }
});
