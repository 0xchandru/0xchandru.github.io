import { useEffect, useState, type FormEvent } from 'react';
import { CANONICAL_IDENTITY } from '@portfolio/shared';
import { adminApi, ApiClientError, type LoginChallengeResponse } from '../lib/apiClient.js';
import { useAuth } from '../lib/authContext.js';
import { useTheme, type ThemePreference } from '../lib/theme.js';
import { Badge, Button, Card } from '../components/ui/Primitives.js';

export function LoginPage() {
  const { setAuthenticatedSession } = useAuth();
  const { preference, setPreference } = useTheme();
  const [step, setStep] = useState<'password' | 'otp'>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [challenge, setChallenge] = useState<LoginChallengeResponse | null>(null);
  const [otpCode, setOtpCode] = useState('');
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

  const handleOtpSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting || !challenge) return;
    setSubmitting(true);
    setErrorMsg(null);

    try {
      const res = await adminApi.verifyOtp({
        challengeId: challenge.challengeId,
        code: otpCode.trim(),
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
    <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg-canvas)] px-4 py-12">
      <div className="mb-4 flex w-full max-w-md items-center justify-between">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-[var(--accent)]">
            {CANONICAL_IDENTITY.handle}
          </p>
          <h1 className="text-xl font-semibold tracking-tight">
            {CANONICAL_IDENTITY.handle} Admin Console
          </h1>
        </div>

        <select
          value={preference}
          onChange={(e) => setPreference(e.target.value as ThemePreference)}
          className="admin-input w-auto py-1.5 text-xs"
          aria-label="Theme preference"
        >
          <option value="system">System</option>
          <option value="dark">Dark</option>
          <option value="light">Light</option>
        </select>
      </div>

      <Card
        className="w-full max-w-md"
        title={step === 'password' ? 'Administrator Sign In' : 'Email Verification Required'}
        description="Single-owner access protected by password verification and mandatory 8-digit email OTP."
        actions={<Badge tone="info">Email OTP Always ON</Badge>}
      >
        {errorMsg ? (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-300"
          >
            {errorMsg}
          </div>
        ) : null}

        {infoMsg ? (
          <div
            role="status"
            className="mb-4 rounded-lg border border-sky-500/35 bg-sky-500/10 px-3 py-2 text-xs text-sky-700 dark:text-sky-300"
          >
            {infoMsg}
          </div>
        ) : null}

        {step === 'password' ? (
          <form onSubmit={handlePasswordSubmit} className="space-y-4">
            <div>
              <label htmlFor="admin-email" className="mb-1.5 block text-xs font-medium">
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
                placeholder="chandraprakash.codes@gmail.com"
              />
            </div>

            <div>
              <label htmlFor="admin-password" className="mb-1.5 block text-xs font-medium">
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
                className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300"
              >
                Resend email delivery is disabled in this environment. Configure{' '}
                <code className="font-mono">RESEND_API_KEY</code> on the API server to receive OTP
                codes by email.
              </div>
            ) : null}

            <div>
              <label htmlFor="admin-otp" className="mb-1.5 block text-xs font-medium">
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
                className="admin-input font-mono text-base tracking-[0.35em]"
                placeholder="00000000"
              />
            </div>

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
  );
}
