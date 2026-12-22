# Steps 5B-2B to 5B-2D: sign-in by e-mail and with Google, own profile

Sign-in, sessions and sign-out for Supabase mode. **Off by default and not connected to any real project yet.** Reviews, saved
places and follows stay in the browser, signed in or not.

## 1. The switch

| Setting | Meaning |
|---|---|
| `RESTO_AUTH_ENABLED` | Sign-in exists only with exactly `true`, and only in Supabase mode. Read when the server runs; no rebuild needed. |
| `RESTO_AUTH_SESSION_HOURS` | How long a browser keeps the session cookie. Repeat the time limit set in Supabase (Authentication, Sessions). Unset: the cookie ends with the browser session. |
| `RESTO_AUTH_GOOGLE_ENABLED` | Adds Google with exactly `true`, and only when the setting above is on and the one below is valid. |
| `RESTO_SITE_URL` | The address of the app, without a path. `https` only; `http` works for localhost with `RESTO_ENVIRONMENT=development`. |

Switched off, and always in demo mode, `/sign-in`, `/auth/confirm` and `/auth/callback` answer 404, "Sign out" stays disabled and Auth
is never asked. With only Google switched off, `/auth/callback` answers 404, there is no button and the rest works. The 404 of
`/auth/callback` has no page: it is a route, not a page.

## 2. How it works

- **Sign in**: `/sign-in` sends an e-mail with a code and a link. The link opens `/auth/confirm`, where only the button signs in, because
  mail scanners open links too. `type=invite` works the same way for an invitation sent by the administrator.
- **Google**: section 3.
- **Session**: in HttpOnly cookies, so page scripts cannot read it. There is no Auth client in the browser.
- **Refresh**: only `middleware.ts`, only on `/profile`, `/sign-in` and `/auth`, and only with a session cookie. A page never refreshes: it
  could not store the result.
- **Who is signed in**: `getClaims()`, which verifies the signature. The catalogue is always read as a guest and never waits for Auth.
- **Sign out**: this device only. Favourites and reviews stay in the browser. **A sign-out is final**: another tab may be refreshing the
  session at that moment, and its late answer puts the session cookie back. The HttpOnly cookie `resto-signed-out` therefore lists the ids
  of the last 10 sessions signed out in this browser (no tokens). A session cookie with such an id counts as no session and is removed,
  without asking Auth. A new sign-in has a new id, so it is never blocked. The list outlives the session cookie by an hour, or ends with
  the browser session when `RESTO_AUTH_SESSION_HOURS` is unset.

## 3. Sign-in with Google

1. The button on `/sign-in` runs a server action. It puts a one-time secret into an HttpOnly cookie (10 minutes) and sends the browser to
   Supabase, which sends it to Google.
2. Google returns to Supabase, and Supabase to `/auth/callback` with a one-time code.
3. The server trades the code and the secret for a session like any other. The secret is removed at every return,
   also after a cancelled or refused sign-in. A failed try never touches an earlier session.

| Threat | Protection |
|---|---|
| A link with somebody else's code | Useless without the secret in the same browser; Auth is not even asked when there is none |
| Another site starts the sign-in | An action accepts only requests from the app's own origin |
| A forged address or `Host` header chooses where to go | The way back comes from `RESTO_SITE_URL`, the last page is fixed, other parameters are ignored |
| Text in the address | Never shown or logged; the visitor sees one of four fixed messages |
| Google's own tokens | Supabase hands them over with the session; the app removes them before anything is stored |

**The app cannot refuse new Google accounts.** For e-mail it asks Supabase not to create any; for Google no such option exists. Only the
Supabase setting "Allow new users to sign up: off" keeps strangers out, so it comes before Google is switched on. Supabase links a Google
address to the existing or invited account with the same address, if Google has verified it.

## 4. The visitor's own profile

`/profile` of a signed-in visitor shows the row of `public.profiles` (migration 0004) that belongs to them. Without one, a form to set it
up takes the place of the header; the rest of the page and the app work without a profile.

- **Access**: on the server only, with the visitor's own token and the public key. The policies decide whose row it is. There is no
  service-role key, no cache, and no token in the page. Reading never refreshes or changes the session.
- **Fields**: name, username, city and bio. The username is chosen once. The avatar colour is read but cannot be chosen, and `locale` is
  not used. Nothing is suggested from the e-mail address or from Google. The city is not the "Default city" in Settings.
- **Rules**: `lib/profile.ts` repeats the checks of the migration, and a unit test compares the two. Reserved usernames are listed only in
  the migration. Whether a username is free is decided when it is saved, never before: an earlier answer could be out of date.
- **Accounts**: the form carries the id of the account that it was opened for. After a change of account in another tab nothing is saved.
- **Twice**: a double click, a second tab or a lost answer finds the existing profile. When two tabs change it, the last one wins.

| What happens | What the visitor gets |
|---|---|
| The database answers, and there is no row | The form to set up a profile |
| Anything else goes wrong while reading (3 seconds) | "We can't load your profile right now", **never the form**; still signed in |
| Saving fails (10 seconds) | A message; the form and its text stay |
| Auth is down | The guest view, as in section 5; no profile is asked for |

Reviews of this browser stay signed "Guest": on a shared computer they may be somebody else's.

## 5. When Auth fails

