# Chat with Gaurav — operations notes

Live at **https://chatwithgaurav.maysanlabs.com** (Let's Encrypt via Traefik).

## What it is

A realtime chat application — React (Vite) frontend + Express / Socket.IO API + MongoDB — forked from
`gaurav-8877/chatwithgaurav` into `maysan-labs/chatwithgaurav`. One container serves both the API and the
built frontend on the same origin, so no CORS or build-time API URL configuration is needed.

## Infrastructure

| Thing | Value |
|---|---|
| GitHub repo | `maysan-labs/chatwithgaurav`, branch `main` (fork of `gaurav-8877/chatwithgaurav`) |
| Dokploy project | Maysan ecosytem (`B9wwFwH3hflqejIrH9lgC`), environment `production` (`EPidD41etL2mzSckvws6c`) |
| Compose record | `chatwithgaurav` — `composeId` `MnLxp09ph3k62LWHahl95` |
| Dokploy appName | `compose-input-wireless-sensor-d9tkf7` |
| Compose path | `./dokploy-compose.yml` (git source, `autoDeploy: true`) |
| Domain row | `chatwithgaurav.maysanlabs.com` → service `chat-app`, port 3000 (`domainId` `5c4M8N8kg9PUljxmH4XOo`) |
| DNS | Cloudflare zone `maysanlabs.com`: `A chatwithgaurav 169.58.86.74`, DNS-only (`proxied: false`) |
| Containers | `compose-input-wireless-sensor-d9tkf7-chat-app-1` (node 22, port 3000), `…-chat-mongo-1` (mongo:7.0.50) |
| Volume | `chat-mongo-data` → `/data/db` |
| Network | compose default, pinned subnet `10.201.2.0/24` (host pool exhaustion — see dokploy-ops pitfalls 53/54) |

## Credentials

Runtime secrets live in the **Dokploy env block** for the `chatwithgaurav` compose (set with
`compose.saveEnvironment`) and are copied at `/opt/data/state/chatwithgaurav/env` (0600) on the ops box:

- `MONGO_USER` (default `chatify`), `MONGO_PASSWORD` — MongoDB root/app user (`authSource=admin`).
  `MONGO_INITDB_ROOT_PASSWORD` is only honoured when the data volume is first initialised. To rotate:
  `db.changeUserPassword("chatify", ...)` inside `chat-mongo`, then update both env vars and redeploy.
- `JWT_SECRET` — signs the `jwt` httpOnly session cookie. Rotating it logs every user out.
- `CLIENT_URL=https://chatwithgaurav.maysanlabs.com` — CORS allow-list for HTTP and Socket.IO.

## Integrations — supplied by the owner (Gaurav's app config), enabled 2026-12-18

