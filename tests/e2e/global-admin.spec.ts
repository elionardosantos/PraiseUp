import { expect, test, type Page } from '@playwright/test';

async function becomeSuper(page: Page) {
  await page.goto('/');
  await page.getByLabel('Perfil de demonstração').selectOption('demo-super');
  await page.goto('/gestao');
  await expect(page.getByRole('heading', { name: 'Gestão global', exact: true })).toBeVisible();
}

test('esconde gestão global de administradores, membros e contas sem vínculo', async ({ page }) => {
  await page.goto('/gestao');
  await expect(page.getByRole('heading', { name: 'Acesso restrito' })).toBeVisible();
  await expect(page.locator('.main-nav a[href="/gestao"]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Criar ministério', exact: true })).toHaveCount(0);
  await page.getByLabel('Perfil de demonstração').selectOption('u5');
  const menu = page.getByRole('button', { name: 'Abrir menu' });
  if (await menu.isVisible()) await menu.click();
  await page.locator('.ministry-button').click();
  await expect(page.locator('.switcher-menu')).not.toContainText('Comunidade da Graça');
  await expect(page.locator('.switcher-menu')).not.toContainText('Gerenciar ministérios');
  const close = page.getByRole('button', { name: 'Fechar menu' });
  if (await close.isVisible()) await close.click();
  await page.getByLabel('Perfil de demonstração').selectOption('demo-outside');
  await expect(
    page.getByRole('heading', { name: 'Você ainda não participa de nenhum ministério.' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Criar ministério', exact: true })).toHaveCount(0);
});

test('Super Usuário cria e exclui ministério com confirmação sem apagar os demais', async ({
  page,
}) => {
  await becomeSuper(page);
  await page.getByRole('button', { name: 'Criar ministério', exact: true }).click();
  await page.getByLabel('Nome do ministério', { exact: true }).fill('Ministério de teste');
  await page.getByLabel('Descrição', { exact: true }).fill('Criado pela gestão global');
  await page.getByLabel('Nome do administrador').fill('Beatriz Lima');
  await page.getByLabel('E-mail do administrador').fill('bia@exemplo.com');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Criar ministério', exact: true })
    .click();
  const card = page
    .locator('.ministry-management-card')
    .filter({ has: page.getByRole('heading', { name: 'Ministério de teste', exact: true }) });
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'Acessar', exact: true }).click();
  await expect(page.locator('.ministry-button')).toContainText('Ministério de teste');
  await page.goto('/configuracoes');
  await page.getByRole('tab', { name: 'Ministério', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Salvar configurações' })).toBeVisible();
  await page.goto('/gestao');
  await page
    .getByRole('button', { name: 'Excluir ministério Ministério de teste', exact: true })
    .click();
  await expect(page.getByRole('button', { name: 'Excluir definitivamente' })).toBeDisabled();
  await page.getByLabel('Nome do ministério para confirmar').fill('nome incorreto');
  await expect(page.getByRole('button', { name: 'Excluir definitivamente' })).toBeDisabled();
  await page.getByLabel('Nome do ministério para confirmar').fill('Ministério de teste');
  await page.getByRole('button', { name: 'Excluir definitivamente' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Ministério de teste', exact: true })).toHaveCount(
    0,
  );
  await expect(page.locator('.ministry-management-card')).toHaveCount(2);
  await page.reload();
  await expect(page.locator('.ministry-management-card')).toHaveCount(2);
});

test('Super Usuário gerencia presença sem participar do ministério', async ({ page }) => {
  await becomeSuper(page);
  await page.goto('/eventos/e1');
  await page.getByLabel('Presença de Pedro Santos').selectOption('confirmed');
  await page.reload();
  await expect(page.getByLabel('Presença de Pedro Santos')).toHaveValue('confirmed');
  await page.goto('/disponibilidade');
  await page.getByRole('button', { name: 'Registrar período' }).first().click();
  await expect(page.getByLabel('Registrar para')).toBeVisible();
  await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
});

test('gerencia outros Super Usuários e protege o último', async ({ page }) => {
  await becomeSuper(page);
  await expect(
    page.getByRole('button', { name: 'Remover acesso de sofia@exemplo.com' }),
  ).toBeDisabled();
  await page.getByLabel('E-mail do novo Super Usuário').fill('bia@exemplo.com');
  await page.getByRole('button', { name: 'Adicionar Super Usuário' }).click();
  await expect(
    page.getByRole('button', { name: 'Remover acesso de bia@exemplo.com' }),
  ).toBeEnabled();
  await page.getByLabel('Perfil de demonstração').selectOption('u5');
  await page.goto('/gestao');
  await expect(page.getByRole('heading', { name: 'Gestão global', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Remover acesso de sofia@exemplo.com' }).click();
  await page.getByRole('button', { name: 'Remover permissão', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Remover acesso de bia@exemplo.com' }),
  ).toBeDisabled();
  await page.getByLabel('Perfil de demonstração').selectOption('demo-super');
  await expect(
    page.getByRole('heading', { name: 'Você ainda não participa de nenhum ministério.' }),
  ).toBeVisible();
});

test('renomeia Super Usuário e mantém o nome após recarregar', async ({ page }) => {
  await becomeSuper(page);
  await page.getByRole('button', { name: 'Renomear Super Usuário sofia@exemplo.com' }).click();
  await page.getByLabel('Nome do Super Usuário', { exact: true }).fill('Sofia Silva');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const row = page
    .locator('.global-users-panel .assignment-row')
    .filter({ hasText: 'sofia@exemplo.com' });
  await expect(row).toContainText('Sofia Silva');
  await page.reload();
  await expect(row).toContainText('Sofia Silva');
  await expect(
    row.getByRole('button', { name: 'Remover acesso de sofia@exemplo.com' }),
  ).toBeDisabled();
});

test('gestão global continua disponível depois de excluir o último ministério', async ({
  page,
}) => {
  await becomeSuper(page);
  for (const name of ['Louvor • Igreja Esperança', 'Comunidade da Graça']) {
    await page.getByRole('button', { name: `Excluir ministério ${name}`, exact: true }).click();
    await page.getByLabel('Nome do ministério para confirmar').fill(name);
    await page.getByRole('button', { name: 'Excluir definitivamente' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  await expect(page.getByRole('heading', { name: 'Gestão global', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Criar ministério', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Criar ministério', exact: true })).toBeVisible();
});
