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
  await page.getByRole('button', { name: 'Vocal', exact: true }).click();
  await expect(page.getByLabel('Função', { exact: true })).toHaveValue('r1');
  await expect(
    page.getByLabel('Membro', { exact: true }).getByRole('option', { name: 'Lucas Martins' }),
  ).toHaveCount(0);
  await page.getByLabel('Membro', { exact: true }).selectOption('p2');
  await page.getByRole('button', { name: 'Adicionar à escala', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Ana Carolina', { exact: true })).toBeVisible();
  await expect(page.getByText('Aguardando membro', { exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'Remover Ana Carolina da escala' }).click();
  await expect(page.getByText('Aguardando membro', { exact: true })).toHaveCount(2);
});
