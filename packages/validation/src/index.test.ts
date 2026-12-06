import { describe, expect, it } from 'vitest';
import {
  addAssignmentMappingSchema,
  createEventSchema,
  createTaskSchema,
  registerSchema,
  usernameSchema,
} from './index.js';

describe('Validation Schemas', () => {
  it('validates usernames according to rules', () => {
    expect(usernameSchema.safeParse('alice_01').success).toBe(true);
    expect(usernameSchema.safeParse('ab').success).toBe(false);
    expect(usernameSchema.safeParse('invalid-name').success).toBe(false);
    expect(usernameSchema.safeParse('a'.repeat(25)).success).toBe(false);
  });

  it('validates registration password confirmation', () => {
    const valid = registerSchema.safeParse({
      fullName: 'Alice Smith',
      username: 'alice_smith',
      email: 'alice@example.com',
      password: 'Password123',
      confirmPassword: 'Password123',
    });
    expect(valid.success).toBe(true);

    const mismatch = registerSchema.safeParse({
      fullName: 'Alice Smith',
      username: 'alice_smith',
      email: 'alice@example.com',
      password: 'Password123',
      confirmPassword: 'Password456',
    });
    expect(mismatch.success).toBe(false);
  });

  it('rejects self-assignment in mapping schema', () => {
    const uuid = '11111111-1111-4111-8111-111111111111';
    const result = addAssignmentMappingSchema.safeParse({
      santaUserId: uuid,
      childUserId: uuid,
    });
    expect(result.success).toBe(false);
  });

  it('validates event creation defaults', () => {
    const res = createEventSchema.safeParse({
      name: 'Engineering Holiday Exchange',
    });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.assignmentMode).toBe('automatic');
      expect(res.data.inviteOnly).toBe(false);
    }
  });

  it('validates task creation', () => {
    const res = createTaskSchema.safeParse({
      title: 'Leave a handwritten note',
      description: 'Write an encouraging note and leave it on their desk.',
      category: 'creative',
    });
    expect(res.success).toBe(true);
  });
});
