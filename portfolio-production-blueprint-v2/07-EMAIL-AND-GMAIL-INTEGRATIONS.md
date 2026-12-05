# Email, Resend and Gmail Integration Architecture

## 1. Keep providers separate

There are two distinct products in Admin:

1. **Portfolio Mail (Resend)** — OTP delivery, contact acknowledgements, owner notifications, outbound replies and mail received through a configured Resend inbound address/domain.
2. **Gmail (Google OAuth)** — the user's existing Gmail mailbox. This is an optional, separately authorised connector.

Resend does not provide a complete Gmail mailbox and must never be presented as one.

## 2. Resend sending setup

- Verify `chandraprakash.me` for sending in Resend.
- Configure the provider-recommended SPF, DKIM and return-path DNS records.
- Publish a DMARC policy appropriate to the sender domain; start with monitoring if the domain's other senders are not yet inventoried, then tighten after alignment is verified.
- Outbound sender default: `Chandraprakash C <noreply@chandraprakash.me>` once domain verification succeeds.
- Set Reply-To to the actual monitored address. Do not assume `noreply@` can receive replies.
- Use branded, accessible plain-text and HTML templates for OTP, contact acknowledgement, owner alert, password/security alert and admin replies.
- Avoid putting sensitive message data in email subject lines or notifications.

## 3. Resend inbound setup

- Configure an inbound domain/address in Resend and the required MX/DNS settings. Use a real address confirmed by the owner/provider setup; do not invent an inbound address in production config.
- Create a dedicated endpoint such as `POST /v1/webhooks/resend`.
- Verify the webhook signature using the provider SDK/helper and the **raw request body**, including the signature ID/timestamp/signature headers. Do not JSON parse and re-stringify before signature verification.
- Store provider event ID and enforce a unique deduplication key before processing.
- Acknowledge quickly after signature verification and durable event insertion; process attachments and message parsing asynchronously.
- Handle retry/replay and out-of-order delivery safely.
- Retain only the email content and attachments required for the inbox feature; document retention and deletion.

## 4. Contact submission and delivery reliability

1. Validate the public contact request.
2. Apply Turnstile/rate limit/duplicate submission controls.
3. Insert the enquiry and an outbox event atomically.
4. Return success to the visitor once persistence succeeds; do not make visitor success depend on SMTP/API delivery.
5. Worker sends owner notification and visitor acknowledgement via Resend.
6. Record message/provider IDs and status.
7. Retry transient failures with bounded exponential backoff and jitter.
8. Do not retry permanent bounces/invalid addresses indefinitely.
9. Make webhook processing and send jobs idempotent.

Set `email_ack.enabled=true` by default, with a clear setting to disable it. Do not send marketing messages or add the visitor to a mailing list without separate consent.

## 5. Gmail OAuth integration (later phase)

### Scope and verification

- Use OAuth 2.0 authorization code flow with state, PKCE where supported, strict redirect URI validation and short-lived state nonce.
- Request the minimum scopes needed for the selected functions. Reading message bodies, sending, modifying labels/archive/trash and permanently deleting are different permissions.
- Google identifies Gmail `readonly`, `modify`, `compose` and `mail.google.com` scopes as restricted; `gmail.send` is sensitive. Public apps using sensitive/restricted scopes may require OAuth verification, and restricted-scope server storage/transmission may require a security assessment. Confirm current Google requirements before enabling this feature.
- Do not request full mailbox access just to show an account-connected status.
- Display exact granted scopes, data use and disconnect instructions to the owner.

### Token security

- OAuth client secret and refresh token remain server-side.
- Encrypt refresh tokens at rest with a modern authenticated encryption scheme (e.g. AES-256-GCM) using a key managed separately in a secret manager/KMS. Store ciphertext, nonce, tag and key version; rotate key versions deliberately.
- Never place refresh tokens in `site_settings`, browser local storage, Vite variables or logs.
- Support token revocation and deletion of stored tokens.

### Mail sync architecture

- Store provider IDs and sync cursors, not unnecessary duplicate copies of every message.
- Use Gmail threads and message IDs as canonical provider references.
- Use Gmail history synchronization and Pub/Sub push notifications when configured; implement watch renewal/expiry handling and periodic reconciliation because notifications may be delayed or missed.
- Download/store attachments only when needed. Private attachment bytes go to private R2 storage, not `media.chandraprakash.me`.
- Provide sync pause, disconnect, resync and error state.
- Do not claim full Gmail feature parity until implemented and tested.

## 6. Admin email UX

- Provider switch/tabs: Portfolio Mail (Resend) and Gmail (if connected).
- Clearly label sender identity and provider.
- Message list, thread view, search, read/unread, archive, reply composer and attachment viewer only for supported features.
- Never present unsupported Gmail controls as if they work.
- Use plain text and sanitized HTML rendering; block remote content by default where practical, and do not execute email HTML scripts.
