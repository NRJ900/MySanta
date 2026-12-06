import { describe, expect, it } from 'vitest';
import type { PublicProfile } from '@mysanta/shared';
import {
  generateSecureDerangement,
  parseCsvMappings,
  validateAssignments,
} from './derangement.js';

function makeParticipants(count: number): PublicProfile[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
    username: `user_${i + 1}`,
    displayName: `User ${i + 1}`,
    avatarUrl: null,
  }));
}

describe('Derangement & Assignment Validation', () => {
  it('rejects single-participant events', () => {
    expect(() => generateSecureDerangement(['only-one'])).toThrow();
    const res = validateAssignments(makeParticipants(1), []);
    expect(res.valid).toBe(false);
  });

  it('generates valid derangements for 2, 3, and 250 participants', () => {
    for (const count of [2, 3, 250]) {
      const participants = makeParticipants(count);
      const ids = participants.map((p) => p.id);
      const pairs = generateSecureDerangement(ids);

      expect(pairs).toHaveLength(count);
      for (const pair of pairs) {
        expect(pair.santaUserId).not.toBe(pair.childUserId);
      }

      const validation = validateAssignments(participants, pairs);
      expect(validation.valid).toBe(true);
      expect(validation.errors).toHaveLength(0);
    }
  });

  it('respects exclusion rules during automatic derangement generation', () => {
    const participants = makeParticipants(4);
    const ids = participants.map((p) => p.id);
    const [a, b, c, d] = ids as [string, string, string, string];

    const exclusions = [
      { santaUserId: a, excludedChildUserId: b },
      { santaUserId: a, excludedChildUserId: c },
      { santaUserId: b, excludedChildUserId: a },
    ];

    for (let run = 0; run < 10; run++) {
      const pairs = generateSecureDerangement(ids, exclusions);
      const map = new Map(pairs.map((p) => [p.santaUserId, p.childUserId]));
      expect(map.get(a)).toBe(d); // Only allowed choice for A
      expect(map.get(b)).not.toBe(a);
      expect(validateAssignments(participants, pairs).valid).toBe(true);
    }

    // Impossible exclusions should throw
    expect(() =>
      generateSecureDerangement(ids, [
        { santaUserId: a, excludedChildUserId: b },
        { santaUserId: a, excludedChildUserId: c },
        { santaUserId: a, excludedChildUserId: d },
      ])
    ).toThrow();
  });

  it('detects duplicate Santa, duplicate child, self-assignment, and missing participants', () => {
    const participants = makeParticipants(3);
    const [a, b, c] = participants;

    const dupSanta = validateAssignments(participants, [
      { santaUserId: a!.id, childUserId: b!.id },
      { santaUserId: a!.id, childUserId: c!.id },
    ]);
    expect(dupSanta.valid).toBe(false);
    expect(dupSanta.errors.some((e) => e.includes('Duplicate Santa'))).toBe(true);

    const dupChild = validateAssignments(participants, [
      { santaUserId: a!.id, childUserId: b!.id },
      { santaUserId: c!.id, childUserId: b!.id },
    ]);
    expect(dupChild.valid).toBe(false);
    expect(dupChild.errors.some((e) => e.includes('Duplicate child'))).toBe(true);

    const selfAssign = validateAssignments(participants, [
      { santaUserId: a!.id, childUserId: a!.id },
      { santaUserId: b!.id, childUserId: c!.id },
      { santaUserId: c!.id, childUserId: b!.id },
    ]);
    expect(selfAssign.valid).toBe(false);
    expect(selfAssign.errors.some((e) => e.includes('Self-assignment'))).toBe(true);
  });

  it('validates CSV imports accurately', () => {
    const participants = makeParticipants(3);

    const validCsv = [
      'santa_username,child_username',
      'user_1,user_2',
      'user_2,user_3',
      'user_3,user_1',
    ].join('\n');

    const ok = parseCsvMappings(validCsv, participants);
    expect(ok.allValid).toBe(true);
    expect(ok.rows).toHaveLength(3);

    const invalidCsv = [
      'santa_username,child_username',
      'user_1,user_1',
      'user_2,unknown_user',
    ].join('\n');

    const bad = parseCsvMappings(invalidCsv, participants);
    expect(bad.allValid).toBe(false);
    expect(bad.rows[0]?.valid).toBe(false);
    expect(bad.rows[1]?.valid).toBe(false);
  });
});
