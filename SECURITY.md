# Security

## Reporting a vulnerability

Email **security@familyotp.com** with steps to reproduce the issue, the app version, and your platform (iOS, iPadOS, or Android).

Family OTP is a free, offline community app with no bug bounty program. Please do not send automated scanner dumps or bounty requests.

## Security model

- **Offline only:** The app makes zero network calls, uses no accounts, and includes no ads, analytics, or telemetry. On Android, the manifest strips `INTERNET`, `ACCESS_NETWORK_STATE`, and `READ_MEDIA_IMAGES`.
- **1-on-1 pairing:** Two-way X25519 key exchange (`FOTP2.` QR code or 4-sentence text encoding), HKDF-SHA256 key derivation, and HMAC-SHA256 TOTP (`app/src/core/swapV2.ts`, `app/src/core/otp.ts`). Pairwise secrets never appear in 1-on-1 QR codes or text payloads.
- **On-device storage:** Secrets live in iOS Keychain (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`) or Android Keystore. Non-secret metadata lives in SQLite excluded from iCloud backup and Android Auto Backup (`allowBackup: false`).

## Shared group invites (`FOTP2G.` / `familyotp://group?d=...`)

Shared group invites (`app/src/core/groupInvite.ts`) are 1-way, 10-minute time-masked convenience invites meant for trusted channels. They are not end-to-end encrypted to a specific recipient. Anyone who intercepts a group invite and knows roughly when it was created can test minute buckets offline to recover the group secret. If an invite leaks, rotate the group code from the group screen. Use 1-on-1 pairing whenever you want isolated pairwise secrets.

## Known limits and out of scope

The following are outside what rotating codes can prevent and are documented on the website (`site/limitations.html`):

- A compromised, unlocked, or malware-infected phone.
- Someone coercing a family member to read a live code aloud.
- Scammers pretending to be a stranger (police, bank, hospital, lawyer) calling *about* a family member.
