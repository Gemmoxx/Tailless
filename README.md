# Tailless

A better Endgame Gear software: an unofficial settings app for Windows for the OP1w 4k v2 wireless mouse.

**Not affiliated with Endgame Gear.** This is a private project. It is not made, approved or supported by Endgame Gear or Pro Gamersware GmbH. "Endgame Gear", "OP1w" and "XM2w" are names of their owners and are used here only to say which mice the app works with.

![Quick settings page](docs/overview.png)

![Sensitivity page](docs/sensitivity.png)

## Download

1. Get `Tailless-0.1.0-windows.zip` from the [releases page](https://github.com/Gemmoxx/Tailless/releases) and unpack it.
2. Close the official Endgame Gear software, then start `Tailless.exe`. There is nothing to install.

The app needs Windows 10 or 11 (64-bit) and the Microsoft Edge WebView2 Runtime, which is already part of Windows 11. The app is not signed, so Windows may show a warning at the first start. If you do not want to trust the file, you can build it yourself.

## What it does

- DPI stages, polling rate, button assignment
- Click filters, GX mode, lift-off distance, sensor angle, motion sync, power saving and deep sleep
- Profiles, stored on your PC, with export and import
- Battery level, connection and firmware version
- Once a day it looks at the Endgame Gear download page for new versions. You can turn this off. Nothing is downloaded, and nothing about you, your PC or your mouse is sent.

It never changes the firmware. There is no account, no cloud and no telemetry.

## Supported mice

| Mouse | Status |
|---|---|
| OP1w 4k v2 | Read and save over the dongle, tested on one mouse with firmware 1.03 |
| XM2w 4k v2 | Read only, not tested |
| OP1w 4k, XM2w 4k | Read only, not tested |
| OP1 8k, XM2 8k and their v2 versions | Not supported |

Saving over the cable is locked for now, because it has not been tested.

Do you own one of the untested mice? Compare the values in this app with the official software and open an issue with the result. Saving gets unlocked for a model only after that.

## How it protects your mouse

1. Nothing is written until you press Save.
2. Before every write the app stores a backup in `%APPDATA%\local.op1w-control\sicherungen`. You can import a backup on the My profiles page.
3. After every write it reads the whole settings block back and compares every byte.
4. It only sends commands that are documented in [PROTOCOL.md](PROTOCOL.md) (in German).

The software comes without any warranty. You use it at your own risk.

## Going back to the official software

The settings are stored on the mouse in the same format, so both programs can read them. Close this app, then open the official software. Never run both at the same time. This app does not change or remove the official software.

## Build it yourself

You need Windows 10 or 11, [Node.js](https://nodejs.org) and [Rust](https://rustup.rs).

```powershell
cd app
npm install
npm run release
```

The finished program is `app\src-tauri\target\release\tailless.exe`. `npm run pruefe` tests the interface with a simulated mouse, `cargo test` in `app\src-tauri` tests the protocol code. Neither touches a real mouse. Code comments are in German.

## Thanks

The protocol notes build on work from [vole](https://github.com/johanneszab/vole) and [LeastOfficialEGGMouseConfigurator](https://github.com/luponix/LeastOfficialEGGMouseConfigurator), both MIT licensed. No code was taken from them. Some test data comes from the public USB recordings in vole.

The app uses the font [Manrope](https://github.com/sharanda/manrope) under the [SIL Open Font License](licenses/Manrope-OFL.txt).

## License

[MIT](LICENSE). The Manrope font has its own license, see above.
