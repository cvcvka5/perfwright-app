# Installing

Downloads are on the [Releases](https://github.com/cvcvka5/perfwright-app/releases/latest) page.

## Windows

Run `Perfwright_…_x64-setup.exe`. It installs for your user only, so it needs no administrator. Windows 10 may download Microsoft's WebView2 during setup. Windows 11 already has it.

The installer has no paid signing certificate, so SmartScreen may say "Windows protected your PC". Choose **More info**, then **Run anyway**.

## Linux

```sh
sudo apt install ./Perfwright_*_amd64.deb        # Ubuntu 22.04+, Debian 12+, Mint 21+
sudo dnf install ./Perfwright-*.x86_64.rpm       # Fedora
chmod +x Perfwright_*.AppImage && ./Perfwright_*.AppImage   # most others
```

The app uses WebKitGTK 4.1. The `.deb` and `.rpm` pull it in for you.

## macOS

Open the `.dmg` and drag Perfwright to Applications. It needs Apple silicon and macOS 11 or later.

The app is not notarized by Apple, so macOS blocks the first start. Open **System Settings > Privacy & Security** and choose **Open Anyway**.

## In a browser

Download `perfwright-….html` and open it. The whole program is that one file. It makes no network requests.

## Check a download

Each release has a `SHA256SUMS` file.

```sh
sha256sum --check --ignore-missing SHA256SUMS                # Linux
shasum -a 256 Perfwright_*.dmg                               # macOS, compare by eye
Get-FileHash .\Perfwright_*_x64-setup.exe                    # Windows PowerShell
```

## Where your projects are

Projects are saved on your computer, inside the app's or browser's own storage. The app and each browser keep separate lists. Clearing a browser's site data deletes the projects in it, so keep a copy of anything that matters: **Export > Project JSON**, or `Ctrl`/`Cmd` + `S`.
