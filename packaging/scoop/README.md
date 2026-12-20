# Scoop Bucket Setup

1. Create a public repo named `scoop-bucket` under your GitHub account.
2. Copy `game-presence-emulator.json` into `bucket/game-presence-emulator.json` in that repo.
3. Replace `REPLACE_WITH_SHA256_FROM_RELEASE_SHA256SUMS_TXT` with the SHA-256 hash from your release's `SHA256SUMS.txt`.
4. Push to `main`.
5. Users install with `scoop bucket add sudarshan https://github.com/Sudarshan7a/scoop-bucket` followed by `scoop install game-presence-emulator`.
