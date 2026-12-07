import { useEffect, useState, type FormEvent } from 'react';
import { CANONICAL_IDENTITY } from '@portfolio/shared';
import { adminApi, ApiClientError, type LoginChallengeResponse } from '../lib/apiClient.js';
import { useAuth } from '../lib/authContext.js';
import {
  isWebAuthnSupported,
  startBrowserPasskeyAssertion,
  type PasskeyAssertionPayload,
} from '../lib/webauthn.js';
import { Badge, Button, Card, ThemeToggleButton } from '../components/ui/Primitives.js';
import { KeyIcon, ShieldIcon } from '../components/ui/Icons.js';

export function LoginPage() {
  const { setAuthenticatedSession } = useAuth();
  const [step, setStep] = useState<'password' | 'otp'>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [challenge, setChallenge] = useState<LoginChallengeResponse | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [passkeyAssertion, setPasskeyAssertion] = useState<PasskeyAssertionPayload | null>(null);
  const [verifyingPasskey, setVerifyingPasskey] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    setInfoMsg(null);

    try {
      const res = await adminApi.login({ email: email.trim(), password });
      setChallenge(res);
      setPasskeyAssertion(null);
      setCooldown(res.resendCooldownSeconds);
      setInfoMsg(res.message);
      setStep('otp');
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to verify credentials. Check API connectivity.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyPasskey = async () => {
    if (!challenge || verifyingPasskey) return;
    setVerifyingPasskey(true);
    setErrorMsg(null);
    try {
      const options = await adminApi.createPasskeyLoginOptions(challenge.challengeId);
      const assertion = await startBrowserPasskeyAssertion(options);
      setPasskeyAssertion(assertion);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to verify passkey on this device.');
    } finally {
      setVerifyingPasskey(false);
    }
  };

  const handleOtpSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting || !challenge) return;
    setSubmitting(true);
    setErrorMsg(null);

    try {
      const res = await adminApi.verifyOtp({
        challengeId: challenge.challengeId,
        code: otpCode.trim(),
        ...(totpCode.trim() ? { totpCode: totpCode.trim() } : {}),
        ...(passkeyAssertion ? { passkeyAssertion } : {}),
      });
      setAuthenticatedSession(res.session, res.csrfToken);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Invalid or expired verification code.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (!challenge || cooldown > 0 || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);

    try {
      const res = await adminApi.resendOtp(challenge.challengeId);
      setChallenge(res);
      setCooldown(res.resendCooldownSeconds);
      setInfoMsg(res.message);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to resend OTP code.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[var(--bg-canvas)] px-4 py-12">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-48 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full bg-blue-600/10 blur-3xl"
      />

      <div className="relative z-10 w-full max-w-md">
        <div className="mb-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent)] font-mono text-xs font-bold text-white shadow-md shadow-blue-600/25">
              0x
            </span>
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-widest text-[var(--accent)]">
                Control Plane
              </p>
              <h1 className="text-lg font-bold tracking-tight text-[var(--text-primary)]">
                {CANONICAL_IDENTITY.handle} Admin Console
              </h1>
            </div>
          </div>

          <ThemeToggleButton />
        </div>

        <Card
          className="w-full"
          title={step === 'password' ? 'Administrator Sign In' : 'Email Verification Required'}
          description="Single-owner access protected by password verification and mandatory 8-digit email OTP."
          actions={
            <Badge tone="info" dot>
              Email OTP Always ON
            </Badge>
          }
        >
          <div className="mb-5 grid grid-cols-2 gap-2 rounded-xl bg-[var(--bg-muted)] p-1 text-xs">
            <div
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 font-medium transition ${
                step === 'password'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              <KeyIcon className="h-3.5 w-3.5" />
              <span>1. Credentials</span>
            </div>
            <div
              className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 font-medium transition ${
                step === 'otp'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              <ShieldIcon className="h-3.5 w-3.5" />
              <span>2. Email OTP</span>
            </div>
          </div>

          {errorMsg ? (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs font-medium text-rose-600 dark:text-rose-300"
            >
              {errorMsg}
            </div>
          ) : null}

          {infoMsg ? (
            <div
              role="status"
              className="mb-4 rounded-xl border border-blue-500/35 bg-blue-500/10 px-3.5 py-2.5 text-xs font-medium text-blue-700 dark:text-blue-300"
            >
              {infoMsg}
            </div>
          ) : null}

          {step === 'password' ? (
            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="admin-email"
                  className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]"
                >
                  Admin Email
                </label>
                <input
                  id="admin-email"
                  type="email"
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="admin-input"
                  placeholder="Enter administrator email"
                />
              </div>

              <div>
                <label
                  htmlFor="admin-password"
                  className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]"
                >
                  Password
                </label>
                <input
                  id="admin-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="admin-input"
                />
              </div>

              <Button type="submit" variant="primary" className="w-full" disabled={submitting}>
                {submitting ? 'Verifying password...' : 'Continue to Email OTP'}
              </Button>
            </form>
          ) : (
            <form onSubmit={handleOtpSubmit} className="space-y-4">
              {challenge?.otpDeliveryStatus === 'provider_disabled' ? (
                <div
                  role="status"
                  className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-700 dark:text-amber-300"
                >
                  Resend email delivery is disabled in this environment. Configure{' '}
                  <code className="font-mono">RESEND_API_KEY</code> on the API server to receive OTP
                  codes by email.
                </div>
              ) : null}

              <div>
                <label
                  htmlFor="admin-otp"
                  className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]"
                >
                  8-Digit Verification Code
                </label>
                <input
                  id="admin-otp"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]{8}"
                  maxLength={8}
                  required
                  autoComplete="one-time-code"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 8))}
                  className="admin-input text-center font-mono text-lg font-semibold tracking-[0.4em]"
                  placeholder="00000000"
                />
              </div>

              {challenge?.passkeyRequired ? (
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-muted)] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)]">
                      Device Passkey (WebAuthn)
                    </span>
                    {passkeyAssertion ? (
                      <Badge dot tone="success">
                        Verified on device
                      </Badge>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={verifyingPasskey || !isWebAuthnSupported()}
                        onClick={() => void handleVerifyPasskey()}
                      >
                        {verifyingPasskey ? 'Waiting for passkey...' : 'Verify with Passkey'}
                      </Button>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                    {challenge.totpRequired
                      ? 'Confirm using your device passkey OR your 6-digit authenticator code below.'
                      : 'Verify your enrolled passkey alongside your 8-digit Email OTP.'}
                  </p>
                </div>
              ) : null}

              {challenge?.totpRequired ? (
                <div>
                  <label
                    htmlFor="admin-totp"
                    className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]"
                  >
                    6-Digit Authenticator App Code (TOTP)
                  </label>
                  <input
                    id="admin-totp"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    required={!challenge.passkeyRequired || !passkeyAssertion}
                    autoComplete="one-time-code"
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    className="admin-input text-center font-mono text-lg font-semibold tracking-[0.4em]"
                    placeholder="000000"
                  />
                </div>
              ) : null}

              <Button type="submit" variant="primary" className="w-full" disabled={submitting}>
                {submitting ? 'Verifying code...' : 'Verify OTP & Sign In'}
              </Button>

              <div className="flex items-center justify-between gap-2 pt-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setStep('password');
                    setOtpCode('');
                    setTotpCode('');
                    setChallenge(null);
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                >
                  Back to password
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={cooldown > 0 || submitting}
                  onClick={() => void handleResend()}
                >
                  {cooldown > 0 ? `Resend in ${cooldown}s` : 'Resend OTP'}
                </Button>
              </div>
            </form>
          )}
        </Card>
      </div>
    </div>
  );
}
