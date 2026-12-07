import { randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

type Row = Record<string, unknown>;

interface AuthRecord {
  id: string;
  email: string;
  password: string;
  email_confirmed_at: string | null;
}

export class InMemorySupabaseStore {
  public tables: Record<string, Row[]> = {
    profiles: [],
    events: [],
    event_invitations: [],
    event_participants: [],
    assignments: [],
    tasks: [],
    conversations: [],
    messages: [],
    notifications: [],
    email_delivery_logs: [],
    audit_logs: [],
    event_exclusions: [],
  };

  public authUsers: AuthRecord[] = [];
  public tokens = new Map<string, string>(); // token -> userId
  public refreshTokens = new Map<string, string>(); // refresh token -> userId

  createClient(): SupabaseClient {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const store = this;

    const auth = {
      async signUp({ email, password }: { email: string; password: string }) {
        const existing = store.authUsers.find(
          (u) => u.email.toLowerCase() === email.toLowerCase()
        );
        if (existing) {
          return { data: { user: null, session: null }, error: { message: 'User already exists' } };
        }
        const id = randomUUID();
        const user: AuthRecord = {
          id,
          email: email.toLowerCase(),
          password,
          email_confirmed_at: new Date().toISOString(),
        };
        store.authUsers.push(user);
        return { data: { user, session: null }, error: null };
      },
      async signInWithPassword({ email, password }: { email: string; password: string }) {
        const user = store.authUsers.find(
          (u) => u.email.toLowerCase() === email.toLowerCase() && u.password === password
        );
        if (!user) {
          return { data: { user: null, session: null }, error: { message: 'Invalid credentials' } };
        }
        const token = `tok_${randomUUID()}`;
        const refreshToken = `refresh_${randomUUID()}`;
        store.tokens.set(token, user.id);
        store.refreshTokens.set(refreshToken, user.id);
        return {
          data: {
            user,
            session: {
              access_token: token,
              refresh_token: refreshToken,
              expires_in: 3600,
              expires_at: Math.floor(Date.now() / 1000) + 3600,
            },
          },
          error: null,
        };
      },
      async refreshSession({ refresh_token }: { refresh_token: string }) {
        const userId = store.refreshTokens.get(refresh_token);
        const user = store.authUsers.find((u) => u.id === userId);
        if (!user) {
          return { data: { user: null, session: null }, error: { message: 'Invalid refresh token' } };
        }

        store.refreshTokens.delete(refresh_token);
        const token = `tok_${randomUUID()}`;
        const nextRefreshToken = `refresh_${randomUUID()}`;
        store.tokens.set(token, user.id);
        store.refreshTokens.set(nextRefreshToken, user.id);
        return {
          data: {
            user,
            session: {
              access_token: token,
              refresh_token: nextRefreshToken,
              expires_in: 3600,
              expires_at: Math.floor(Date.now() / 1000) + 3600,
            },
          },
          error: null,
        };
      },
      async getUser(token: string) {
        const userId = store.tokens.get(token);
        const user = store.authUsers.find((u) => u.id === userId);
        if (!user) return { data: { user: null }, error: { message: 'Invalid token' } };
        return { data: { user }, error: null };
      },
      async resetPasswordForEmail() {
        return { data: {}, error: null };
      },
      admin: {
        async deleteUser(id: string) {
          store.authUsers = store.authUsers.filter((u) => u.id !== id);
          return { data: {}, error: null };
        },
        async signOut(token: string) {
          const userId = store.tokens.get(token);
          store.tokens.delete(token);
          if (userId) {
            for (const [refreshToken, refreshUserId] of store.refreshTokens) {
              if (refreshUserId === userId) store.refreshTokens.delete(refreshToken);
            }
          }
          return { error: null };
        },
        async updateUserById(id: string, attrs: { password?: string }) {
          const user = store.authUsers.find((u) => u.id === id);
          if (user && attrs.password) user.password = attrs.password;
          return { data: { user }, error: null };
        },
      },
    };

    const rpc = async (fnName: string, params: Record<string, unknown>) => {
      if (fnName === 'publish_event_assignments') {
        const eventId = params['p_event_id'] as string;
        const actorId = params['p_actor_user_id'] as string;
        const now = new Date().toISOString();

        for (const a of store.tables['assignments']!) {
          if (a['event_id'] === eventId) a['published_at'] = now;
        }
        for (const e of store.tables['events']!) {
          if (e['id'] === eventId) {
            e['mappings_published_at'] = now;
            e['status'] = 'mapping_published';
          }
        }
        store.tables['audit_logs']!.push({
          id: randomUUID(),
          event_id: eventId,
          actor_user_id: actorId,
          action: 'assignments.published',
          metadata: {},
          created_at: now,
        });
        return { data: now, error: null };
      }
      return { data: null, error: { message: `Unknown RPC ${fnName}` } };
    };

    const from = (table: string) => new QueryBuilder(store, table);

    return { auth, rpc, from } as unknown as SupabaseClient;
  }
}

class QueryBuilder {
  private op: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
  private filters: Array<(row: Row) => boolean> = [];
  private payload: unknown = null;
  private upsertConflict: string | null = null;
  private selectCols: string | null = null;
  private orderBy: { col: string; asc: boolean } | null = null;
  private limitCount: number | null = null;
  private rangeSlice: { from: number; to: number } | null = null;
  private singleMode: 'single' | 'maybeSingle' | null = null;
  private headOnly = false;

  constructor(
    private readonly store: InMemorySupabaseStore,
    private readonly table: string
  ) {}

  select(cols = '*', opts?: { count?: string; head?: boolean }) {
    this.selectCols = cols;
    if (opts?.head) this.headOnly = true;
    return this;
  }

  insert(data: Row | Row[]) {
    this.op = 'insert';
    this.payload = data;
    return this;
  }

  update(data: Row) {
    this.op = 'update';
    this.payload = data;
    return this;
  }

  upsert(data: Row | Row[], opts?: { onConflict?: string }) {
    this.op = 'upsert';
    this.payload = data;
    this.upsertConflict = opts?.onConflict ?? null;
    return this;
  }

  delete() {
    this.op = 'delete';
    return this;
  }

  eq(col: string, val: unknown) {
    this.filters.push((r) => r[col] === val);
    return this;
  }

  neq(col: string, val: unknown) {
    this.filters.push((r) => r[col] !== val);
    return this;
  }

  ilike(col: string, val: string) {
    this.filters.push((r) => String(r[col] ?? '').toLowerCase() === val.toLowerCase());
    return this;
  }

  in(col: string, vals: unknown[]) {
    const set = new Set(vals);
    this.filters.push((r) => set.has(r[col]));
    return this;
  }

  is(col: string, val: unknown) {
    this.filters.push((r) => (r[col] ?? null) === val);
    return this;
  }

  gte(col: string, val: string) {
    this.filters.push((r) => String(r[col] ?? '') >= val);
    return this;
  }

  lte(col: string, val: string) {
    this.filters.push((r) => String(r[col] ?? '') <= val);
    return this;
  }

  not(col: string, op: string, val: unknown) {
    if (op === 'is' && val === null) {
      this.filters.push((r) => r[col] !== null && r[col] !== undefined);
    }
    return this;
  }

  or(expr: string) {
    // Simple parser for `a.eq.X,b.in.(Y,Z)` or `a.eq.X,b.eq.Y`
    const clauses = expr.split(/,(?![^()]*\))/);
    this.filters.push((r) =>
      clauses.some((clause) => {
        const eqMatch = /^([^.]+)\.eq\.(.+)$/.exec(clause);
        if (eqMatch) return r[eqMatch[1]!] === eqMatch[2]!;
        const inMatch = /^([^.]+)\.in\.\((.+)\)$/.exec(clause);
        if (inMatch) {
          const vals = new Set(inMatch[2]!.split(','));
          return vals.has(String(r[inMatch[1]!]));
        }
        return false;
      })
    );
    return this;
  }

  order(col: string, opts?: { ascending?: boolean }) {
    this.orderBy = { col, asc: opts?.ascending ?? true };
    return this;
  }

  limit(n: number) {
    this.limitCount = n;
    return this;
  }

  range(from: number, to: number) {
    this.rangeSlice = { from, to };
    return this;
  }

  single() {
    this.singleMode = 'single';
    return this.exec();
  }

  maybeSingle() {
    this.singleMode = 'maybeSingle';
    return this.exec();
  }

  then<TResult1 = unknown, TResult2 = never>(
    onfulfilled?: ((value: unknown) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ) {
    return this.exec().then(onfulfilled, onrejected);
  }

  private hydrateRelations(row: Row): Row {
    const copy: Row = { ...row };
    if (!this.selectCols) return copy;

    if (this.selectCols.includes('profiles(') && row['user_id']) {
      copy['profiles'] =
        this.store.tables['profiles']!.find((p) => p['id'] === row['user_id']) ?? null;
    }
    if (this.selectCols.includes('profiles(username)') && row['actor_user_id']) {
      copy['profiles'] =
        this.store.tables['profiles']!.find((p) => p['id'] === row['actor_user_id']) ?? null;
    }
    if (this.selectCols.includes('santa:profiles') && row['santa_user_id']) {
      copy['santa'] =
        this.store.tables['profiles']!.find((p) => p['id'] === row['santa_user_id']) ?? null;
    }
    if (this.selectCols.includes('child:profiles') && row['child_user_id']) {
      copy['child'] =
        this.store.tables['profiles']!.find((p) => p['id'] === row['child_user_id']) ?? null;
    }
    if (this.selectCols.includes('events(') && row['event_id']) {
      copy['events'] =
        this.store.tables['events']!.find((e) => e['id'] === row['event_id']) ?? null;
    }
    if (this.selectCols.includes('assignments!inner(') && row['assignment_id']) {
      const a = this.store.tables['assignments']!.find((x) => x['id'] === row['assignment_id']);
      if (a) {
        copy['assignments'] = {
          ...a,
          child: this.store.tables['profiles']!.find((p) => p['id'] === a['child_user_id']) ?? null,
        };
      }
    }
    if (this.selectCols.includes('conversations(') && row['id']) {
      copy['conversations'] = this.store.tables['conversations']!.filter(
        (c) => c['task_id'] === row['id']
      );
    }

    return copy;
  }

  private async exec() {
    const rows = this.store.tables[this.table]!;
    const matches = (r: Row) => this.filters.every((fn) => fn(r));

    if (this.op === 'insert') {
      const items = Array.isArray(this.payload) ? this.payload : [this.payload as Row];
      const inserted: Row[] = [];
      for (const item of items) {
        // Check dedup_key on notifications
        if (this.table === 'notifications' && item['dedup_key']) {
          const dup = rows.find(
            (r) => r['user_id'] === item['user_id'] && r['dedup_key'] === item['dedup_key']
          );
          if (dup) {
            return { data: null, error: { code: '23505', message: 'Duplicate notification' } };
          }
        }
        const row: Row = {
          id: randomUUID(),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          joined_at: new Date().toISOString(),
          ...item,
        };
        rows.push(row);
        inserted.push(this.hydrateRelations(row));
      }
      if (this.singleMode) {
        return { data: inserted[0] ?? null, error: null };
      }
      return { data: inserted, error: null };
    }

    if (this.op === 'upsert') {
      const items = Array.isArray(this.payload) ? this.payload : [this.payload as Row];
      const conflictCols = this.upsertConflict ? this.upsertConflict.split(',') : [];
      const saved: Row[] = [];
      for (const item of items) {
        const existing =
          conflictCols.length > 0
            ? rows.find((r) =>
                conflictCols.every(
                  (c) =>
                    String(r[c] ?? '').toLowerCase() === String(item[c] ?? '').toLowerCase()
                )
              )
            : undefined;

        if (existing) {
          Object.assign(existing, item, { updated_at: new Date().toISOString() });
          saved.push(this.hydrateRelations(existing));
        } else {
          const row: Row = {
            id: randomUUID(),
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            joined_at: new Date().toISOString(),
            ...item,
          };
          rows.push(row);
          saved.push(this.hydrateRelations(row));
        }
      }
      if (this.singleMode) return { data: saved[0] ?? null, error: null };
      return { data: saved, error: null };
    }

    if (this.op === 'update') {
      const updated: Row[] = [];
      for (const r of rows) {
        if (matches(r)) {
          Object.assign(r, this.payload as Row, { updated_at: new Date().toISOString() });
          updated.push(this.hydrateRelations(r));
        }
      }
      if (this.singleMode) return { data: updated[0] ?? null, error: null };
      return { data: updated, error: null };
    }

    if (this.op === 'delete') {
      this.store.tables[this.table] = rows.filter((r) => !matches(r));
      return { data: null, error: null };
    }

    // SELECT
    let result = rows.filter(matches).map((r) => this.hydrateRelations(r));

    if (this.orderBy) {
      const { col, asc } = this.orderBy;
      result.sort((a, b) => {
        const va = String(a[col] ?? '');
        const vb = String(b[col] ?? '');
        return asc ? va.localeCompare(vb) : vb.localeCompare(va);
      });
    }

    if (this.rangeSlice !== null) {
      result = result.slice(this.rangeSlice.from, this.rangeSlice.to + 1);
    } else if (this.limitCount !== null) {
      result = result.slice(0, this.limitCount);
    }

    if (this.headOnly) {
      return { data: null, count: result.length, error: null };
    }

    if (this.singleMode === 'single') {
      if (!result[0]) return { data: null, error: { message: 'Not found' } };
      return { data: result[0], error: null };
    }

    if (this.singleMode === 'maybeSingle') {
      return { data: result[0] ?? null, error: null };
    }

    return { data: result, count: result.length, error: null };
  }
}
