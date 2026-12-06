# MySanta

**MySanta** is a private, production-oriented Secret Santa web platform designed for workplaces, teams, and groups. It eliminates manual paper draws and intermediaries while enforcing strict server-side anonymity between Secret Santas and their assigned recipients.

---

## Key Features

- **Real Authentication & Verification**: Supabase Auth + PostgreSQL profiles with case-insensitive unique usernames, mandatory email verification, password recovery, rate limiting, and anti-enumeration responses.
- **Event Management**: Create multiple events with registration codes, invite-only links, optional email domain restrictions, participant caps, deadlines, and event-wide announcements.
- **Dual Assignment System**:
  - **Mode A (Pre-Mapped)**: Manual mapping builder with username autocomplete (never exposes emails) and CSV import (`santa_username,child_username`) with row-by-row validation preview.
  - **Mode B (Automatic Draw)**: Cryptographically secure derangement generator (`crypto.randomInt`) ensuring no self-assignments, no duplicates, and 1-to-1 coverage.
- **Anonymous Tasks & Conversations**: Send categorized challenges to your assigned child and exchange anonymous messages. Recipient APIs, notifications, and emails strictly strip all Santa identifying metadata.
- **Transactional Emails**: Resend integration with retry backoff, delivery status tracking (`email_delivery_logs`), and deduplicated in-app notifications.
- **Controlled Final Reveal**: Organizer-triggered reveal unlocks Secret Santa identities server-side.
- **Desktop & Mobile-First UI**: Dark-first Linear/Vercel-inspired interface with desktop sidebar navigation and mobile bottom tab bar + responsive cards.

---

## Monorepo Structure

```text
mysanta/
  apps/
    api/                 # Fastify + TypeScript REST API
    web/                 # React + Vite + Tailwind CSS v4 frontend
  packages/
    shared/              # Shared TypeScript domain types & DTOs
    validation/          # Shared Zod validation schemas
  supabase/
    migrations/          # PostgreSQL schema, RLS policies, & transactional RPCs
    seed.sql             # Reference seed notes
  docs/
    ARCHITECTURE.md      # Security, anonymity & system architecture
    API.md               # REST API contract reference
  .env.example           # Environment variable template
  package.json           # npm workspaces root
```

---

## Quick Start (Local Development)

### 1. Prerequisites
- Node.js `>= 20.0.0`
- npm `>= 10.0.0`
- A [Supabase](https://supabase.com) project
- A [Resend](https://resend.com) API key (optional for local dev; email sending degrades gracefully without blocking tasks)

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
Copy `.env.example` to `.env` at the repository root (and `apps/web/.env` if needed for Vite):
```bash
cp .env.example .env
```
Fill in `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `RESEND_API_KEY`, and `SESSION_SECRET`.

### 4. Run Database Migrations
Open your Supabase project's **SQL Editor** (or use Supabase CLI) and execute the migration files in order:
1. `supabase/migrations/0001_initial_schema.sql`
2. `supabase/migrations/0002_rls_policies.sql`
3. `supabase/migrations/0003_assignment_rpcs.sql`

### 5. Build Shared Packages & Start Dev Servers
```bash
npm run build --workspace=@mysanta/shared
npm run build --workspace=@mysanta/validation
npm run dev
```
- **Frontend**: `http://localhost:5173`
- **Backend API**: `http://localhost:4000` (Health check: `GET /health`)

### 6. Run Automated Tests & Typechecks
```bash
npm run typecheck
npm test
```

---

## Deployment Guide

1. **Database**: Apply `supabase/migrations/*.sql` to your production Supabase PostgreSQL database. Verify RLS is enabled on all tables.
2. **Backend (`apps/api`)**:
   - Build: `npm run build --workspace=@mysanta/shared && npm run build --workspace=@mysanta/validation && npm run build --workspace=@mysanta/api`
   - Start: `npm run start --workspace=@mysanta/api`
   - Set `NODE_ENV=production`, `APP_URL=https://your-frontend-domain.com`, and all Supabase/Resend secrets on your host (Render, Fly.io, Railway, etc.).
3. **Frontend (`apps/web`)**:
   - Build: `npm run build --workspace=@mysanta/web`
   - Deploy `apps/web/dist` to Vercel, Cloudflare Pages, or Netlify with `VITE_API_URL`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_ANON_KEY`.
   - **Never** set `SUPABASE_SERVICE_ROLE_KEY` in frontend environment variables.
