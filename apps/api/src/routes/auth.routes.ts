import type { FastifyInstance } from 'fastify';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  updateProfileSchema,
  usernameSchema,
} from '@mysanta/validation';
import type { AppContext } from '../app.js';
import { ConflictError, UnauthorizedError, ValidationError } from '../lib/errors.js';

export async function registerAuthRoutes(app: FastifyInstance, ctx: AppContext): Promise<void> {
  const { admin, anon, env, requireAuth } = ctx;
  const authCookieOptions = {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: env.NODE_ENV === 'production' ? ('none' as const) : ('lax' as const),
    path: '/',
  };
  const refreshCookieMaxAge = 60 * 60 * 24 * 30;

  // Rate-limited registration
  app.post(
    '/api/auth/register',
    {
      config: {
        rateLimit: { max: 10, timeWindow: '1 minute' },
      },
    },
    async (request, reply) => {
      const input = registerSchema.parse(request.body);

      // Server-side case-insensitive username uniqueness check
      const { data: existingUsername } = await admin
        .from('profiles')
        .select('id')
        .ilike('username', input.username)
        .maybeSingle();

      if (existingUsername) {
        throw new ConflictError('That username is already taken. Please choose another.');
      }

      // Check if email already exists (prevent enumeration by returning generic success)
      const { data: existingEmail } = await admin
        .from('profiles')
        .select('id')
        .ilike('email', input.email)
        .maybeSingle();

      if (existingEmail) {
        return reply.status(200).send({
          message:
            'If an account with that email does not already exist, a verification email has been sent.',
          requiresEmailVerification: true,
        });
      }

      const { data: authData, error: authError } = await anon.auth.signUp({
        email: input.email,
        password: input.password,
        options: {
          emailRedirectTo: `${env.APP_URL}/verify-email`,
          data: {
            username: input.username,
            display_name: input.fullName,
            role: input.role,
          },
        },
      });

      if (authError || !authData.user) {
        // Never leak whether email already exists in auth.users
        return reply.status(200).send({
          message:
            'If an account with that email does not already exist, a verification email has been sent.',
          requiresEmailVerification: true,
        });
      }

      const { error: profileError } = await admin.from('profiles').insert({
        id: authData.user.id,
        username: input.username,
        display_name: input.fullName,
        email: input.email,
        role: input.role,
        email_verified: Boolean(authData.user.email_confirmed_at),
      });

      if (profileError) {
        // Rollback auth user if profile insert fails
        await admin.auth.admin.deleteUser(authData.user.id);
        throw new ConflictError('Unable to create account with those details.');
      }

      return reply.status(201).send({
        message:
          'Account created! Please check your email inbox to verify your address before joining an event.',
        requiresEmailVerification: !authData.user.email_confirmed_at,
      });
    }
  );

  app.post(
    '/api/auth/login',
    {
      config: {
        rateLimit: { max: 15, timeWindow: '1 minute' },
      },
    },
    async (request, reply) => {
      const input = loginSchema.parse(request.body);

      const { data, error } = await anon.auth.signInWithPassword({
        email: input.email,
        password: input.password,
      });

      if (error || !data.session || !data.user) {
        throw new UnauthorizedError('Invalid email or password.');
      }

      const { data: profile } = await admin
        .from('profiles')
        .select('id, username, display_name, email, role, email_verified, avatar_url, gift_preferences, created_at, updated_at')
        .eq('id', data.user.id)
        .single();

      if (!profile) {
        throw new UnauthorizedError('Account profile not found.');
      }

      const emailVerified = Boolean(data.user.email_confirmed_at) || Boolean(profile.email_verified);
      if (emailVerified && !profile.email_verified) {
        await admin.from('profiles').update({ email_verified: true }).eq('id', data.user.id);
      }

      reply.setCookie('mysanta_access_token', data.session.access_token, {
        ...authCookieOptions,
        maxAge: data.session.expires_in,
      });
      reply.setCookie('mysanta_refresh_token', data.session.refresh_token, {
        ...authCookieOptions,
        maxAge: refreshCookieMaxAge,
      });

      return reply.send({
        accessToken: data.session.access_token,
        refreshToken: data.session.refresh_token,
        expiresAt: data.session.expires_at,
        user: {
          id: profile.id,
          username: profile.username,
          displayName: profile.display_name,
          email: profile.email,
          role: (profile.role as 'participant' | 'organizer') ?? 'participant',
          emailVerified,
          avatarUrl: profile.avatar_url,
          giftPreferences: profile.gift_preferences ?? null,
          createdAt: profile.created_at,
          updatedAt: profile.updated_at,
        },
      });
    }
  );

  app.post('/api/auth/refresh', async (request, reply) => {
    const body = (request.body as { refreshToken?: string } | undefined) ?? {};
    const refreshToken = body.refreshToken || request.cookies?.['mysanta_refresh_token'];
    if (!refreshToken) {
      throw new UnauthorizedError('Refresh token is required');
    }

    const { data, error } = await anon.auth.refreshSession({ refresh_token: refreshToken });
    if (error || !data.session) {
      reply.clearCookie('mysanta_access_token', authCookieOptions);
      reply.clearCookie('mysanta_refresh_token', authCookieOptions);
      throw new UnauthorizedError('Invalid or expired session');
    }

    reply.setCookie('mysanta_access_token', data.session.access_token, {
      ...authCookieOptions,
      maxAge: data.session.expires_in,
    });
    reply.setCookie('mysanta_refresh_token', data.session.refresh_token, {
      ...authCookieOptions,
      maxAge: refreshCookieMaxAge,
    });

    return reply.send({
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      expiresAt: data.session.expires_at,
    });
  });

  app.post('/api/auth/logout', async (request, reply) => {
    const token = request.cookies?.['mysanta_access_token'];
    if (token) {
      await admin.auth.admin.signOut(token).catch(() => undefined);
    }

    reply.clearCookie('mysanta_access_token', authCookieOptions);
    reply.clearCookie('mysanta_refresh_token', authCookieOptions);
    return reply.send({ success: true });
  });

  app.post(
    '/api/auth/forgot-password',
    {
      config: {
        rateLimit: { max: 5, timeWindow: '1 minute' },
      },
    },
    async (request, reply) => {
      const input = forgotPasswordSchema.parse(request.body);

      await anon.auth.resetPasswordForEmail(input.email, {
        redirectTo: `${env.APP_URL}/reset-password`,
      });

      // Always return the same response to prevent account enumeration
      return reply.send({
        message: 'If an account exists for that email, a password reset link has been sent.',
      });
    }
  );

  app.post(
    '/api/auth/reset-password',
    {
      config: {
        rateLimit: { max: 5, timeWindow: '1 minute' },
      },
    },
    async (request, reply) => {
      const input = resetPasswordSchema.parse(request.body);

      const { data: userData, error: userError } = await admin.auth.getUser(input.token);
      if (userError || !userData.user) {
        throw new ValidationError('Invalid or expired password reset token.');
      }

      const { error: updateError } = await admin.auth.admin.updateUserById(userData.user.id, {
        password: input.password,
      });

      if (updateError) {
        throw new ValidationError('Unable to reset password. Please request a new reset link.');
      }

      return reply.send({ message: 'Password updated successfully. You may now sign in.' });
    }
  );

  app.get('/api/auth/me', { preHandler: [requireAuth] }, async (request) => {
    return { user: request.authUser!.profile };
  });

  app.post(
    '/api/auth/resend-verification',
    {
      preHandler: [requireAuth],
      config: { rateLimit: { max: 3, timeWindow: '1 minute' } },
    },
    async (request) => {
      const user = request.authUser!;
      if (user.emailVerified) {
        return { message: 'Your email address is already verified.' };
      }

      await anon.auth.resend({
        type: 'signup',
        email: user.email,
        options: {
          emailRedirectTo: `${env.APP_URL}/verify-email`,
        },
      });

      return { message: 'Verification email sent. Please check your inbox.' };
    }
  );

  app.patch('/api/auth/me', { preHandler: [requireAuth] }, async (request) => {
    const input = updateProfileSchema.parse(request.body);
    const userId = request.authUser!.id;

    if (input.username) {
      const { data: existing } = await admin
        .from('profiles')
        .select('id')
        .ilike('username', input.username)
        .neq('id', userId)
        .maybeSingle();

      if (existing) {
        throw new ConflictError('That username is already taken.');
      }
    }

    const updates: Record<string, unknown> = {};
    if (input.displayName !== undefined) updates['display_name'] = input.displayName;
    if (input.username !== undefined) updates['username'] = input.username;
    if (input.avatarUrl !== undefined) updates['avatar_url'] = input.avatarUrl;
    if (input.giftPreferences !== undefined) updates['gift_preferences'] = input.giftPreferences;

    const { data: updated, error } = await admin
      .from('profiles')
      .update(updates)
      .eq('id', userId)
      .select('id, username, display_name, email, role, email_verified, avatar_url, gift_preferences, created_at, updated_at')
      .single();

    if (error || !updated) {
      throw new ValidationError('Failed to update profile.');
    }

    return {
      user: {
        id: updated.id,
        username: updated.username,
        displayName: updated.display_name,
        email: updated.email,
        role: (updated.role as 'participant' | 'organizer') ?? 'participant',
        emailVerified: updated.email_verified,
        avatarUrl: updated.avatar_url,
        giftPreferences: updated.gift_preferences ?? null,
        createdAt: updated.created_at,
        updatedAt: updated.updated_at,
      },
    };
  });

  app.get(
    '/api/auth/check-username',
    {
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    },
    async (request) => {
      const query = request.query as { username?: string };
      const parsed = usernameSchema.safeParse(query.username);
      if (!parsed.success) {
        return { available: false, reason: parsed.error.issues[0]?.message ?? 'Invalid username' };
      }

      const { data } = await admin
        .from('profiles')
        .select('id')
        .ilike('username', parsed.data)
        .maybeSingle();

      return { available: !data };
    }
  );
}
