import { describe, expect, it } from 'vitest';
import { needsPasswordSetup, validatePassword } from './auth';

describe('Configuração opcional de senha', () => {
  it('oferece criar senha no primeiro acesso', () => {
    expect(needsPasswordSetup({ user_metadata: {} })).toBe(true);
  });

  it('não repete a oferta após salvar ou pular', () => {
    expect(needsPasswordSetup({ user_metadata: { password_setup_complete: true } })).toBe(false);
  });

  it('exige pelo menos oito caracteres e confirmação igual', () => {
    expect(() => validatePassword('1234567', '1234567')).toThrow('pelo menos 8');
    expect(() => validatePassword('senha-segura', 'outra-senha')).toThrow('não coincidem');
    expect(() => validatePassword('senha-segura', 'senha-segura')).not.toThrow();
  });
});
