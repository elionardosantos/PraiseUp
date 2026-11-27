import { afterEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from './id';

afterEach(() => vi.unstubAllGlobals());

describe('geração de UUID', () => {
  it('utiliza a função nativa quando disponível', () => {
    const native = vi.fn(() => '12345678-1234-4234-8234-123456789abc');
    vi.stubGlobal('crypto', { randomUUID: native });

    expect(randomUUID()).toBe('12345678-1234-4234-8234-123456789abc');
    expect(native).toHaveBeenCalledOnce();
  });

  it('gera UUIDs v4 distintos sem crypto.randomUUID, como em HTTP', () => {
    const getRandomValues = vi.fn(crypto.getRandomValues.bind(crypto));
    vi.stubGlobal('crypto', { getRandomValues });

    const ids = Array.from({ length: 100 }, () => randomUUID());

    for (const id of ids) {
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    }
    expect(new Set(ids).size).toBe(ids.length);
    expect(getRandomValues).toHaveBeenCalledTimes(ids.length);
  });
});
