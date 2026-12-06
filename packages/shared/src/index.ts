export type EventStatus =
  | 'draft'
  | 'registration_open'
  | 'registration_closed'
  | 'mapping_pending'
  | 'mapping_published'
  | 'active'
  | 'completed'
  | 'cancelled';

export type AssignmentMode = 'pre_mapped' | 'automatic';

export type RegistrationStatus = 'pending' | 'confirmed' | 'removed';

export type TaskCategory =
  | 'fun'
  | 'creative'
  | 'social'
  | 'food'
  | 'office_challenge'
  | 'custom';

export type TaskStatus =
  | 'draft'
  | 'sent'
  | 'received'
  | 'in_progress'
  | 'completed'
  | 'cancelled'
  | 'expired';

export type NotificationType =
  | 'account_verification'
  | 'event_invitation'
  | 'registration_confirmed'
  | 'assignment_published'
  | 'new_task'
  | 'new_reply'
  | 'task_reminder'
  | 'task_completed'
  | 'event_announcement'
  | 'identity_reveal';

export type EmailDeliveryStatus = 'pending' | 'sent' | 'failed' | 'retrying';

export type AccountRole = 'participant' | 'organizer';

export interface PublicProfile {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  giftPreferences?: string | null;
}

export interface UserProfile extends PublicProfile {
  email: string;
  role: AccountRole;
  emailVerified: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EventSummary {
  id: string;
  name: string;
  description: string | null;
  organizerId: string;
  isOrganizer: boolean;
  isParticipant: boolean;
  status: EventStatus;
  assignmentMode: AssignmentMode;
  startDate: string | null;
  endDate: string | null;
  registrationDeadline: string | null;
  taskDeadline: string | null;
  revealDate: string | null;
  isRevealed: boolean;
  participantCount: number;
  maxParticipants: number | null;
  registrationCode: string | null;
  createdAt: string;
}

export interface EventDetail extends EventSummary {
  allowedEmailDomains: string[];
  inviteOnly: boolean;
  showFullReveal: boolean;
  myRegistrationStatus: RegistrationStatus | null;
  mappingsPublishedAt: string | null;
}

export interface EventParticipantDTO {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  registrationStatus: RegistrationStatus;
  joinedAt: string;
}

/**
 * Returned to a Secret Santa for their own assignment ONLY.
 * Never includes any other participant's mapping.
 */
export interface AssignedChildDTO {
  eventId: string;
  eventName: string;
  publishedAt: string;
  child: PublicProfile;
}

/**
 * Returned to a participant ONLY after the organizer triggers/enables the final reveal.
 */
export interface RevealedSantaDTO {
  eventId: string;
  eventName: string;
  revealedAt: string;
  santa: PublicProfile;
}

export interface FullRevealEntryDTO {
  santa: PublicProfile;
  child: PublicProfile;
}

/**
 * Sanitized task DTO for the recipient (child).
 * Strictly omits santaUserId, santaUsername, santaEmail, or assignment internal IDs that could leak identity.
 */
export interface RecipientTaskDTO {
  id: string;
  eventId: string;
  eventName: string;
  title: string;
  description: string;
  category: TaskCategory;
  status: TaskStatus;
  deadline: string | null;
  attachmentUrl: string | null;
  senderLabel: 'Anonymous Santa';
  unreadCount: number;
  createdAt: string;
  completedAt: string | null;
}

/**
 * Task DTO for the sender (Santa).
 */
export interface SentTaskDTO {
  id: string;
  eventId: string;
  eventName: string;
  title: string;
  description: string;
  category: TaskCategory;
  status: TaskStatus;
  deadline: string | null;
  attachmentUrl: string | null;
  recipient: PublicProfile;
  unreadCount: number;
  createdAt: string;
  completedAt: string | null;
}

/**
 * Sanitized anonymous message DTO.
 * Never exposes authorUserId to the opposite party.
 */
export interface AnonymousMessageDTO {
  id: string;
  conversationId: string;
  taskId: string;
  senderLabel: string; // "Anonymous Santa" or "You" or child's displayName when viewed by Santa
  isMine: boolean;
  content: string;
  createdAt: string;
  readAt: string | null;
}

export interface AssignmentPairDTO {
  id?: string;
  santa: PublicProfile;
  child: PublicProfile;
  locked?: boolean;
}

export interface AssignmentValidationResult {
  valid: boolean;
  totalParticipants: number;
  mappedCount: number;
  errors: string[];
  unassignedSantas: PublicProfile[];
  unassignedChildren: PublicProfile[];
}

export interface CsvImportPreviewRow {
  rowNumber: number;
  santaUsername: string;
  childUsername: string;
  valid: boolean;
  errors: string[];
  santa?: PublicProfile;
  child?: PublicProfile;
}

export interface NotificationDTO {
  id: string;
  eventId: string | null;
  type: NotificationType;
  title: string;
  body: string;
  actionUrl: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface EventExclusionDTO {
  id: string;
  santa: PublicProfile;
  excludedChild: PublicProfile;
}

export interface OrganizerTaskItemDTO {
  id: string;
  title: string;
  category: TaskCategory;
  status: TaskStatus;
  deadline: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface OrganizerAnalyticsDTO {
  eventId: string;
  totalParticipants: number;
  pendingInvitations: number;
  assignmentMappedCount: number;
  mappingsPublished: boolean;
  totalTasks: number;
  completedTasks: number;
  pendingTasks: number;
  inProgressTasks: number;
}

export interface AuditLogDTO {
  id: string;
  eventId: string | null;
  actorUserId: string;
  actorUsername: string;
  action: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}
