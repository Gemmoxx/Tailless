// Sammelt die Lizenztexte aller Bibliotheken, die in der fertigen App stecken.
// Aufruf im Ordner app: node lizenzen.mjs <Zieldatei>
import { spawnSync } from "child_process";
import fs from "fs";
import path from "path";

const IST_LIZENZ = /^(licen[cs]e|copying|notice|copyright|unlicense)/i;
const texte = (ordner) =>
  fs
    .readdirSync(ordner, { withFileTypes: true })
    .filter((e) => e.isFile() && IST_LIZENZ.test(e.name))
    .map((e) => fs.readFileSync(path.join(ordner, e.name), "utf8").replaceAll("\r\n", "\n").trim());

const r = spawnSync("cargo", ["metadata", "--format-version", "1", "--locked", "--filter-platform", "x86_64-pc-windows-msvc"], {
  cwd: "src-tauri",
  encoding: "utf8",
  maxBuffer: 1 << 28,
});
if (r.status !== 0) throw Error(r.stderr || String(r.error));
const meta = JSON.parse(r.stdout);

// Nur was in die App kommt. Werkzeuge für Bau und Tests zählen nicht.
const knoten = new Map(meta.resolve.nodes.map((n) => [n.id, n]));
const drin = new Set();
const offen = [meta.resolve.root];
while (offen.length) {
  const id = offen.pop();
  if (drin.has(id)) continue;
  drin.add(id);
  for (const d of knoten.get(id).deps) if (d.dep_kinds.some((k) => k.kind === null)) offen.push(d.pkg);
}
drin.delete(meta.resolve.root);
const teile = meta.packages
  .filter((p) => drin.has(p.id))
  .map((p) => ({ name: `${p.name} ${p.version}`, lizenz: p.license, quelle: p.repository, texte: texte(path.dirname(p.manifest_path)) }));

for (const name of ["react", "react-dom", "scheduler", "@tauri-apps/api", "@fontsource-variable/manrope"]) {
  const ordner = path.join("node_modules", name);
  const p = JSON.parse(fs.readFileSync(path.join(ordner, "package.json"), "utf8"));
  teile.push({ name: `${name} ${p.version}`, lizenz: p.license, quelle: p.repository?.url ?? p.repository, texte: texte(ordner) });
}
// Diese Pakete liefern keinen eigenen Lizenztext mit. Er kommt aus demselben Repo oder von einem Paket mit gleicher Lizenz.
const eigen = (datei) => fs.readFileSync(path.join("../licenses", datei), "utf8").replaceAll("\r\n", "\n").trim();
const von = (anfang) => teile.find((t) => t.name.startsWith(anfang)).texte;
const ERSATZ = { "webview2-com": [eigen("webview2-rs.txt")], "alloc-stdlib": von("alloc-no-stdlib "), selectors: von("cssparser ") };
for (const t of teile.filter((t) => !t.texte.length)) t.texte = ERSATZ[Object.keys(ERSATZ).find((k) => t.name.startsWith(k))] ?? [];
teile.push({ name: "Microsoft WebView2 loader", lizenz: "BSD-3-Clause", quelle: "https://www.nuget.org/packages/Microsoft.Web.WebView2", texte: [eigen("WebView2-SDK.txt")] });
teile.sort((a, b) => a.name.localeCompare(b.name, "en"));

// Gleiche Texte stehen nur einmal da, mit allen Bibliotheken, für die sie gelten.
const gruppen = new Map();
for (const t of teile) for (const x of t.texte) gruppen.set(x, [...(gruppen.get(x) ?? []), t.name]);
const strich = "=".repeat(78);
fs.writeFileSync(
  process.argv[2],
  [
    "Tailless contains the following libraries and font. Their licenses are listed below.",
    teile.map((t) => `${t.name} | ${t.lizenz ?? "see below"} | ${t.quelle ?? "no link"}`).join("\n"),
    ...[...gruppen].map(([text, namen]) => `${strich}\n${namen.join(", ")}\n${strich}\n\n${text}`),
  ].join("\n\n") + "\n",
);

const arten = {};
for (const t of teile) arten[t.lizenz] = (arten[t.lizenz] ?? 0) + 1;
console.log(teile.length, "Bibliotheken", arten);
const ohne = teile.filter((t) => !t.texte.length).map((t) => t.name);
if (ohne.length) throw Error(`Ohne Lizenztext: ${ohne.join(", ")}`);
