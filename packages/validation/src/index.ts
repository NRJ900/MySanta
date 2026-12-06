import { z } from 'zod';

export const usernameSchema = z
  .string()
  .trim()
  .min(3, 'Username must be at least 3 characters')
  .max(24, 'Username must be at most 24 characters')
  .regex(/^[a-zA-Z0-9_]+$/, 'Username may only contain letters, numbers, and underscores');

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
  .regex(/[0-9]/, 'Password must contain at least one number');

export const accountRoleSchema = z.enum(['participant', 'organizer']);

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name is required').max(100),
    username: usernameSchema,
    email: z.string().trim().email('Valid email address is required').toLowerCase(),
    role: accountRoleSchema.default('participant'),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
});

export const resetPasswordSchema = z
  .object({
    token: z.string().min(1, 'Reset token is required'),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const updateProfileSchema = z.object({
  displayName: z.string().trim().min(2, 'Display name must be at least 2 characters').max(100).optional(),
  username: usernameSchema.optional(),
  avatarUrl: z.string().url('Invalid avatar URL').nullable().optional(),
  giftPreferences: z.string().trim().max(1000).nullable().optional(),
});

export const eventStatusSchema = z.enum([
  'draft',
  'registration_open',
  'registration_closed',
  'mapping_pending',
  'mapping_published',
  'active',
  'completed',
  'cancelled',
]);

export const assignmentModeSchema = z.enum(['pre_mapped', 'automatic']);

export const optionalDateInputSchema = z
  .union([
    z.string().datetime(),
    z.string().regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/, 'Invalid date format'),
    z.literal(''),
    z.null(),
  ])
  .optional()
  .transform((val) => (val === '' || val === undefined ? null : val));

export const createEventSchema = z.object({
  name: z.string().trim().min(3, 'Event name must be at least 3 characters').max(120),
  description: z.string().trim().max(2000).nullable().optional(),
  startDate: optionalDateInputSchema,
  endDate: optionalDateInputSchema,
  registrationDeadline: optionalDateInputSchema,
  taskDeadline: optionalDateInputSchema,
  revealDate: optionalDateInputSchema,
  assignmentMode: assignmentModeSchema.default('automatic'),
  maxParticipants: z.number().int().min(2).max(5000).nullable().optional(),
  allowedEmailDomains: z.array(z.string().trim().toLowerCase().min(3)).max(20).optional().default([]),
  inviteOnly: z.boolean().optional().default(false),
  showFullReveal: z.boolean().optional().default(false),
});

export const updateEventSchema = createEventSchema.partial().extend({
  status: eventStatusSchema.optional(),
});

export const joinEventSchema = z.object({
  registrationCode: z.string().trim().min(4).max(32).optional(),
  inviteToken: z.string().trim().min(10).optional(),
});

export const inviteParticipantSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
});

export const addAssignmentMappingSchema = z
  .object({
    santaUserId: z.string().uuid('Invalid Santa user ID'),
    childUserId: z.string().uuid('Invalid child user ID'),
  })
  .refine((data) => data.santaUserId !== data.childUserId, {
    message: 'A participant cannot be assigned to themselves',
    path: ['childUserId'],
  });

export const selfAssignChildSchema = z.object({
  childUserId: z.string().uuid('Invalid child user ID'),
});

export const addExclusionSchema = z
  .object({
    santaUserId: z.string().uuid('Invalid Santa user ID'),
    excludedChildUserId: z.string().uuid('Invalid excluded child user ID'),
  })
  .refine((data) => data.santaUserId !== data.excludedChildUserId, {
    message: 'Cannot exclude a participant from themselves',
    path: ['excludedChildUserId'],
  });

export const csvImportSchema = z.object({
  csvContent: z.string().min(1, 'CSV content is required').max(500000),
  commit: z.boolean().default(false),
});

export const taskCategorySchema = z.enum([
  'fun',
  'creative',
  'social',
  'food',
  'office_challenge',
  'custom',
]);

export const taskStatusSchema = z.enum([
  'draft',
  'sent',
  'received',
  'in_progress',
  'completed',
  'cancelled',
  'expired',
]);

export const createTaskSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters').max(150),
  description: z.string().trim().min(5, 'Description must be at least 5 characters').max(4000),
  category: taskCategorySchema.default('fun'),
  deadline: optionalDateInputSchema,
  attachmentUrl: z.string().url('Invalid attachment URL').nullable().optional(),
  sendImmediately: z.boolean().default(true),
});

export const updateTaskStatusSchema = z.object({
  status: z.enum(['sent', 'in_progress', 'completed', 'cancelled']),
});

export const sendMessageSchema = z.object({
  content: z.string().trim().min(1, 'Message cannot be empty').max(2000),
});

export const eventAnnouncementSchema = z.object({
  title: z.string().trim().min(3).max(150),
  body: z.string().trim().min(5).max(3000),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type CreateEventInput = z.infer<typeof createEventSchema>;
export type UpdateEventInput = z.infer<typeof updateEventSchema>;
export type CreateTaskInput = z.infer<typeof createTaskSchema>;
export type SendMessageInput = z.infer<typeof sendMessageSchema>;
