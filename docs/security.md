# Security notes

What is implemented, why, and what is knowingly left out.

## Authentication and sessions

| Piece | Implementation | Why |
|---|---|---|
| Passwords | bcrypt; signup requires 8+ characters with a letter and a number | Slow hash; basic strength floor |
| Access token | JWT (HS256), **15 minutes**, held **in memory only** in the SPA | A script injected into the page can't find a long-lived credential in `localStorage`. A stolen access token expires quickly. |
| Refresh token | 32 random bytes in an **httpOnly, SameSite=Strict** cookie scoped to `/api/v1/auth`, `Secure` when `COOKIE_SECURE=true` | JavaScript can't read it; it isn't sent cross-site (CSRF) or to other API paths |
| Storage | Only a SHA-256 hash of each refresh token is stored (`refresh_tokens`) | A database leak doesn't hand out live sessions |
| Rotation | Every `/auth/refresh` revokes the old token and issues a new one in the same *family* | Limits the lifetime of any one token |
| Reuse detection | Presenting an already-rotated token revokes the **whole family** | If an attacker and the user both hold a copy, the second use exposes the theft and ends both sessions |
| Logout | Revokes the family server-side and clears the cookie | Logout actually ends the session, not just the browser state |
| Deactivation | Deactivating a user, or changing their password, revokes all their refresh tokens. Every request reloads the user, so access stops immediately. | No 15-minute grace period for removed users |
| Token types | Email-verification links are JWTs with a `purpose` claim; the API rejects them as access tokens and vice versa | One kind of token can't be replayed as another |

## Rate limiting

| Endpoint | Limit | Response |
|---|---|---|
| `POST /auth/login` | 20 attempts per IP per minute | 429 + `Retry-After` |
| `POST /auth/login` | 5 **failed** attempts per account per 15 minutes (reset on success) | 429; the correct password is also refused while locked |
| `POST /auth/register` | 5 applications per IP per hour | 429 |
| `POST /auth/resend-verification` | 5 per IP per hour | 429 |
| `POST /auth/refresh` | 120 per IP per minute | 429 |

Behind nginx, uvicorn runs with `--proxy-headers` so the limit applies to the real client IP, not the proxy's. nginx overwrites `X-Forwarded-For` instead of appending to it, and the API port is published on loopback only, so a client can't dodge the limit by sending its own header.

**Known limitation:** the limiter is in-memory, per process. The Docker setup runs one API process, so this is correct here. With several workers or servers, each would count separately; the fix is a shared store (Redis) behind the same `limiter` interface.

## Account onboarding

- Signup never accepts a role or company: applicants are always `CUSTOMER` in a new `PENDING` company.
- The applicant must confirm their email (48-hour link) before an admin can approve them.
- Sign-in states are distinct but only revealed **after** the correct password: `email_unverified`, `account_pending`, `account_rejected`. A wrong password always gets the same generic 401, whether or not the email exists.
- `resend-verification` returns the same 202 for unknown emails, so it can't be used to discover accounts.

## Data access

- Every customer query is scoped by `company_id`; other companies' orders and invoices return **404** (not 403), so IDs can't be probed.
- Role checks are enforced on the server (`require_roles`); the React route guards only hide UI.
- Every state change writes an audit entry in the same transaction, including failed sign-ins with the IP address.

## Not implemented (and why it would matter in production)

- **HTTPS:** terminate TLS at the proxy and set `COOKIE_SECURE=true`.
- **Password reset:** the email infrastructure exists; a reset flow would reuse the purpose-token pattern.
- **MFA** for admin accounts.
- **Secrets management:** `JWT_SECRET` comes from the environment and has no default in Docker (placeholders and short values are refused at start-up); production would use a secrets manager and key rotation.
- **Shared rate-limit store** (see above) and a WAF or bot protection on signup.
- **Content-Security-Policy** headers in nginx, to further reduce XSS risk.
