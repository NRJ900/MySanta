import { randomInt } from 'node:crypto';
import type {
  AssignmentValidationResult,
  CsvImportPreviewRow,
  PublicProfile,
} from '@mysanta/shared';

export interface RawAssignmentPair {
  santaUserId: string;
  childUserId: string;
}

export interface ExclusionRule {
  santaUserId: string;
  excludedChildUserId: string;
}

/**
 * Generates a cryptographically random derangement of participant IDs,
 * optionally respecting exclusion rules (santaUserId -> excludedChildUserId).
 * Every participant gets exactly one child, nobody gets themselves,
 * and every participant is assigned exactly once as a child.
 */
export function generateSecureDerangement(
  participantIds: string[],
  exclusions: ExclusionRule[] = []
): RawAssignmentPair[] {
  if (participantIds.length < 2) {
    throw new Error('At least 2 participants are required to generate assignments');
  }

  const uniqueIds = Array.from(new Set(participantIds));
  if (uniqueIds.length !== participantIds.length) {
    throw new Error('Duplicate participant IDs detected');
  }

  const excludedMap = new Map<string, Set<string>>();
  for (const id of uniqueIds) {
    excludedMap.set(id, new Set([id])); // always exclude self
  }
  for (const ex of exclusions) {
    excludedMap.get(ex.santaUserId)?.add(ex.excludedChildUserId);
  }

  const n = uniqueIds.length;

  // Fast path when there are no custom exclusions: Fisher-Yates rejection sampling
  if (exclusions.length === 0) {
    const children = [...uniqueIds];
    for (let attempt = 0; attempt < 128; attempt++) {
      for (let i = n - 1; i > 0; i--) {
        const j = randomInt(0, i + 1);
        const tmp = children[i]!;
        children[i] = children[j]!;
        children[j] = tmp;
      }

      if (uniqueIds.every((id, idx) => id !== children[idx])) {
        return uniqueIds.map((santaId, idx) => ({
          santaUserId: santaId,
          childUserId: children[idx]!,
        }));
      }
    }
  }

  // Randomized backtracking with MRV (Minimum Remaining Values) for exclusion rules
  const santasOrdered = [...uniqueIds].sort((a, b) => {
    const remA = n - (excludedMap.get(a)?.size ?? 1);
    const remB = n - (excludedMap.get(b)?.size ?? 1);
    return remA - remB;
  });

  const usedChildren = new Set<string>();
  const result = new Map<string, string>();

  function shuffleCopy(arr: string[]): string[] {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = randomInt(0, i + 1);
      const tmp = copy[i]!;
      copy[i] = copy[j]!;
      copy[j] = tmp;
    }
    return copy;
  }

  function backtrack(idx: number): boolean {
    if (idx === n) return true;
    const santaId = santasOrdered[idx]!;
    const blocked = excludedMap.get(santaId)!;
    const candidates = shuffleCopy(
      uniqueIds.filter((cid) => !usedChildren.has(cid) && !blocked.has(cid))
    );

    for (const childId of candidates) {
      usedChildren.add(childId);
      result.set(santaId, childId);
      if (backtrack(idx + 1)) return true;
      usedChildren.delete(childId);
      result.delete(santaId);
    }
    return false;
  }

  if (!backtrack(0)) {
    throw new Error(
      'No valid Secret Santa assignment exists with the current exclusion rules.'
    );
  }

  return uniqueIds.map((santaId) => ({
    santaUserId: santaId,
    childUserId: result.get(santaId)!,
  }));
}

/**
 * Validates a set of assignment pairs against the confirmed event participants.
 */