| What happens | What the visitor gets |
|---|---|
| No answer in 3 seconds, network error, 5xx, rate limit, unknown refusal | Guest view with the note "You haven't been signed out". **The cookies are not touched**; the session continues when Auth is back. |
| Auth says that the session has ended | Guest; the cookie is removed |
| Changed or anonymous token | Guest |
| Sign out while Auth is down or refuses | Signed out on this device, also against a late refresh; the session on the server ends by its own time limit |
| Auth renewed the session, but the answer came too late | As in the first row. The browser still has the previous token, which Supabase accepts (section 6) |
| Google: Auth fails at the last step | A message on `/sign-in`; an earlier session stays. The visitor starts again, because the code cannot be used twice |

An access token that was copied before a sign-out stays valid until it expires (one hour by default). That is how Supabase works.

## 6. Refresh tokens: rotation and the 10-second interval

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

## 7. Settings (Step 5B-2E, by hand)

Nothing below has been done or tried on a real project. **Migration 0004 comes first**, before `RESTO_AUTH_ENABLED` is set: without the table
every signed-in visitor sees that the profile cannot be loaded.

1. **Allow new users to sign up: off.** The app never creates accounts, but the public key alone could. Testers are added or invited in the
   dashboard, which keeps working. A tester who was only invited may have to use the invitation link once before codes work.
2. **Own SMTP sender.** The default one writes only to team members and sends two e-mails an hour.
3. **Templates.** Links must point at `/auth/confirm`; the default `{{ .ConfirmationURL }}` does not work with this app.

   | Template | Contents |
   |---|---|
   | Magic link | `{{ .Token }}` and `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email` |
   | Invite user | `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite` |

4. **Site URL**: the address of the app. **Redirect URLs**: exactly `<address of the app>/auth/callback`, no wildcards.
5. **Anonymous sign-ins: off.** The app and the profiles policies treat them as guests anyway.
6. **Refresh token rotation ("Detect and revoke potentially compromised refresh tokens"): on. Reuse interval: 10 seconds**, the default.
   A shorter interval signs people out when several tabs refresh at once; a longer one gives a stolen token more time.
7. **Access token expiry: 3600 seconds**, the default. Never close to 90 seconds or less: the library renews a token that has less than
   90 seconds left, so every visit would refresh.
8. **Session time limit**: the same number of hours goes into `RESTO_AUTH_SESSION_HOURS`. If the plan offers no such setting, leave the
   variable unset.
9. **Google, last, and only when item 1 is done and checked.** In Google Cloud, separately for each Supabase project: an OAuth client of the
   type "Web application" with the redirect URI `https://<project>.supabase.co/auth/v1/callback`, only the scopes `openid`, `email` and
   `profile`, and the testers on the list of test users. Then enter the client ID and secret in Supabase and switch the provider on.
   **The secret goes only there**: not into this repository, not into the app's settings, not into a message.
10. **On the server of the app**: `RESTO_SITE_URL`, then `RESTO_AUTH_GOOGLE_ENABLED=true`.

To check by hand after that: a code, a link and an invitation; a refresh after the access token has expired, in two tabs at once; signing
out in one tab while another reloads; that a new address cannot sign up with the public key;
and with Google: a tester, a tester who was only invited, a stranger (refused, and no new user in the dashboard) and cancelling;
and with two testers: setting up a profile, a username that is taken, and that neither sees the other's profile.

## 8. Known limits

- A tab that was already showing the account keeps showing it after a sign-out in another tab, until it is reloaded.
- If the browser never receives the answer to a sign-out (connection lost), nothing is removed and the page still offers "Sign out".
- An address without an account gets the same answer as any other, but the time to answer can differ, and so can the answer while the
  mail server itself is failing.
- Requests to Auth come from the server, so Supabase's limits per IP address count all visitors together. Review before a public pilot.
- Setting up a profile tells whether a username is taken. That cannot be avoided.
- A name such as "RESTO Support" is allowed. Only the owner sees it now; this needs a rule before profiles become public.
- If a session has been ended in another tab, or Auth fails and recovers during a save, and the page is sent again with that answer, the open
  form and its text disappear.
- Signing out of RESTO does not sign out of Google. On a shared computer the next person may get in with one click.
- Supabase stores the name and picture address that Google sends. The app does not use them; the privacy notice has to mention them.
- Who stays at Google for more than 5 minutes returns to the front page without an explanation. When Auth is down at the click on the
  button, the visitor sees an error page of Supabase.
- With two tabs signing in through Google at once, only the one that started last works; the other gets "didn't work".
- Google's window may name the Supabase address instead of RESTO until there is an own domain. It refuses to open inside some apps.
- No robot check (Turnstile) yet. Required before a public pilot.

## 9. Tests

`tests/unit/auth.spec.ts`, `google.spec.ts` and `profile.spec.ts` (rules, cookies, outages), `tests/unit/schema-contract.spec.ts` (profile rules
and rights against the migration), `tests/unit/guards.spec.ts` (nothing of this in the browser) and
`tests/e2e-supabase/auth.spec.ts`, `google.spec.ts` and `account-profile.spec.ts` (the whole flow against a local stand-in for Auth and Google). It follows the rules of section 6 for the newer
token format; the older format, the move between them and lock conflicts are not modelled. It takes the rules for profiles
from the migration, but it is not PostgreSQL: `supabase/tests/` checks the policies. The stand-in is not Supabase or Google: e-mails, consent, templates and
the real limits can only be checked in Step 5B-2E.
