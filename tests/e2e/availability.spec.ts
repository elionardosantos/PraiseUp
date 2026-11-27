import { expect, test } from '@playwright/test';
import { makeDemo } from '../../src/lib/demo';

test('registra dias inteiros recorrentes e mantém após recarregar', async ({ page }) => {
  await page.addInitScript((data) => {
    if (!localStorage.getItem('iescala.demo.v1'))
      localStorage.setItem('iescala.demo.v1', JSON.stringify(data));
    localStorage.setItem('iescala.active', 'm1');
  }, makeDemo());
  await page.goto('/disponibilidade');
  await expect(page.locator('.auth-page, .app-shell')).toBeVisible();
  const explore = page.getByRole('button', { name: 'Explorar demonstração' });
  if (await explore.isVisible()) {
    await explore.click();
    const menu = page.getByRole('button', { name: 'Abrir menu' });
    if (await menu.isVisible()) await menu.click();
    await page.locator('.main-nav').getByRole('link', { name: 'Indisponibilidades' }).click();
  }
  const closeMenu = page.getByRole('button', { name: 'Fechar menu' });
  if (await closeMenu.isVisible()) await closeMenu.click();
  await page.getByRole('button', { name: 'Registrar período' }).first().click();
  await page.getByLabel('Início', { exact: true }).fill('2027-05-02T09:00');
  await page.getByLabel('Término', { exact: true }).fill('2027-05-02T11:00');
  await page.getByLabel('Dia inteiro', { exact: true }).check();
  await expect(page.getByLabel('Início', { exact: true })).toHaveValue('2027-05-02');
  await page.getByLabel('Dia inteiro', { exact: true }).uncheck();
  await expect(page.getByLabel('Início', { exact: true })).toHaveValue('2027-05-02T09:00');
  await page.getByLabel('Dia inteiro', { exact: true }).check();
  await page.getByLabel('Repetir', { exact: true }).selectOption('weekly');
  await page.getByLabel('Número de ocorrências').fill('3');
  await page.getByLabel('Motivo (opcional)').fill('Reserva recorrente de dia inteiro');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const cards = page
    .locator('.availability-card')
    .filter({ hasText: 'Reserva recorrente de dia inteiro' });
  await expect(cards).toHaveCount(3);
  for (const card of await cards.all()) await expect(card).toContainText('Dia inteiro');
  await page.reload();
  await expect(page.locator('.auth-page, .app-shell')).toBeVisible();
  if (await explore.isVisible()) {
    await explore.click();
    const menu = page.getByRole('button', { name: 'Abrir menu' });
    if (await menu.isVisible()) await menu.click();
    await page.locator('.main-nav').getByRole('link', { name: 'Indisponibilidades' }).click();
  }
  if (await closeMenu.isVisible()) await closeMenu.click();
  await expect(cards).toHaveCount(3);
});
