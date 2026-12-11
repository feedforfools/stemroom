import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from './password.ts';

describe('password', () => {
  it('hash/verify roundtrip, no $ in the hash', async () => {
    const h = await hashPassword('correct horse');
    expect(h).toMatch(/^scrypt:32768:8:1:[^:$]+:[^:$]+$/);
    expect(await verifyPassword('correct horse', h)).toBe(true);
  });

  it('wrong password is false', async () => {
    expect(await verifyPassword('nope', await hashPassword('correct horse'))).toBe(false);
  });

  it('malformed stored value is false', async () => {
    for (const bad of [undefined, '', 'garbage', 'scrypt:1:2:3', 'bcrypt:32768:8:1:AAAA:BBBB', 'scrypt:x:8:1:AAAA:BBBB', 'scrypt:32768:8:1::']) {
      expect(await verifyPassword('x', bad)).toBe(false);
    }
  });
});
