# Operations Runbook

This document is a template for the production operator. Fill in actual provider dashboard links, contact paths, host names and plan-specific values before launch. Never paste secrets into this file.

## 1. Daily/weekly checks

- Review API 5xx/error rate, latency and availability.
- Review worker backlog, retry count and dead-letter events.
- Review failed Resend webhooks and email delivery/bounce events.
- Review expired or abandoned R2 upload intents and multipart uploads.
- Review unusual authentication failures and session anomalies.
- Confirm last successful database backup and backup destination.
- Review admin activity log for unexpected changes.

## 2. Deploy a release

1. Confirm CI is green and the commit is approved.
2. Check DB migrations are backward compatible and staged.
3. Take/verify backup if the migration is materially risky.
4. Apply migrations in the documented environment.
5. Deploy API and worker compatibility changes.
6. Deploy web/admin.
7. Run health, auth, contact, media and visual smoke checks.
8. Confirm cache revalidation and public content are correct.
9. Watch logs/alerts for the release observation window.
10. Record release version and outcome.

## 3. Suspected account compromise

1. Revoke all application sessions from the API/DB control plane.
2. Disable the admin allowlist record if necessary.
3. Change the Supabase Auth password from a trusted device/provider console.
4. Review admin audit, login events, R2 operations, Gmail OAuth activity and Resend activity.
5. Revoke Google OAuth tokens if Gmail was connected.
6. Rotate Resend/R2/DB/API secrets if evidence suggests exposure.
7. Check Git history, CI logs, build artifacts and browser bundles for leaked secrets.
8. Re-enable the admin only after recovery and fresh OTP verification.

## 4. Lost admin email/device

- Use the documented provider-console recovery process and offline recovery material.
- Do not create a public emergency login endpoint.
- Update the allowlisted admin identity only after identity proof and provider verification.
- Notify the old mailbox if it remains accessible.
- Revoke sessions and review audit history.

## 5. Leaked API/provider credential

- Revoke/rotate the affected credential at the provider immediately.
- Update the secret manager for the relevant environment.
- Restart/redeploy affected API/worker processes.
- Confirm old credential is rejected.
- Review provider logs and app logs for misuse.
- Record timeline and remediation in an incident note.

## 6. Database incident

- Stop risky writes if integrity is uncertain.
- Preserve logs and current backup metadata.
- Determine affected tables and time window.
- Restore into a separate staging project first where feasible.
- Validate row counts, constraints, RLS, content publication state and references.
- Plan production recovery against agreed RPO/RTO; communicate potential data loss before proceeding.
- Prefer forward repair when safe; do not run a blind full restore.

## 7. Media deletion or corruption

- Place the asset/content in a safe fallback state.
- Check media references and audit trail.
- Restore from versioned/backup original where available.
- Re-upload to a new immutable object key.
- Update DB references and revalidate public cache.
- Confirm CDN availability.

## 8. Resend incident

- Check domain verification, sending limits, bounce/complaint state and provider status.
- Contact submissions should remain persisted independently of email sends.
- Check outbox attempts and retry only transient failures.
- Verify webhook signing secret has not changed and raw-body parsing remains intact.
- Do not resend OTP codes already expired; create a new challenge through login flow.

## 9. Gmail integration incident

- Check OAuth token expiry/revocation, required scopes, Google API quota and Pub/Sub watch expiry.
- Stop repeated aggressive sync retries.
- Re-authorize from Admin if required.
- Reconcile history cursor using provider API before marking sync complete.
- If revoked, delete encrypted tokens and stop Gmail data access.

## 10. Runbook completion rule

Before launch, replace generic statements with actual provider consoles, named environments, responsible person, escalation contacts and exact tested commands. Do not put passwords, API keys or recovery codes in this document.
