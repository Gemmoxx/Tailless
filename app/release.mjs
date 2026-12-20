// Baut die fertige App. Ersetzt dabei die Ordner dieses PCs, sonst stünde der Benutzername in der EXE.
// Aufruf im Ordner app: npm run release
import { spawnSync } from "child_process";
import os from "os";
import path from "path";

// Der letzte passende Eintrag gilt, darum steht der genauere Ordner hinten.
const ordner = [[os.homedir(), "home"], [path.resolve("."), "app"]];
const flags = ordner.map(([von, nach]) => `--remap-path-prefix=${von}=${nach}`).join("\x1f");
const r = spawnSync("npx tauri build --no-bundle", { shell: true, stdio: "inherit", env: { ...process.env, CARGO_ENCODED_RUSTFLAGS: flags } });
process.exit(r.status ?? 1);
