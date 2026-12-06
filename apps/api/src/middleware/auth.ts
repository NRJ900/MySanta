import type { FastifyRequest } from 'fastify';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { UserProfile } from '@mysanta/shared';
import { ForbiddenError, UnauthorizedError } from '../lib/errors.js';

export interface AuthenticatedUser {
  id: string;
  email: string;
  emailVerified: boolean;
  profile: UserProfile;
}

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: AuthenticatedUser;
  }
}

export function extractBearerToken(request: FastifyRequest): string | null {
  const authHeader = request.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token.length > 0) return token;
  }

  const cookieToken = request.cookies?.['mysanta_access_token'];
  if (cookieToken && cookieToken.length > 0) {
    return cookieToken;
  }

  const queryToken = (request.query as { token?: string } | undefined)?.token;
  if (queryToken && queryToken.length > 0) {
    return queryToken;
  }

  return null;
}

export function createAuthMiddleware(admin: SupabaseClient) {
  return async function requireAuth(request: FastifyRequest): Promise<void> {
    const token = extractBearerToken(request);
    if (!token) {
      throw new UnauthorizedError('Authentication token is required');
    }

    const { data: userData, error: userError } = await admin.auth.getUser(token);
    if (userError || !userData.user) {
      throw new UnauthorizedError('Invalid or expired session');
    }

    const user = userData.user;
    const { data: profile, error: profileError } = await admin
      .from('profiles')
      .select('id, username, display_name, email, role, email_verified, avatar_url, gift_preferences, created_at, updated_at')
      .eq('id', user.id)
      .single();

    if (profileError || !profile) {
      throw new UnauthorizedError('User profile not found');
    }

    const isVerified = Boolean(user.email_confirmed_at) || Boolean(profile.email_verified);
    if (isVerified && !profile.email_verified) {
      await admin.from('profiles').update({ email_verified: true }).eq('id', user.id);
    }

    request.authUser = {
      id: user.id,
      email: profile.email,
      emailVerified: isVerified,
      profile: {
        id: profile.id,
        username: profile.username,
        displayName: profile.display_name,
        email: profile.email,
        role: (profile.role as 'participant' | 'organizer') ?? 'participant',
        emailVerified: isVerified,
        avatarUrl: profile.avatar_url,
        giftPreferences: profile.gift_preferences ?? null,
        createdAt: profile.created_at,
        updatedAt: profile.updated_at,
      },
    };
  };
}

export async function requireVerifiedEmail(request: FastifyRequest): Promise<void> {
  if (!request.authUser) {
    throw new UnauthorizedError();
  }
  if (!request.authUser.emailVerified) {
    throw new ForbiddenError('Please verify your email address before joining or managing events.');
  }
}
