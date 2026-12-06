# MySanta Architecture & Security Design

## 1. System Overview

MySanta is a workspace-based monorepo separating:
- **`apps/web`**: React 19 + Vite + TypeScript + Tailwind CSS frontend. Communicates exclusively with the Fastify REST API (`apps/api`) and never holds `SUPABASE_SERVICE_ROLE_KEY`.
- **`apps/api`**: Node.js + Fastify + TypeScript backend. Owns all privileged assignment logic, cryptographic derangement generation, anonymous task routing, DTO sanitization, and Resend email dispatch.
- **`packages/shared`**: Canonical TypeScript types and strictly separated DTOs (`RecipientTaskDTO` vs `SentTaskDTO`, `AnonymousMessageDTO`).
- **`packages/validation`**: Shared Zod schemas used by both React Hook Form on the client and Fastify route handlers on the server.

## 2. Anonymity & Confidentiality Guarantees

1. **No Broad `SELECT` on `assignments`**:
   - PostgreSQL RLS is enabled on `assignments` with **no** participant `SELECT` policy.
   - Participants can only view their assigned child via the backend `/api/events/:eventId/my-assignment` endpoint (or the `SECURITY DEFINER` function `get_my_assignment(uuid)`), which filters strictly by `santa_user_id = auth.uid()` and `published_at IS NOT NULL`.
2. **Stripped Recipient DTOs**:
   - `GET /api/tasks/received` and `GET /api/tasks/:taskId` (when viewed by the child) return `RecipientTaskDTO`, which hardcodes `senderLabel: "Anonymous Santa"` and omits `santaUserId`, `santaUsername`, `santaEmail`, and `assignmentId`.
3. **Anonymous Conversation Author Masking**:
   - `messages.author_user_id` is stored internally for authorization and auditing, but `GET /api/tasks/:taskId/messages` maps every row to `AnonymousMessageDTO` (`senderLabel`, `isMine`, `content`, `createdAt`) without ever returning `author_user_id`.
4. **Email Confidentiality**:
   - New task emails use a fixed generic template (`"You have received a new Secret Santa task!"`) without sender identity, sender email, or task content.
5. **Server-Controlled Final Reveal**:
   - `GET /api/events/:eventId/my-santa` rejects all requests with `403 Forbidden` until `events.is_revealed` is set to `true` by the organizer via `POST /api/events/:eventId/reveal`.
