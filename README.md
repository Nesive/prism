# Prism

[中文](./README.zh-CN.md)

A self-hosted identity platform built on Cloudflare Workers, for apps that use OAuth 2.0, OpenID Connect or SAML 2.0. Deploy globally in minutes with zero servers.

## Features

- **OAuth 2.0 + OpenID Connect** — authorization code + PKCE, RS256 ID tokens, introspection / revocation, UserInfo, Discovery, JWKS
- **SAML 2.0 identity provider** — sign in to apps that only speak SAML: metadata, signed assertions, per-app ACS URLs and NameID
- **Step-up 2FA** — server-initiated, action-pinned re-confirmation with sudo grace windows for sensitive operations
- **Social & federated login** — GitHub, Google, Microsoft, Discord, Telegram, X, Cloudflare, Generic OIDC, Generic OAuth 2 — multiple sources of the same type
- **Multi-factor auth** — multiple TOTP authenticators per account, passkeys (WebAuthn), GPG keys (incl. ML-DSA), backup codes
- **Teams** — shared ownership of apps and domains, roles, invites, transfer-ownership, site-floor join requirements
- **App registry** — users register and manage their own apps (OAuth and SAML); admins can verify; cross-app permission scopes
- **Domain verification** — DNS TXT, HTML meta, or `.well-known` — pick per domain, auto re-verify
- **Bot protection** — Cloudflare Turnstile, hCaptcha, reCAPTCHA v3, GeeTest or Cap (proof-of-work); also gates 2FA confirmations
- **Webhooks & notifications** — user + admin webhooks, app event streams (webhook / SSE / WebSocket), email + Telegram notifications with a rule engine
- **Public profiles** — opt-in `/u/<username>` and `/t/<team-id>` pages with per-field visibility, GPG keys, GitHub README sync
- **Encrypted at rest** — AES-GCM envelope + keyed HMAC, rooted in a Cloudflare Secrets Store binding
- **Admin panel** — user/app/team moderation, audit log, login errors, full site config
- **Customizable** — site name, icon, accent color, custom CSS, email provider, captcha provider
- **Edge-native + SSR** — Cloudflare Workers + D1 + KV + R2, server-side rendered React 19, no servers

## Stack

| Layer            | Technology                     |
| ---------------- | ------------------------------ |
| Runtime          | Cloudflare Workers             |
| Router           | Hono v4                        |
| Database         | Cloudflare D1 (SQLite)         |
| Cache / Sessions | Cloudflare KV                  |
| File storage     | Cloudflare R2                  |
| Frontend         | React 19 + FluentUI v9         |
| Routing          | React Router v7                |
| State            | Zustand v5 + TanStack Query v5 |

## Quick Start

You need [Bun](https://bun.sh) and a Cloudflare account (the free tier is enough).

```bash
git clone https://github.com/siiway/prism
cd prism/app
bun install
bun run setup
```

Setup signs you in to Cloudflare, asks for your URL, creates the database and storage, and deploys. Open your URL to create the admin account. See [Getting Started](https://docs.siiway.org/prism/getting-started) for details.

To update, in `app/`: `git pull`, `bun install`, `bun run deploy`.

To work on Prism itself, see [CONTRIBUTING.md](./.github/CONTRIBUTING.md).

## Documentation

- [Getting Started](https://docs.siiway.org/prism/getting-started) — full setup walkthrough
- [Configuration](https://docs.siiway.org/prism/configuration) — all site config keys + Wrangler bindings
- [Admin Guide](https://docs.siiway.org/prism/admin) — managing users, apps, teams, and settings
- [API Reference](https://docs.siiway.org/prism/api) — REST API documentation
- [OAuth / OIDC Guide](https://docs.siiway.org/prism/oauth) — integrating Prism as an identity provider
- [SAML Guide](https://docs.siiway.org/prism/saml) — signing in to apps that use SAML 2.0
- [Teams](https://docs.siiway.org/prism/teams) — shared ownership of apps and domains
- [Notifications](https://docs.siiway.org/prism/notifications) — email and Telegram notification rules
- [Audit Logs](https://docs.siiway.org/prism/audit-logs) and [App Notifications](https://docs.siiway.org/prism/app-notifications) — audit webhooks and app event streams
- [Cross-App Permissions](https://docs.siiway.org/prism/app-permissions) — exposing scopes to other apps
- [Personal Access Tokens](https://docs.siiway.org/prism/personal-access-tokens) and [Public Profiles](https://docs.siiway.org/prism/public-profile)

## License

GNU General Public License 3.0, see [LICENSE](./LICENSE). Third-party licenses are in [NOTICE.md](./NOTICE.md).

## About this fork

This is a fork of [siiway/prism](https://github.com/siiway/prism)
(GPL-3.0; see [LICENSE](./LICENSE) and [NOTICE.md](./NOTICE.md) for upstream
attribution), based on upstream commit `6d29eb6`. Upstream remains the
source of the platform itself; this fork layers a private deployment's
hardening and presentation on top, kept as small, separately reviewable
commits so upstream changes can still be merged:

- A refraction-themed sign-in / 2FA presentation and a 12-character minimum
  password length.
- A single-flight guard so an OAuth authorization decision can never be
  submitted twice, and localized Telegram audit notifications.
- Signing material in KV (RS256 private key, ML-DSA seed, session JWT
  secret, Cap RSW factors) envelope-encrypted with `SECRETS_KEY`, with
  admin-triggered RS256 rotation and dual-key JWKS during the grace window.
- Password hashes peppered with a `SECRETS_KEY`-derived HMAC
  (`pbkdf2p1:`), legacy hashes upgraded transparently on sign-in.
- Admin-issued one-time password reset links (30 minutes, hash-only
  storage, no email dependency); using one revokes every session and
  refresh token.
- Back-channel logout delivery audited per client, and sent on every
  credential revocation, not only sign-out.
- Safe-by-default switches: SAML, public profiles, and user-created teams
  (including sub-teams) are off until an admin opts in; social login has no
  seeded sources.
- Dependency upgrades from an OSV audit, with `overrides` pinning fixed
  transitive versions.

### Deploying this fork

`app/wrangler.jsonc` is gitignored because it contains account-specific
resource IDs. Copy the template and fill in your own Cloudflare resources
(D1 database, two KV namespaces, Secrets Store secret, domain):

```bash
cp app/wrangler.example.jsonc app/wrangler.jsonc
# edit app/wrangler.jsonc: database_id, KV ids, store_id, APP_URL, routes
cd app
bun install
bun run db:migrate:prod   # apply D1 migrations to the remote database
bun run deploy
```

Bind `SECRETS_KEY` (a 32-byte base64url key in Secrets Store) before first
use: without it, secrets and signing keys fall back to plaintext storage
and password hashes are unpeppered. Back that key up — losing it makes
encrypted values and peppered password hashes unrecoverable. Create the
first admin immediately after deploy (or pre-create it) and close public
registration in **Admin → Settings** if this is a private instance.

The sign-in scene's display font (ZhuZiAWan) is loaded same-origin from
`/fonts/zhuziwan/ZhuZiAWan-<n>.woff2`. Those slices are deployment-provided
and gitignored (`app/public/fonts/`): drop them there before building, or
serve them at that path from your own asset host. Without them the login
page falls back to the system font stack.
