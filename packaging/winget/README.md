# WinGet Initial Submission

Before `.github/workflows/winget.yml` can submit updates automatically, publish the initial manifest once to `microsoft/winget-pkgs`.

1. Install `wingetcreate`:
   ```powershell
   winget install Microsoft.WingetCreate
   ```
2. Generate and submit the initial manifest (replace `<VERSION>` and `<URL>` with the latest GitHub Release `.exe` URL):
   ```powershell
   wingetcreate new https://github.com/Sudarshan7a/real-discord-presence/releases/download/v<VERSION>/Game.Presence.Launcher.Setup.<VERSION>.exe
   ```
3. Create a fine-grained GitHub PAT with `public_repo` permission for `microsoft/winget-pkgs` and save it as the repository secret `WINGET_TOKEN`.
