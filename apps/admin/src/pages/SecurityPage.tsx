import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { adminApi, type LoginChallengeResponse } from '../lib/apiClient.js';
import { useAuth } from '../lib/authContext.js';
import { Badge, Button, Card, FormSheet, StatePanel } from '../components/ui/Primitives.js';
import { SkeletonBlock } from '../components/ui/Skeletons.js';
import { KeyIcon, ShieldIcon } from '../components/ui/Icons.js';
import { useToast } from '../components/ui/ToastProvider.js';

export function SecurityPage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();
  const { refreshSession } = useAuth();

  const [pwSheetOpen, setPwSheetOpen] = useState(false);
  const [revokeSheetOpen, setRevokeSheetOpen] = useState(false);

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
      setPwSheetOpen(false);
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
      setRevokeSheetOpen(false);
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
        actions={
          <Badge dot tone="info">
            Email OTP Always ON
          </Badge>
        }
      >
        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
          Every login and sensitive credential action requires password verification paired with an
          8-digit Email OTP challenge. There is no option to weaken or bypass OTP verification.
        </p>
      </Card>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card
          title="Administrator Password"
          description="Requires current password plus a fresh 8-digit Email OTP challenge."
          actions={
            <Button size="sm" variant="primary" onClick={() => setPwSheetOpen(true)}>
              <KeyIcon className="h-3.5 w-3.5" />
              <span>Change Password</span>
            </Button>
          }
        >
          <p className="text-xs text-[var(--text-secondary)]">
            Changing the password automatically invalidates all other active sessions.
          </p>
        </Card>

        <Card
          title="Global Sign-Out"
          description="Sensitive action requiring fresh password + OTP re-authentication."
          actions={
            <Button size="sm" variant="danger" onClick={() => setRevokeSheetOpen(true)}>
              <ShieldIcon className="h-3.5 w-3.5" />
              <span>Revoke All Sessions</span>
            </Button>
          }
        >
          <p className="text-xs text-[var(--text-secondary)]">
            Terminates every active session including your current browser session.
          </p>
        </Card>
      </div>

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
          <div className="space-y-2.5">
            <SkeletonBlock className="h-14 w-full rounded-xl" />
            <SkeletonBlock className="h-14 w-full rounded-xl" />
          </div>
        ) : sessionsQuery.isError ? (
          <StatePanel
            kind="error"
            title="Failed to load sessions"
            message={sessionsQuery.error.message}
          />
        ) : (
          <div className="space-y-2.5">
            {sessionsQuery.data?.items.map((sess) => (
              <div
                key={sess.id}
                className="admin-muted flex flex-wrap items-center justify-between gap-3 rounded-xl p-3.5 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-semibold text-[var(--text-primary)]">
                      {sess.userAgentSummary}
                    </span>
                    {sess.isCurrent ? <Badge tone="info">Current Session</Badge> : null}
                    {sess.revokedAt ? (
                      <Badge dot tone="danger">
                        Revoked
                      </Badge>
                    ) : (
                      <Badge dot tone="success">
                        Active
                      </Badge>
                    )}
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)]">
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

      {/* Change Password Modal / Mobile Bottom-to-Top Drawer */}
      <FormSheet
        open={pwSheetOpen}
        onClose={() => setPwSheetOpen(false)}
        title="Change Administrator Password"
        description="Requires current password, a new 12+ char password, and an 8-digit Email OTP."
      >
        <form onSubmit={handlePasswordSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Current Password
            </label>
            <input
              type="password"
              required
              className="admin-input"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              New Password (min 12 chars)
            </label>
            <input
              type="password"
              minLength={12}
              required
              className="admin-input"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </div>

          <div className="admin-muted space-y-3 rounded-xl p-3.5">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={pwChallengeMutation.isPending}
              onClick={() => pwChallengeMutation.mutate()}
            >
              {pwChallenge ? 'Re-issue Password OTP' : '1. Send Verification OTP'}
            </Button>

            {pwChallenge ? (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                  8-Digit OTP Code
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]{8}"
                  maxLength={8}
                  required
                  placeholder="00000000"
                  className="admin-input font-mono"
                  value={pwOtp}
                  onChange={(e) => setPwOtp(e.target.value.replace(/\D/g, '').slice(0, 8))}
                />
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
            <Button type="button" variant="ghost" onClick={() => setPwSheetOpen(false)}>
              Cancel
            </Button>
            {pwChallenge ? (
              <Button type="submit" variant="primary" disabled={changePasswordMutation.isPending}>
                {changePasswordMutation.isPending ? 'Updating...' : '2. Confirm Password Change'}
              </Button>
            ) : null}
          </div>
        </form>
      </FormSheet>

      {/* Global Revoke Modal / Mobile Bottom-to-Top Drawer */}
      <FormSheet
        open={revokeSheetOpen}
        onClose={() => setRevokeSheetOpen(false)}
        title="Global Sign-Out (Revoke All Sessions)"
        description="Fresh password + 8-digit Email OTP verification is required."
      >
        <div className="space-y-4">
          {!reauthChallenge ? (
            <div className="space-y-3">
              <p className="text-xs text-[var(--text-secondary)]">
                Issue a fresh re-authentication challenge to unlock global session revocation.
              </p>
              <Button
                variant="danger"
                disabled={startReauthMutation.isPending}
                onClick={() => startReauthMutation.mutate()}
              >
                {startReauthMutation.isPending ? 'Issuing OTP...' : 'Send Re-Auth OTP Challenge'}
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                  Confirm Password
                </label>
                <input
                  type="password"
                  placeholder="Confirm password"
                  className="admin-input"
                  value={reauthPassword}
                  onChange={(e) => setReauthPassword(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                  8-Digit OTP
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={8}
                  placeholder="00000000"
                  className="admin-input font-mono"
                  value={reauthOtp}
                  onChange={(e) => setReauthOtp(e.target.value.replace(/\D/g, '').slice(0, 8))}
                />
              </div>
              <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
                <Button type="button" variant="ghost" onClick={() => setRevokeSheetOpen(false)}>
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  disabled={globalRevokeMutation.isPending}
                  onClick={() => globalRevokeMutation.mutate()}
                >
                  {globalRevokeMutation.isPending ? 'Revoking...' : 'Revoke All Sessions'}
                </Button>
              </div>
            </div>
          )}
        </div>
      </FormSheet>
    </div>
  );
}