export function validateAssignments(
  participants: PublicProfile[],
  pairs: RawAssignmentPair[]
): AssignmentValidationResult {
  const errors: string[] = [];
  const participantMap = new Map(participants.map((p) => [p.id, p]));

  if (participants.length < 2) {
    errors.push('At least 2 confirmed participants are required for Secret Santa assignments.');
  }

  const seenSantas = new Set<string>();
  const seenChildren = new Set<string>();

  for (const pair of pairs) {
    const santa = participantMap.get(pair.santaUserId);
    const child = participantMap.get(pair.childUserId);

    if (!santa) {
      errors.push(`Santa user (${pair.santaUserId}) is not a confirmed participant in this event.`);
    }
    if (!child) {
      errors.push(`Child user (${pair.childUserId}) is not a confirmed participant in this event.`);
    }
    if (pair.santaUserId === pair.childUserId) {
      const label = santa ? `@${santa.username}` : pair.santaUserId;
      errors.push(`Self-assignment is not allowed (${label}).`);
    }
    if (seenSantas.has(pair.santaUserId)) {
      const label = santa ? `@${santa.username}` : pair.santaUserId;
      errors.push(`Duplicate Santa assignment detected for ${label}.`);
    }
    if (seenChildren.has(pair.childUserId)) {
      const label = child ? `@${child.username}` : pair.childUserId;
      errors.push(`Duplicate child assignment detected for ${label}.`);
    }

    seenSantas.add(pair.santaUserId);
    seenChildren.add(pair.childUserId);
  }

  const unassignedSantas = participants.filter((p) => !seenSantas.has(p.id));
  const unassignedChildren = participants.filter((p) => !seenChildren.has(p.id));

  if (unassignedSantas.length > 0) {
    errors.push(
      `${unassignedSantas.length} participant(s) do not have an assigned child yet.`
    );
  }
  if (unassignedChildren.length > 0) {
    errors.push(
      `${unassignedChildren.length} participant(s) have not been assigned a Secret Santa yet.`
    );
  }

  return {
    valid: errors.length === 0 && participants.length >= 2 && pairs.length === participants.length,
    totalParticipants: participants.length,
    mappedCount: pairs.length,
    errors: Array.from(new Set(errors)),
    unassignedSantas,
    unassignedChildren,
  };
}

/**
 * Parses and validates CSV content with columns: santa_username,child_username
 */
export function parseCsvMappings(
  csvContent: string,
  participants: PublicProfile[]
): {
  rows: CsvImportPreviewRow[];
  allValid: boolean;
  summaryErrors: string[];
} {
  const byUsername = new Map(
    participants.map((p) => [p.username.toLowerCase(), p])
  );

  const rawLines = csvContent
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (rawLines.length === 0) {
    return {
      rows: [],
      allValid: false,
      summaryErrors: ['CSV file is empty.'],
    };
  }

  const firstLine = rawLines[0]!.toLowerCase().replace(/\s+/g, '');
  const hasHeader = firstLine === 'santa_username,child_username';
  const dataLines = hasHeader ? rawLines.slice(1) : rawLines;

  if (dataLines.length === 0) {
    return {
      rows: [],
      allValid: false,
      summaryErrors: ['CSV contains only a header row and no mappings.'],
    };
  }

  const seenSantas = new Set<string>();
  const seenChildren = new Set<string>();
  const rows: CsvImportPreviewRow[] = [];

  dataLines.forEach((line, idx) => {
    const rowNumber = hasHeader ? idx + 2 : idx + 1;
    const parts = line.split(',').map((s) => s.trim().replace(/^["']|["']$/g, ''));

    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      rows.push({
        rowNumber,
        santaUsername: parts[0] ?? '',
        childUsername: parts[1] ?? '',
        valid: false,
        errors: ['Row must contain exactly two columns: santa_username,child_username'],
      });
      return;
    }

    const santaUsername = parts[0];
    const childUsername = parts[1];
    const santaKey = santaUsername.toLowerCase();
    const childKey = childUsername.toLowerCase();

    const rowErrors: string[] = [];
    const santa = byUsername.get(santaKey);
    const child = byUsername.get(childKey);

    if (!santa) {
      rowErrors.push(`Santa "@${santaUsername}" is not a confirmed participant in this event.`);
    }
    if (!child) {
      rowErrors.push(`Child "@${childUsername}" is not a confirmed participant in this event.`);
    }
    if (santaKey === childKey) {
      rowErrors.push('Santa and child cannot be the same participant.');
    }
    if (seenSantas.has(santaKey)) {
      rowErrors.push(`Duplicate Santa "@${santaUsername}" in CSV.`);
    }
    if (seenChildren.has(childKey)) {
      rowErrors.push(`Duplicate child "@${childUsername}" in CSV.`);
    }

    seenSantas.add(santaKey);
    seenChildren.add(childKey);

    rows.push({
      rowNumber,
      santaUsername,
      childUsername,
      valid: rowErrors.length === 0,
      errors: rowErrors,
      santa,
      child,
    });
  });

  const summaryErrors: string[] = [];
  const validPairs = rows
    .filter((r) => r.valid && r.santa && r.child)
    .map((r) => ({ santaUserId: r.santa!.id, childUserId: r.child!.id }));

  if (rows.some((r) => !r.valid)) {
    summaryErrors.push('One or more CSV rows contain errors.');
  } else {
    const validation = validateAssignments(participants, validPairs);
    if (!validation.valid) {
      summaryErrors.push(...validation.errors);
    }
  }

  return {
    rows,
    allValid: summaryErrors.length === 0 && rows.every((r) => r.valid),
    summaryErrors,
  };
}
