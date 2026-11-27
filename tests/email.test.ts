import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { invitationRedirect } from '../supabase/functions/invite-member/redirect';

describe('Endereço dos convites', () => {
  it('usa a origem acessada em vez do endereço fixo', () => {
    expect(invitationRedirect('https://equipe.example.com', 'http://localhost:5173')).toBe(
      'https://equipe.example.com',
    );
  });

  it('preserva a porta no desenvolvimento', () => {
    expect(invitationRedirect('http://localhost:4173')).toBe('http://localhost:4173');
  });

  it('usa APP_URL somente quando não há origem', () => {
    expect(invitationRedirect(null, 'https://iescala.example.com/')).toBe(
      'https://iescala.example.com',
    );
  });

  it('rejeita endereços ausentes, inválidos ou inseguros', () => {
    for (const origin of [
      null,
      'null',
      '',
      'invalid',
      'javascript:alert(1)',
      'https://user:pass@example.com',
    ]) {
      expect(invitationRedirect(origin)).toBeNull();
    }
  });
});

describe('Modelos de e-mail', () => {
  const config = readFileSync('supabase/config.toml', 'utf8');
  for (const template of [
    'confirmation',
    'magic-link',
    'invite',
    'recovery',
    'email-change',
    'reauthentication',
  ]) {
    it(`configura ${template} em português sem destino fixo`, () => {
      const path = `./supabase/templates/${template}.html`;
      const html = readFileSync(path, 'utf8');
      expect(config).toContain(`content_path = "${path}"`);
      expect(html).toContain('lang="pt-BR"');
      expect(html).not.toContain('localhost');
      expect(html).toContain(
        template === 'reauthentication' ? '{{ .Token }}' : '{{ .ConfirmationURL }}',
      );
    });
  }
});
