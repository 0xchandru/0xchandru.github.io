import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { adminApi, type LoginChallengeResponse } from '../lib/apiClient.js';
import { useAuth } from '../lib/authContext.js';
import { isWebAuthnSupported, startBrowserPasskeyRegistration } from '../lib/webauthn.js';
import { Badge, Button, Card, FormSheet, StatePanel } from '../components/ui/Primitives.js';
import { SkeletonBlock } from '../components/ui/Skeletons.js';
import { KeyIcon, ShieldIcon } from '../components/ui/Icons.js';
import { useToast } from '../components/ui/ToastProvider.js';

export function SecurityPage() {
  const qc = useQueryClient();
  const { pushToast } = useToast();
  const { session, refreshSession } = useAuth();

  const [pwSheetOpen, setPwSheetOpen] = useState(false);
  const [revokeSheetOpen, setRevokeSheetOpen] = useState(false);
  const [totpSheetOpen, setTotpSheetOpen] = useState(false);
  const [totpDisableSheetOpen, setTotpDisableSheetOpen] = useState(false);
  const [emailSheetOpen, setEmailSheetOpen] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwChallenge, setPwChallenge] = useState<LoginChallengeResponse | null>(null);
  const [pwOtp, setPwOtp] = useState('');

  const [reauthPassword, setReauthPassword] = useState('');
  const [reauthChallenge, setReauthChallenge] = useState<LoginChallengeResponse | null>(null);
  const [reauthOtp, setReauthOtp] = useState('');

  const [totpEnrollment, setTotpEnrollment] = useState<{
    secretBase32: string;
    otpauthUri: string;
  } | null>(null);
  const [totpVerifyCode, setTotpVerifyCode] = useState('');
  const [totpDisablePw, setTotpDisablePw] = useState('');
  const [totpDisableChallenge, setTotpDisableChallenge] = useState<LoginChallengeResponse | null>(
    null,
  );
  const [totpDisableOtp, setTotpDisableOtp] = useState('');

  const [emailStep, setEmailStep] = useState<1 | 2 | 3>(1);
  const [emailCurrentPw, setEmailCurrentPw] = useState('');
  const [newEmailInput, setNewEmailInput] = useState('');
  const [oldEmailChallenge, setOldEmailChallenge] = useState<LoginChallengeResponse | null>(null);
  const [oldEmailOtp, setOldEmailOtp] = useState('');
  const [newEmailChallenge, setNewEmailChallenge] = useState<LoginChallengeResponse | null>(null);
  const [newEmailOtp, setNewEmailOtp] = useState('');
  const [passkeyLabel, setPasskeyLabel] = useState('');

  const sessionsQuery = useQuery({
    queryKey: ['admin', 'sessions'],
    queryFn: () => adminApi.listSessions(),
  });

  const totpQuery = useQuery({
    queryKey: ['admin', 'totp-status'],
    queryFn: () => adminApi.getTotpStatus(),
  });

  const passkeysQuery = useQuery({
    queryKey: ['admin', 'passkeys'],
    queryFn: () => adminApi.getPasskeysStatus(),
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

  const startTotpEnrollMutation = useMutation({
    mutationFn: () => adminApi.beginTotpEnroll(),
    onSuccess: (res) => {
      setTotpEnrollment(res);
      setTotpVerifyCode('');
      setTotpSheetOpen(true);
    },
    onError: (err) => pushToast({ tone: 'error', title: 'TOTP setup failed', detail: err.message }),
  });

  const confirmTotpEnrollMutation = useMutation({
    mutationFn: () => adminApi.confirmTotpEnroll(totpVerifyCode.trim()),
    onSuccess: async () => {
      setTotpSheetOpen(false);
      setTotpEnrollment(null);
      setTotpVerifyCode('');
      await qc.invalidateQueries({ queryKey: ['admin', 'totp-status'] });
      pushToast({ tone: 'success', title: 'Authenticator App (TOTP) enabled' });
    },
    onError: (err) =>
      pushToast({ tone: 'error', title: 'Invalid 6-digit code', detail: err.message }),
  });

  const totpDisableChallengeMutation = useMutation({
    mutationFn: () => adminApi.requestTotpDisableChallenge(),
    onSuccess: (res) => {
      setTotpDisableChallenge(res);
      pushToast({ tone: 'info', title: 'Verification OTP sent to your email' });
    },
    onError: (err) => pushToast({ tone: 'error', title: err.message }),
  });

  const disableTotpMutation = useMutation({
    mutationFn: () =>
      adminApi.disableTotp({
        currentPassword: totpDisablePw,
        challengeId: totpDisableChallenge!.challengeId,
        code: totpDisableOtp.trim(),
      }),
    onSuccess: async () => {
      setTotpDisableSheetOpen(false);
      setTotpDisablePw('');
      setTotpDisableOtp('');
      setTotpDisableChallenge(null);
      await qc.invalidateQueries({ queryKey: ['admin', 'totp-status'] });
      pushToast({ tone: 'info', title: 'Authenticator App (TOTP) disabled' });
    },
    onError: (err) =>
      pushToast({ tone: 'error', title: 'Unable to disable TOTP', detail: err.message }),
  });

  const registerPasskeyMutation = useMutation({
    mutationFn: async () => {
      const options = await adminApi.createPasskeyRegisterOptions();
      const payload = await startBrowserPasskeyRegistration(options);
      return adminApi.verifyPasskeyRegistration({
        label: passkeyLabel.trim() || 'Device Passkey',
        id: payload.id,
        clientDataJSON: payload.clientDataJSON,
        ...(payload.attestationObject ? { attestationObject: payload.attestationObject } : {}),
        ...(payload.publicKeySpki ? { publicKeySpki: payload.publicKeySpki } : {}),
        transports: payload.transports,
      });
    },
    onSuccess: async (res) => {
      setPasskeyLabel('');
      await qc.invalidateQueries({ queryKey: ['admin', 'passkeys'] });
      pushToast({
        tone: 'success',
        title: 'Passkey registered',
        detail: `${res.passkey.label} saved for optional MFA alongside Email OTP.`,
      });
    },
    onError: (err) =>
      pushToast({ tone: 'error', title: 'Passkey registration failed', detail: err.message }),
  });

  const deletePasskeyMutation = useMutation({
    mutationFn: (id: string) => adminApi.deletePasskey(id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['admin', 'passkeys'] });
      pushToast({ tone: 'info', title: 'Passkey removed' });
    },
    onError: (err) =>
      pushToast({ tone: 'error', title: 'Unable to remove passkey', detail: err.message }),
  });

  const emailOldChallengeMutation = useMutation({
    mutationFn: () =>
      adminApi.requestEmailChangeChallenge({
        currentPassword: emailCurrentPw,
        newEmail: newEmailInput.trim(),
      }),
    onSuccess: (res) => {
      setOldEmailChallenge(res);
      setEmailStep(2);
      pushToast({ tone: 'info', title: 'Step 1 OTP sent to your current verified email' });
    },
    onError: (err) =>
      pushToast({ tone: 'error', title: 'Verification failed', detail: err.message }),
  });

  const emailNewInitiateMutation = useMutation({
    mutationFn: () =>
      adminApi.initiateEmailChange({
        currentPassword: emailCurrentPw,
        newEmail: newEmailInput.trim(),
        challengeId: oldEmailChallenge!.challengeId,
        code: oldEmailOtp.trim(),
      }),
    onSuccess: (res) => {
      setNewEmailChallenge(res);
      setEmailStep(3);
      pushToast({ tone: 'info', title: 'Step 2 OTP sent to your NEW email address' });
    },
    onError: (err) =>
      pushToast({ tone: 'error', title: 'OTP verification failed', detail: err.message }),
  });

  const emailConfirmMutation = useMutation({
    mutationFn: () =>
      adminApi.confirmEmailChange({
        challengeId: newEmailChallenge!.challengeId,
        code: newEmailOtp.trim(),
      }),
    onSuccess: async (res) => {
      setEmailSheetOpen(false);
      setEmailStep(1);
      setEmailCurrentPw('');
      setNewEmailInput('');
      setOldEmailOtp('');
      setNewEmailOtp('');
      setOldEmailChallenge(null);
      setNewEmailChallenge(null);
      await Promise.all([refreshSession(), invalidate()]);
      pushToast({
        tone: 'success',
        title: `Administrator email changed to ${res.newEmail}`,
        detail: `Revoked ${res.revokedOtherSessions} other session(s). Security alert sent to old email.`,
      });
    },
    onError: (err) =>
      pushToast({ tone: 'error', title: 'Email update failed', detail: err.message }),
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

        <Card
          title="Authenticator App (Optional TOTP MFA)"
          description="Optional secondary 6-digit authenticator factor alongside mandatory Email OTP."
          actions={
            totpQuery.data?.enabled ? (
              <div className="flex items-center gap-2">
                <Badge dot tone="success">
                  Enabled
                </Badge>
                <Button size="sm" variant="danger" onClick={() => setTotpDisableSheetOpen(true)}>
                  Disable TOTP
                </Button>
              </div>
            ) : (
              <Button
                size="sm"
                variant="primary"
                disabled={startTotpEnrollMutation.isPending}
                onClick={() => startTotpEnrollMutation.mutate()}
              >
                {startTotpEnrollMutation.isPending ? 'Generating Key...' : 'Setup Authenticator'}
              </Button>
            )
          }
        >
          <p className="text-xs text-[var(--text-secondary)]">
            {totpQuery.data?.enabled
              ? `Active since ${totpQuery.data.verifiedAt ? new Date(totpQuery.data.verifiedAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' }) : 'verified'}. Mandatory Email OTP stays always ON.`
              : 'Add any TOTP authenticator app (1Password, Bitwarden, Google Authenticator, Aegis) for an extra layer during login.'}
          </p>
        </Card>

        <Card
          title="Passkeys (Optional WebAuthn MFA)"
          description="Biometric or security-key login factor alongside mandatory Email OTP (requires fresh re-authentication to add or remove)."
          actions={
            <Button
              size="sm"
              variant="primary"
              disabled={registerPasskeyMutation.isPending || !isWebAuthnSupported()}
              onClick={() => registerPasskeyMutation.mutate()}
            >
              {registerPasskeyMutation.isPending ? 'Waiting for device...' : 'Register Passkey'}
            </Button>
          }
        >
          <div className="space-y-3">
            <input
              type="text"
              maxLength={80}
              value={passkeyLabel}
              onChange={(e) => setPasskeyLabel(e.target.value)}
              placeholder="Passkey label (e.g. Windows Hello, Touch ID)"
              className="admin-input text-xs"
            />
            {passkeysQuery.data?.items.length ? (
              <ul className="space-y-2">
                {passkeysQuery.data.items.map((pk) => (
                  <li
                    key={pk.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[var(--text-primary)]">{pk.label}</p>
                      <p className="font-mono text-[10px] text-[var(--text-muted)]">
                        {pk.algorithm} · Added{' '}
                        {new Date(pk.createdAt).toLocaleDateString('en-IN', {
                          timeZone: 'Asia/Kolkata',
                        })}
                        {pk.lastUsedAt
                          ? ` · Used ${new Date(pk.lastUsedAt).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}`
                          : ''}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-rose-500 hover:bg-rose-500/10 hover:text-rose-500"
                      disabled={deletePasskeyMutation.isPending}
                      onClick={() => deletePasskeyMutation.mutate(pk.id)}
                    >
                      Remove
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-[var(--text-secondary)]">
                {isWebAuthnSupported()
                  ? 'No passkeys registered yet. Mandatory Email OTP remains always ON.'
                  : 'WebAuthn Passkeys are unavailable in this browser environment.'}
              </p>
            )}
          </div>
        </Card>

        <Card
          title="Administrator Verified Email"
          description="Requires current password, OTP on current email, OTP on new email, and alerts the old address."
          actions={
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setEmailStep(1);
                setOldEmailChallenge(null);
                setNewEmailChallenge(null);
                setEmailSheetOpen(true);
              }}
            >
              Change Email
            </Button>
          }
        >
          <p className="font-mono text-xs text-[var(--text-primary)]">
            {session?.email || 'Loading verified email...'}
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

      {/* Optional TOTP Authenticator Enrollment Modal */}
      <FormSheet
        open={totpSheetOpen && Boolean(totpEnrollment)}
        onClose={() => setTotpSheetOpen(false)}
        title="Setup Authenticator App (TOTP)"
        description="Add this account to your authenticator app and enter the 6-digit code to activate."
      >
        {totpEnrollment ? (
          <div className="space-y-4">
            <div className="admin-muted space-y-2 rounded-xl p-3.5 text-xs">
              <p className="font-semibold text-[var(--text-primary)]">Manual Base32 Setup Key</p>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <code className="break-all font-mono text-sm font-bold tracking-wider text-[var(--accent)]">
                  {totpEnrollment.secretBase32}
                </code>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    void navigator.clipboard.writeText(totpEnrollment.secretBase32);
                    pushToast({ tone: 'success', title: 'Secret key copied' });
                  }}
                >
                  Copy Key
                </Button>
              </div>
              <p className="pt-1 text-[11px] text-[var(--text-muted)]">
                Or open direct TOTP link on mobile:{' '}
                <a href={totpEnrollment.otpauthUri} className="text-[var(--accent)] underline">
                  Open Authenticator App
                </a>
              </p>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
                Enter 6-Digit Authenticator Code
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                placeholder="000000"
                className="admin-input text-center font-mono text-lg tracking-[0.4em]"
                value={totpVerifyCode}
                onChange={(e) => setTotpVerifyCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              />
            </div>

            <div className="flex justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
              <Button type="button" variant="ghost" onClick={() => setTotpSheetOpen(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                disabled={totpVerifyCode.length !== 6 || confirmTotpEnrollMutation.isPending}
                onClick={() => confirmTotpEnrollMutation.mutate()}
              >
                {confirmTotpEnrollMutation.isPending ? 'Verifying...' : 'Activate TOTP'}
              </Button>
            </div>
          </div>
        ) : null}
      </FormSheet>

      {/* Disable TOTP Modal */}
      <FormSheet
        open={totpDisableSheetOpen}
        onClose={() => setTotpDisableSheetOpen(false)}
        title="Disable Optional Authenticator TOTP"
        description="Requires your current password and an 8-digit Email OTP."
      >
        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Current Password
            </label>
            <input
              type="password"
              className="admin-input"
              value={totpDisablePw}
              onChange={(e) => setTotpDisablePw(e.target.value)}
            />
          </div>
          <div className="admin-muted space-y-3 rounded-xl p-3.5">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={totpDisableChallengeMutation.isPending}
              onClick={() => totpDisableChallengeMutation.mutate()}
            >
              {totpDisableChallenge ? 'Resend Email OTP' : '1. Send Email OTP'}
            </Button>
            {totpDisableChallenge ? (
              <input
                type="text"
                inputMode="numeric"
                maxLength={8}
                placeholder="00000000"
                className="admin-input font-mono"
                value={totpDisableOtp}
                onChange={(e) => setTotpDisableOtp(e.target.value.replace(/\D/g, '').slice(0, 8))}
              />
            ) : null}
          </div>
          <div className="flex justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
            <Button type="button" variant="ghost" onClick={() => setTotpDisableSheetOpen(false)}>
              Cancel
            </Button>
            {totpDisableChallenge ? (
              <Button
                type="button"
                variant="danger"
                disabled={disableTotpMutation.isPending}
                onClick={() => disableTotpMutation.mutate()}
              >
                {disableTotpMutation.isPending ? 'Disabling...' : 'Confirm Disable TOTP'}
              </Button>
            ) : null}
          </div>
        </div>
      </FormSheet>

      {/* 2-Step Verified Email Change Modal */}
      <FormSheet
        open={emailSheetOpen}
        onClose={() => setEmailSheetOpen(false)}
        title="Change Administrator Email"
        description="Step 1 verifies your password & current email; Step 2 verifies your new email."
      >
        <div className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              Current Password
            </label>
            <input
              type="password"
              disabled={emailStep > 1}
              className="admin-input disabled:opacity-60"
              value={emailCurrentPw}
              onChange={(e) => setEmailCurrentPw(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">
              New Administrator Email
            </label>
            <input
              type="email"
              disabled={emailStep > 1}
              placeholder="new-admin@example.com"
              className="admin-input disabled:opacity-60"
              value={newEmailInput}
              onChange={(e) => setNewEmailInput(e.target.value)}
            />
          </div>

          {emailStep === 1 ? (
            <div className="flex justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
              <Button type="button" variant="ghost" onClick={() => setEmailSheetOpen(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                disabled={!emailCurrentPw || !newEmailInput || emailOldChallengeMutation.isPending}
                onClick={() => emailOldChallengeMutation.mutate()}
              >
                {emailOldChallengeMutation.isPending
                  ? 'Sending...'
                  : '1. Send OTP to Current Email'}
              </Button>
            </div>
          ) : null}

          {emailStep === 2 ? (
            <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
              <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                Enter 8-Digit OTP sent to {session?.email}
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={8}
                placeholder="00000000"
                className="admin-input font-mono"
                value={oldEmailOtp}
                onChange={(e) => setOldEmailOtp(e.target.value.replace(/\D/g, '').slice(0, 8))}
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={() => setEmailSheetOpen(false)}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  disabled={oldEmailOtp.length !== 8 || emailNewInitiateMutation.isPending}
                  onClick={() => emailNewInitiateMutation.mutate()}
                >
                  {emailNewInitiateMutation.isPending ? 'Sending...' : '2. Send OTP to New Email'}
                </Button>
              </div>
            </div>
          ) : null}

          {emailStep === 3 ? (
            <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
              <label className="block text-xs font-semibold text-[var(--text-secondary)]">
                Enter 8-Digit OTP sent to {newEmailInput}
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={8}
                placeholder="00000000"
                className="admin-input font-mono"
                value={newEmailOtp}
                onChange={(e) => setNewEmailOtp(e.target.value.replace(/\D/g, '').slice(0, 8))}
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" onClick={() => setEmailSheetOpen(false)}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  disabled={newEmailOtp.length !== 8 || emailConfirmMutation.isPending}
                  onClick={() => emailConfirmMutation.mutate()}
                >
                  {emailConfirmMutation.isPending ? 'Updating Email...' : '3. Confirm Email Change'}
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </FormSheet>
    </div>
  );
}
