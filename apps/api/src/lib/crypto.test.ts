import { describe, expect, it } from 'vitest';
import { decryptMessage, encryptMessage } from './crypto.js';

describe('Message AES-256-GCM Encryption', () => {
  const secret = 'test-secret-key-for-aes-256-gcm';

  it('encrypts and decrypts messages round-trip with unique IVs', () => {
    const plaintext = 'Meet by the coffee machine at 3pm!';
    const c1 = encryptMessage(plaintext, secret);
    const c2 = encryptMessage(plaintext, secret);

    expect(c1).toMatch(/^enc:v1:/);
    expect(c1).not.toContain(plaintext);
    expect(c1).not.toBe(c2); // Unique IV every time

    expect(decryptMessage(c1, secret)).toBe(plaintext);
    expect(decryptMessage(c2, secret)).toBe(plaintext);
  });

  it('rejects tampered ciphertext', () => {
    const encrypted = encryptMessage('Secret clue', secret);
    const tampered = `${encrypted.slice(0, -4)}AAAA`;
    expect(() => decryptMessage(tampered, secret)).toThrow();
  });

  it('supports legacy plaintext fallback', () => {
    expect(decryptMessage('Legacy unencrypted note', secret)).toBe('Legacy unencrypted note');
  });
});
