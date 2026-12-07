import { createClient } from '@supabase/supabase-js';
import type { ApiEnv } from '../config/env.js';

export interface VerifiedIdentity {
  authUserId: string;
  email: string;
  emailVerified: boolean;
}

export interface IdentityProvider {
  isConfigured(): boolean;
  verifyPassword(email: string, password: string): Promise<VerifiedIdentity | null>;
  updatePassword(authUserId: string, newPassword: string): Promise<boolean>;
  updateEmail?(authUserId: string, newEmail: string): Promise<boolean>;
}

export class SupabaseIdentityProvider implements IdentityProvider {
  private readonly env: ApiEnv;

  constructor(env: ApiEnv) {
    this.env = env;
  }

  isConfigured(): boolean {
    return Boolean(this.env.SUPABASE_URL && this.env.SUPABASE_PUBLISHABLE_KEY);
  }

  async verifyPassword(email: string, password: string): Promise<VerifiedIdentity | null> {
    if (!this.isConfigured()) {
      return null;
    }

    const client = createClient(this.env.SUPABASE_URL, this.env.SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });

    const { data, error } = await client.auth.signInWithPassword({
      email,
      password,
    });

    // Discard transient provider session immediately; API issues its own opaque session after OTP.
    try {
      await client.auth.signOut();
    } catch {
      // Ignore signOut errors on transient client
    }

    if (error || !data.user || !data.user.email) {
      return null;
    }

    return {
      authUserId: data.user.id,
      email: data.user.email,
      emailVerified: Boolean(data.user.email_confirmed_at),
    };
  }

  async updatePassword(authUserId: string, newPassword: string): Promise<boolean> {
    if (!this.env.SUPABASE_URL || !this.env.SUPABASE_SECRET_KEY) {
      return false;
    }

    const adminClient = createClient(this.env.SUPABASE_URL, this.env.SUPABASE_SECRET_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });

    const { error } = await adminClient.auth.admin.updateUserById(authUserId, {
      password: newPassword,
    });
    return !error;
  }

  async updateEmail(authUserId: string, newEmail: string): Promise<boolean> {
    if (!this.env.SUPABASE_URL || !this.env.SUPABASE_SECRET_KEY) {
      return false;
    }

    const adminClient = createClient(this.env.SUPABASE_URL, this.env.SUPABASE_SECRET_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });

    const { error } = await adminClient.auth.admin.updateUserById(authUserId, {
      email: newEmail,
      email_confirm: true,
    });
    return !error;
  }
}
