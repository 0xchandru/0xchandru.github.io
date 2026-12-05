import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { adminApi, type LoginChallengeResponse } from '../lib/apiClient.js';
import { useAuth } from '../lib/authContext.js';
import { Badge, Button, Card, StatePanel } from '../components/ui/Primitives.js';
import { useToast } from '../components/ui/ToastProvider.js';

export function SecurityPage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();
  const { refreshSession } = useAuth();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwChallenge, setPwChallenge] = useState<LoginChallengeResponse | null>(null);
  const [pwOtp, setPwOtp] = useState('');

  const [reauthPassword, setReauthPassword] = useState('');
  const [reauthChallenge, setReauthChallenge] = useState<LoginChallengeResponse | null>(null);
  const [reauthOtp, setReauthOtp] = useState('');

  const sessionsQuery = useQuery({
    queryKey: ['admin', 'sessions'],
    queryFn: () => adminApi.listSessions(),
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ['admin', 'sessions'] });

  const pwChallengeMutation = useMutation({
    mutationFn: () => adminApi.requestPasswordChallenge(),
    onSuccess: (res) => {
      setPwChallenge(res);
      pushToast({ tone: 'info', title: 'Password verification OTP issued', detail: res.message });
    },
    onError: (err) =>
      pushToast({ tone: 'error', title: 'OTP request failed', detail: err.message }),
  });

  const changePasswordMutation = useMutation({
    mutationFn: () =>
      adminApi.changePassword({
        currentPassword,
        newPassword,
        challengeId: pwChallenge!.challengeId,
        code: pwOtp.trim(),
      }),
    onSuccess: async (res) => {
      setCurrentPassword('');
      setNewPassword('');
      setPwOtp('');
      setPwChallenge(null);
      await invalidate();
      pushToast({
        tone: 'success',
        title: 'Password changed',
        detail: `Revoked ${res.revokedOtherSessions} other active session(s).`,
      });
    },
    onError: (err) =>
      pushToast({ tone: 'error', title: 'Password change rejected', detail: err.message }),
  });

  const revokeOneMutation = useMutation({
    mutationFn: (id: string) => adminApi.revokeSession(id),
    onSuccess: async () => {
      await invalidate();
      await refreshSession();
      pushToast({ tone: 'info', title: 'Session revoked' });
    },
  });

  const revokeOthersMutation = useMutation({
    mutationFn: () => adminApi.revokeOtherSessions(),
    onSuccess: async (res) => {
      await invalidate();
      pushToast({
        tone: 'success',
        title: 'Other sessions revoked',
        detail: `${res.revokedCount} session(s) terminated.`,
      });
    },
  });

  const startReauthMutation = useMutation({
    mutationFn: () => adminApi.requestReauthChallenge(),
    onSuccess: (res) => {
      setReauthChallenge(res);
      pushToast({ tone: 'info', title: 'Re-authentication OTP issued', detail: res.message });
    },
  });

  const globalRevokeMutation = useMutation({
    mutationFn: async () => {
      await adminApi.reauthenticate({
        password: reauthPassword,
        challengeId: reauthChallenge!.challengeId,
        code: reauthOtp.trim(),
      });
      return adminApi.revokeAllSessions();
    },
    onSuccess: async () => {
      await refreshSession();
    },
    onError: (err) =>
      pushToast({ tone: 'error', title: 'Global sign-out blocked', detail: err.message }),
  });

  const handlePasswordSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!pwChallenge) return;
    changePasswordMutation.mutate();
  };

  return (
    <div className="space-y-6">
      <Card
        title="Authentication Policy"
        description="Single active Super Admin allowlist enforcement. Public signup is permanently disabled."
        actions={<Badge tone="info">Email OTP Always ON</Badge>}
      >
        <p className="text-xs text-[var(--text-secondary)]">
          Every login and sensitive credential action requires password verification paired with an
          8-digit Email OTP challenge. There is no option to weaken or bypass OTP verification.
        </p>
      </Card>

      <Card
        title="Change Administrator Password"
        description="Requires current password plus a fresh 8-digit Email OTP challenge."
      >
        <form onSubmit={handlePasswordSubmit} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">Current Password</label>
              <input
                type="password"
                required
                className="admin-input"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">New Password (min 12 chars)</label>
              <input
                type="password"
                minLength={12}
                required
                className="admin-input"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="secondary"
              disabled={pwChallengeMutation.isPending}
              onClick={() => pwChallengeMutation.mutate()}
            >
              {pwChallenge ? 'Re-issue Password OTP' : '1. Send Verification OTP'}
            </Button>
            {pwChallenge ? (
              <>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]{8}"
                  maxLength={8}
                  required
                  placeholder="8-digit OTP"
                  className="admin-input w-44 font-mono"
                  value={pwOtp}
                  onChange={(e) => setPwOtp(e.target.value.replace(/\D/g, '').slice(0, 8))}
                />
                <Button type="submit" variant="primary" disabled={changePasswordMutation.isPending}>
                  2. Confirm Password Change
                </Button>
              </>
            ) : null}
          </div>
        </form>
      </Card>

      <Card
        title="Active & Recent Sessions"
        description="Opaque server-side hashed session cookies. Raw tokens are never exposed."
        actions={
          <Button
            size="sm"
            variant="secondary"
            disabled={revokeOthersMutation.isPending}
            onClick={() => revokeOthersMutation.mutate()}
          >
            Revoke Other Sessions
          </Button>
        }
      >
        {sessionsQuery.isLoading ? (
          <StatePanel kind="loading" title="Loading sessions..." />
        ) : sessionsQuery.isError ? (
          <StatePanel
            kind="error"
            title="Failed to load sessions"
            message={sessionsQuery.error.message}
          />
        ) : (
          <div className="space-y-3">
            {sessionsQuery.data?.items.map((sess) => (
              <div
                key={sess.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] p-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-medium">{sess.userAgentSummary}</span>
                    {sess.isCurrent ? <Badge tone="info">Current Session</Badge> : null}
                    {sess.revokedAt ? (
                      <Badge tone="danger">Revoked</Badge>
                    ) : (
                      <Badge tone="success">Active</Badge>
                    )}
                  </div>
                  <p className="mt-1 font-mono text-[var(--text-muted)]">
                    Last seen {new Date(sess.lastSeenAt).toLocaleString()} · Expires{' '}
                    {new Date(sess.absoluteExpiresAt).toLocaleDateString()}
                  </p>
                </div>
                {!sess.revokedAt ? (
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={revokeOneMutation.isPending}
                    onClick={() => revokeOneMutation.mutate(sess.id)}
                  >
                    Revoke
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card
        title="Global Sign-Out (Revoke All Sessions)"
        description="Sensitive action requiring fresh password + OTP re-authentication."
      >
        <div className="flex flex-wrap items-center gap-3">
          {!reauthChallenge ? (
            <Button
              variant="danger"
              size="sm"
              disabled={startReauthMutation.isPending}
              onClick={() => startReauthMutation.mutate()}
            >
              Start Fresh Re-auth to Revoke All
            </Button>
          ) : (
            <>
              <input
                type="password"
                placeholder="Confirm password"
                className="admin-input w-48"
                value={reauthPassword}
                onChange={(e) => setReauthPassword(e.target.value)}
              />
              <input
                type="text"
                inputMode="numeric"
                maxLength={8}
                placeholder="8-digit OTP"
                className="admin-input w-36 font-mono"
                value={reauthOtp}
                onChange={(e) => setReauthOtp(e.target.value.replace(/\D/g, '').slice(0, 8))}
              />
              <Button
                variant="danger"
                size="sm"
                disabled={globalRevokeMutation.isPending}
                onClick={() => globalRevokeMutation.mutate()}
              >
                Revoke All Sessions
              </Button>
            </>
          )}
        </div>
      </Card>
    </div>
  );
}
