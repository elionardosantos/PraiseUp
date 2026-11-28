import { expect, test } from '@playwright/test';

test('cria funções pendentes e seleciona membros pela função', async ({ page }) => {
  await page.goto('/agenda');
  await expect(page.locator('.auth-page, .app-shell')).toBeVisible();
  const explore = page.getByRole('button', { name: 'Explorar demonstração' });
  if (await explore.isVisible()) await explore.click();
  const menu = page.getByRole('button', { name: 'Abrir menu' });
  if (await menu.isVisible()) await menu.click();
  await page.locator('.main-nav').getByRole('link', { name: 'Agenda' }).click();
  const closeMenu = page.getByRole('button', { name: 'Fechar menu' });
  if (await closeMenu.isVisible()) await closeMenu.click();
  await page.getByRole('button', { name: 'Novo evento', exact: true }).click();
  await page.getByLabel('Nome do evento').fill('Evento com funções pendentes');
  await page.getByLabel('Início', { exact: true }).fill('2027-08-01T18:00');
  await page.getByLabel('Término', { exact: true }).fill('2027-08-01T20:00');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Selecione pelo menos uma função');
  await page.getByRole('checkbox', { name: 'Vocal', exact: true }).check();
  await page.getByRole('checkbox', { name: 'Bateria', exact: true }).check();
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('heading', { name: 'Evento com funções pendentes', exact: true }).click();
  await expect(page.getByText('Aguardando membro', { exact: true })).toHaveCount(2);
  await page.getByRole('button', { name: 'Escalar Vocal', exact: true }).click();
  await expect(page.getByLabel('Função', { exact: true })).toHaveValue('r1');
  await expect(page.getByRole('radio', { name: 'Lucas Martins' })).toHaveCount(0);
  await expect(page.getByRole('radio', { name: 'Beatriz Lima' })).toBeVisible();
  const memberRow = page
    .locator('.assignment-member-list .assignment-row')
    .filter({ hasText: 'Beatriz Lima' });
  const radioBounds = await memberRow.locator('input').boundingBox();
  const nameBounds = await memberRow.locator('strong').boundingBox();
  expect(radioBounds!.width).toBeLessThan(24);
  expect(nameBounds!.width).toBeGreaterThan(120);
  expect(await memberRow.evaluate((row) => row.scrollWidth <= row.clientWidth)).toBe(true);
  await page.getByPlaceholder('Buscar membro pelo nome…').fill('ninguém');
  await expect(page.getByText('Nenhum membro encontrado para esta função.')).toBeVisible();
  await page.getByPlaceholder('Buscar membro pelo nome…').fill('ana');
  await expect(page.getByRole('radio', { name: 'Beatriz Lima' })).toHaveCount(0);
  await page.getByRole('radio', { name: 'Ana Carolina' }).check();
  await page.getByRole('button', { name: 'Adicionar à escala', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Ana Carolina', { exact: true })).toBeVisible();
  await expect(page.getByText('Aguardando membro', { exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'Remover Ana Carolina da escala' }).click();
  await expect(page.getByText('Aguardando membro', { exact: true })).toHaveCount(2);
  await page.getByRole('button', { name: 'Adicionar função ao evento', exact: true }).click();
  await expect(
    page.getByLabel('Função', { exact: true }).getByRole('option', { name: 'Vocal', exact: true }),
  ).toHaveCount(0);
  await page.getByLabel('Função', { exact: true }).selectOption({ label: 'Teclado' });
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Escalar Teclado', exact: true })).toBeVisible();
  await expect(page.getByText('Aguardando membro', { exact: true })).toHaveCount(3);
});
