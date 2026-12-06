# MySanta REST API Documentation

Base URL: `http://localhost:4000`

All authenticated endpoints accept either:
- `Authorization: Bearer <supabase_access_token>` header, or
- `mysanta_access_token` HttpOnly cookie (set automatically by `POST /api/auth/login`).

## Authentication
- `POST /api/auth/register` — Register account (rate-limited, anti-enumeration).
- `POST /api/auth/login` — Authenticate and receive session token + HttpOnly cookie.
- `POST /api/auth/logout` — Revoke session and clear cookie.
- `POST /api/auth/forgot-password` — Send password reset email (anti-enumeration).
- `POST /api/auth/reset-password` — Update password with reset token.
- `GET /api/auth/me` — Get current user profile.
- `PATCH /api/auth/me` — Update display name, username, or avatar URL.
- `GET /api/auth/check-username?username=...` — Check username availability.

## Events
- `GET /api/events` — List events the user organizes or participates in.
- `POST /api/events` — Create a new event (requires verified email).
- `GET /api/events/:eventId` — Get event details.
- `PATCH /api/events/:eventId` — Update event settings/status (organizer only).
- `POST /api/events/join` — Join via `registrationCode` or `inviteToken` (requires verified email).
- `GET /api/events/invite/:token` — Preview an event invitation.
- `POST /api/events/:eventId/invitations` — Invite a participant by email (organizer only).
- `GET /api/events/:eventId/invitations` — List event invitations (organizer only).
- `GET /api/events/:eventId/participants?q=...` — Search/list confirmed participants (no emails exposed).
- `DELETE /api/events/:eventId/participants/:participantUserId` — Remove participant before publish (organizer only).
- `POST /api/events/:eventId/announcements` — Send event-wide announcement (organizer only).
- `GET /api/events/:eventId/analytics` — Aggregate event metrics (organizer only).
- `GET /api/events/:eventId/audit-logs` — View privileged action audit logs (organizer only).
- `POST /api/events/:eventId/reveal` — Trigger final identity reveal (organizer only).

## Assignments
- `GET /api/events/:eventId/my-assignment` — Get authenticated user's assigned child (after publish).
- `GET /api/events/:eventId/my-santa` — Get authenticated user's Secret Santa (after reveal).
- `GET /api/events/:eventId/assignments` — List all mappings & validation status (organizer only).
- `POST /api/events/:eventId/assignments` — Add/update pre-mapped pair (organizer only, before publish).
- `DELETE /api/events/:eventId/assignments/:assignmentId` — Remove pair (organizer only, before publish).
- `POST /api/events/:eventId/assignments/generate` — Generate cryptographic derangement (organizer only, before publish).
- `POST /api/events/:eventId/assignments/csv` — Preview or commit CSV mappings (`santa_username,child_username`).
- `POST /api/events/:eventId/assignments/publish` — Atomically publish & lock mappings (organizer only).

## Tasks & Anonymous Conversations
- `POST /api/events/:eventId/tasks` — Send a task to assigned child.
- `GET /api/tasks/sent` — List tasks sent by current user.
- `GET /api/tasks/received` — List sanitized tasks received from Anonymous Santa.
- `GET /api/tasks/:taskId` — Get task detail (sanitized for recipient).
- `PATCH /api/tasks/:taskId/status` — Update task status (`in_progress`, `completed`, `sent`, `cancelled`).
- `GET /api/tasks/:taskId/messages` — Get anonymized conversation messages.
- `POST /api/tasks/:taskId/messages` — Post an anonymous message.

## Notifications
- `GET /api/notifications` — List user's notifications.
- `PATCH /api/notifications/:id/read` — Mark single notification as read.
- `POST /api/notifications/read-all` — Mark all notifications as read.
