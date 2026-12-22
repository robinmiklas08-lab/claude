# Step 5B-2B: sign-in by e-mail

Sign-in, sessions and sign-out for Supabase mode. **Off by default and not connected to any real project yet.** Profiles (the table
from migration 0004) are not read or created here: a signed-in visitor still sees the guest profile, plus their address in Settings.

## 1. The switch

| Setting | Meaning |
|---|---|
| `RESTO_AUTH_ENABLED` | Sign-in exists only with exactly `true`, and only in Supabase mode. Read when the server runs; no rebuild needed. |
| `RESTO_AUTH_SESSION_HOURS` | How long a browser keeps the session cookie. Repeat the time limit set in Supabase (Authentication, Sessions). Unset: the cookie ends with the browser session. |

Switched off, and always in demo mode, `/sign-in` and `/auth/confirm` answer 404, "Sign out" stays disabled and Auth is never asked.

## 2. How it works

- **Sign in**: `/sign-in` sends an e-mail with a code and a link. The link opens `/auth/confirm`, where only the button signs in, because
  mail scanners open links too. `type=invite` works the same way for an invitation sent by the administrator.
- **Session**: in HttpOnly cookies, so page scripts cannot read it. There is no Auth client in the browser.
- **Refresh**: only `middleware.ts`, only on `/profile`, `/sign-in` and `/auth`, and only with a session cookie. A page never refreshes: it
  could not store the result.
- **Who is signed in**: `getClaims()`, which verifies the signature. The catalogue is always read as a guest and never waits for Auth.
- **Sign out**: this device only. Favourites and reviews stay in the browser. **A sign-out is final**: another tab may be refreshing the
  session at that moment, and its late answer puts the session cookie back. The HttpOnly cookie `resto-signed-out` therefore lists the ids
  of the last 10 sessions signed out in this browser (no tokens). A session cookie with such an id counts as no session and is removed,
  without asking Auth. A new sign-in has a new id, so it is never blocked. The list outlives the session cookie by an hour, or ends with
  the browser session when `RESTO_AUTH_SESSION_HOURS` is unset.

## 3. When Auth fails

| What happens | What the visitor gets |
|---|---|
| No answer in 3 seconds, network error, 5xx, rate limit, unknown refusal | Guest view with the note "You haven't been signed out". **The cookies are not touched**; the session continues when Auth is back. |
| Auth says that the session has ended | Guest; the cookie is removed |
| Changed or anonymous token | Guest |
| Sign out while Auth is down or refuses | Signed out on this device, also against a late refresh; the session on the server ends by its own time limit |
| Auth renewed the session, but the answer came too late | As in the first row. The browser still has the previous token, which Supabase accepts (section 4) |

An access token that was copied before a sign-out stays valid until it expires (one hour by default). That is how Supabase works.

## 4. Refresh tokens: rotation and the 10-second interval

Every refresh replaces the refresh token. Supabase then treats an older one like this
([documentation](https://supabase.com/docs/guides/auth/sessions),
[source](https://github.com/supabase/auth/blob/513f51435e080d9c41b2844ff1ed007a2b198192/internal/tokens/service.go)):

| Refresh token | Result |
|---|---|
| Newest | A new one is issued |
| One step old, at any time | Accepted; returns the newest one. Covers an answer that was lost or came after our 3 seconds |
| Older, within the reuse interval (10 seconds by default) | Accepted. Covers several tabs that refresh at once |
| Older, later than that | Treated as stolen: **the whole session ends**, for the newest token too, and the visitor signs in again |

The last row needs an old copy of the cookie, for example in a second browser. One exception is known from the source: if a project moves
from the older token format to the newer one, an answer lost at that very moment can also end the session.

## 5. Settings in Supabase (Step 5B-2E, by hand)

Nothing below has been done or tried on a real project.

1. **Allow new users to sign up: off.** The app never creates accounts, but the public key alone could. Testers are added or invited in the
   dashboard, which keeps working. A tester who was only invited may have to use the invitation link once before codes work.
2. **Own SMTP sender.** The default one writes only to team members and sends two e-mails an hour.
3. **Templates.** Links must point at `/auth/confirm`; the default `{{ .ConfirmationURL }}` does not work with this app.

   | Template | Contents |
   |---|---|
   | Magic link | `{{ .Token }}` and `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email` |
   | Invite user | `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite` |

4. **Site URL**: the address of the app.
5. **Anonymous sign-ins: off.** The app and the profiles policies treat them as guests anyway.
6. **Refresh token rotation ("Detect and revoke potentially compromised refresh tokens"): on. Reuse interval: 10 seconds**, the default.
   A shorter interval signs people out when several tabs refresh at once; a longer one gives a stolen token more time.
7. **Access token expiry: 3600 seconds**, the default. Never close to 90 seconds or less: the library renews a token that has less than
   90 seconds left, so every visit would refresh.
8. **Session time limit**: the same number of hours goes into `RESTO_AUTH_SESSION_HOURS`. If the plan offers no such setting, leave the
   variable unset.

To check by hand after that: a code, a link and an invitation; a refresh after the access token has expired, in two tabs at once; signing
out in one tab while another reloads; and that a new address cannot sign up with the public key.

## 6. Known limits

- A tab that was already showing the account keeps showing it after a sign-out in another tab, until it is reloaded.
- If the browser never receives the answer to a sign-out (connection lost), nothing is removed and the page still offers "Sign out".
- An address without an account gets the same answer as any other, but the time to answer can differ, and so can the answer while the
  mail server itself is failing.
- Requests to Auth come from the server, so Supabase's limits per IP address count all visitors together. Review before a public pilot.
- No robot check (Turnstile) yet. Required before a public pilot.

## 7. Tests

`tests/unit/auth.spec.ts` (rules, cookies, outages), `tests/unit/guards.spec.ts` (nothing of this in the browser) and
`tests/e2e-supabase/auth.spec.ts` (the whole flow against a local stand-in for Auth). It follows the rules of section 4 for the newer
token format; the older format, the move between them and lock conflicts are not modelled. The stand-in is not Supabase: e-mails, templates and
the real limits can only be checked in Step 5B-2E.
