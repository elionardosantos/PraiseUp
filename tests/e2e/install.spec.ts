import { expect, test, type Page } from '@playwright/test';

async function openInstall(page: Page) {
  await page.goto('/');
  await expect(page.locator('.auth-page, .app-shell')).toBeVisible();
  const explore = page.getByRole('button', { name: 'Explorar demonstração' });
  if (await explore.isVisible()) await explore.click();
  await expect(page.locator('.app-shell')).toBeVisible();
  const menu = page.getByRole('button', { name: 'Abrir menu' });
  if (await menu.isVisible()) await menu.click();
  return page.getByRole('button', { name: 'Instalar aplicativo' });
}

test('oferece instruções de instalação e permite fechar com Escape', async ({ page }) => {
  const install = await openInstall(page);
  await install.click();
  const dialog = page.getByRole('dialog', { name: 'Instalar o PraiseUp' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('É necessário acesso à internet');
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(install).toBeFocused();
});

test('exibe instruções específicas para iPhone', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgent', { value: 'iPhone' });
  });
  await (await openInstall(page)).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Safari');
  await expect(dialog).toContainText('Adicionar à Tela de Início');
  await dialog.getByRole('button', { name: 'Entendi' }).click();
  await expect(dialog).not.toBeVisible();
});

test('aciona o prompt nativo e oculta a opção após instalar', async ({ page }) => {
  const install = await openInstall(page);
  await page.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true });
    Object.assign(event, {
      prompt: async () => {
        document.documentElement.dataset.installPrompt = 'shown';
      },
      userChoice: Promise.resolve({ outcome: 'accepted' }),
    });
    window.dispatchEvent(event);
  });
  await install.click();
  await expect(page.locator('html')).toHaveAttribute('data-install-prompt', 'shown');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await expect(install).toHaveCount(0);
});

test('não oferece instalação quando aberto em modo standalone', async ({ page }) => {
  await page.addInitScript(() => {
    const original = window.matchMedia.bind(window);
    window.matchMedia = (query) => {
      const result = original(query);
      if (query === '(display-mode: standalone)') {
        Object.defineProperty(result, 'matches', { value: true });
      }
      return result;
    };
  });
  await page.goto('/');
  await expect(page.locator('.auth-page, .app-shell')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Instalar aplicativo' })).toHaveCount(0);
});

test('serve manifesto e ícones e mostra aviso offline sem armazenar dados', async ({
  page,
  context,
  request,
}) => {
  const response = await request.get('/manifest.webmanifest');
  const manifest = await response.json();
  expect(manifest.display).toBe('standalone');
  for (const icon of manifest.icons) {
    const image = await request.get(icon.src);
    expect(image.headers()['content-type']).toContain('image/png');
  }
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((resolve) => {
        navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), {
          once: true,
        });
      });
    }
  });
  expect(
    await page.evaluate(async () => {
      const cache = await caches.open('praiseup-offline-v1');
      return (await cache.keys()).map((entry) => new URL(entry.url).pathname);
    }),
  ).toEqual(['/offline.html']);
  await context.setOffline(true);
  await page.goto('/agenda');
  await expect(page.getByRole('heading', { name: 'Você está sem conexão' })).toBeVisible();
  await context.setOffline(false);
  await page.getByRole('link', { name: 'Tentar novamente' }).click();
  await expect(page.locator('.auth-page, .app-shell')).toBeVisible();
});
