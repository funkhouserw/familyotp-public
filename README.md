# Family OTP

Free, offline app for iPhone, iPad, and Android that helps families, older parents, and kids confirm calls, video calls, Zoom meetings, and texts with changing codes. No tracking, no accounts, and no internet connection.

## Repository layout

- `app/` — React Native + Expo app (iOS, iPadOS, Android)
- `site/` — Static website (`familyotp.com`)
- `SECURITY.md` — Security model, shared group invite note, and vulnerability reporting

## Running checks locally

```bash
cd app
npm install
npm run typecheck
npm test
```

## Transparency & contributions

This repository is published so anyone can audit the code and verify there is no tracking, analytics, or network access. Because the app is intentionally small and simple, unsolicited feature pull requests may be declined.

If you find a security issue, see [SECURITY.md](SECURITY.md).

## Brand & trademark

The **Family OTP** name, app icon, and `familyotp.com` domain are reserved and are not granted under any open-source code license.

## License

Copyright (c) 2026 Corporate Shill LLC. Licensed under the GNU Affero General Public License v3.0 (`AGPL-3.0-only`). See [LICENSE](LICENSE) for full terms.