| Variable | State | Notes |
|---|---|---|
| `CLOUDINARY_CLOUD_NAME` / `CLOUDINARY_API_KEY` / `CLOUDINARY_API_SECRET` | **ON**, verified | Profile-picture upload through `PUT /api/auth/update-profile` returned a `res.cloudinary.com/dvw2rx6q1/...` URL. Also used for chat images and group avatars. |
| `ARCJET_KEY` (`ARCJET_ENV=production`) | **ON**, verified for external traffic | Rate limit 100/min + bot detection + shield on `/api/auth/*`. Node adapter reads the client IP from Traefik's `X-Forwarded-For`; requests originating on this host (QA probes, curl) carry a private source IP so Arcjet logs `Client IP address is missing` and the middleware fails open — that is expected, external requests (checked via an outside fetcher) do not produce the warning. |
| `RESEND_API_KEY`, `EMAIL_FROM=onboarding@resend.dev`, `EMAIL_FROM_NAME=Gaurav` | **key valid, delivery limited** | Resend's test sender can only deliver to the Resend account owner (`gv88877@gmail.com`); signup welcome mail to any other address fails with 403 `validation_error` and is caught (`.catch`) so signup still returns 201. Since 2026-12-18 transactional mail goes through **SES SMTP** instead (below); Resend is only the fallback when SMTP is not configured. |
| `MONGO_URI` (owner's Atlas `cluster0.01zjnqa.mongodb.net`) | **NOT used** | `querySrv ENOTFOUND _mongodb._tcp.cluster0.01zjnqa.mongodb.net` from this host — the cluster does not exist / does not resolve. The stack keeps its own `chat-mongo`. |
| `JWT_SECRET` | **kept ours** | The supplied value (`hello`) is guessable and the site is public — a forged cookie would be account takeover. The generated 48-byte secret stays. |
| `CLIENT_URL`, `NODE_ENV` | **kept ours** | `https://chatwithgaurav.maysanlabs.com` and `production`; `http://localhost:5173` / `development` would break CORS and cookies on the live site. |
| `ANTHROPIC_API_KEY` | OFF | `/api/messages/ai` uses the built-in rule-based reply generator. |
| `FIREBASE_WEB_API_KEY` + `VITE_FIREBASE_*` | OFF | Phone OTP login disabled; its link is hidden on the login page. |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `MAIL_FROM` | **ON** (SES ap-south-1, `Chatify <sanjay@maysanlabs.com>`) | The one outbound mail path (`backend/src/lib/mailer.js` → `sendEmail`), used by welcome mail and password reset. Credentials copied from `/opt/data/.env` (`SES_SMTP_*`) into the Dokploy env block and `/opt/data/state/chatwithgaurav/env`. SES accepted both a welcome and a reset mail (`Message-ID <…@maysanlabs.com>` in the app log). |

## Password reset (added 2026-12-18)

- `POST /api/auth/forgot-password {email}` — creates a random 32-byte token, stores only its SHA-256
  hash on the user with a 30-minute expiry, mails `${CLIENT_URL}/reset-password?token=…`. Always answers
  200 with the same text whether or not the account exists (no email enumeration). Rate-limited by
  Arcjet with the rest of `/api/auth/*`.
- `POST /api/auth/reset-password {token, password}` — finds the user by token hash + unexpired, bcrypts
  the new password (min 6), clears the token (single use: a second call returns 400). Invalid/expired
  token → 400 "invalid or has expired".
- Frontend: `LoginPage` "Forgot password?" → `/forgot-password` (`ForgotPasswordPage.jsx`);
  the email link opens `/reset-password?token=…` (`ResetPasswordPage.jsx`) → redirects to `/login`.
- Known gap: the `jwt` cookie is stateless, so a session opened BEFORE the reset stays valid until it
  expires (7 days). Bumping `JWT_SECRET` invalidates everyone.

All applied secrets are in the Dokploy env block, mirrored at `/opt/data/state/chatwithgaurav/env`
(0600) and in the Maysan OS vault (Cloudinary, Resend, Arcjet rows added; verify: 3/3 match).

## Image uploads (added 2026-12-18)

- Backend: one helper `backend/src/lib/uploadImage.js` (`uploadImage` + `respondIfUploadError`) is the
  only path to Cloudinary — profile pic, chat image, group avatar, group message. It rejects non-image
  data URLs (400) and images over 8 MB decoded (413 "That image is too large…", Cloudinary's own cap is
  10 MB) and maps provider errors to 400/413/502 with a message the UI shows, never a bare 500.
- Frontend: `frontend/src/lib/image.js` `fileToImageDataUrl(file)` runs before every upload input
  (profile photo, chat image, group avatar). It decodes the picked file, scales the longest side to
  ≤1280 px (400 px for group avatars), and re-encodes it as JPEG — a 9 MB 3000×3000 test photo became a
  ~362 KB image (483 KB data URL) and uploaded in about 8 s including preview render. HEIC works on iOS; a format the browser cannot decode gets
  "That image could not be read. Please use a JPG or PNG photo." instead of a silent failure.
- `server.js` answers body-parser failures (payload over 50 MB, bad JSON) in JSON: 413 "That file is too
  large…" / 400 "Invalid request body.".
- `EditProfileModal` stays open on a failed save (`updateProfile` now returns true/false).
- Verified live: UI avatar upload with a 23 KB JPG and a 9 MB 3000×3000 photo succeeded; direct API
  uploads returned 413 for a 9 MB raw base64 image, 400 for a non-image data URL and 400 for junk.
  Test users and their Cloudinary assets were deleted afterwards.

## Boot log notes

- The `MONGOOSE Duplicate schema index on {"email":1}` warning is fixed — the redundant
  `userSchema.index({ email: 1 })` was removed (`unique: true` on the field already creates the index).
- `✦Aj WARN Client IP address is missing` / `Failed to build fingerprint` lines come only from requests
  that originate on this host (QA scripts, curl through Traefik), whose `X-Forwarded-For` carries a
  private IP. Real visitors arrive with a public IP in `X-Forwarded-For`, which the Arcjet Node adapter
  picks up; the middleware fails open either way. Not an error.
- GitHub pull requests opened from this fork show a red **Vercel** check: it is Gaurav's Vercel team
  asking a member to authorise the GitHub app. This site deploys through Dokploy, not Vercel, so the
  check is noise — PR #12 was closed as superseded (its commit was already on main).

## Health and verification

- `GET /api/health` → `{"status":"ok","db":true,"builtAt":"<image build time>","gitSha":…}`; returns 503
  while MongoDB is not connected. Used by the container healthcheck (Traefik refuses to route an
  unhealthy container).
- `builtAt` is baked into the image at build time — compare it with the deployment's `finishedAt` to prove
  the running artifact is the new build.
- Smoke test: signup → `GET /api/auth/check` → duplicate signup returns 400 → protected routes return 200;
  Socket.IO handshake with the `jwt` cookie receives `getOnlineUsers`.

## What differs from upstream (all in this fork)

- `Dockerfile`, `.dockerignore`, `dokploy-compose.yml` — added.
- `GET /api/health` in `backend/src/server.js`.
- Missing optional keys no longer crash boot: `lib/resend.js` (no client without key),
  `lib/arcjet.js` (no client without key) + pass-through middleware, `frontend/src/lib/firebase.js`
  (`auth = null` without a config) and `LoginPage.jsx` hides the phone link then.

## Known gaps

- No admin/seed account — anyone can sign up at `/signup`; there is no email verification or invite gate.
- No `GIT_SHA` is pinned on manual deploys; pass `GIT_SHA` through the Dokploy env block or deploy via
  `deploy_compose.py` if the commit identity is needed in `/api/health`.
