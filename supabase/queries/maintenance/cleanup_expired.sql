-- Reviewed Maintenance Query: Expire stale upload intents, OTP challenges, and old rate limit buckets
UPDATE public.media_upload_intents
   SET status = 'expired'
 WHERE status IN ('initiated', 'uploading')
   AND expires_at < now();

DELETE FROM public.admin_login_challenges
 WHERE created_at < now() - INTERVAL '30 days';

DELETE FROM public.admin_sessions
 WHERE (revoked_at IS NOT NULL AND revoked_at < now() - INTERVAL '30 days')
    OR absolute_expires_at < now() - INTERVAL '30 days';

DELETE FROM public.rate_limit_buckets
 WHERE updated_at < now() - INTERVAL '2 days';
