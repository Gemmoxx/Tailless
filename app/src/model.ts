// Einstellungen der Maus, so wie die Oberfläche sie braucht.
// Die Übersetzung aus den Bytes passiert im Rust-Teil (siehe PROTOCOL.md).

import { tastenName } from "./tastatur";

export type TasteId = "links" | "rechts" | "mitte" | "zurueck" | "vor" | "dpi" | "radHoch" | "radRunter";
export type FilterTaste = "links" | "rechts" | "mitte" | "zurueck" | "vor";
export type Polling = "125" | "1000s" | "1000" | "2000" | "4000";
export type Gx = "aus" | "safe" | "speed";
export type Timer = { an: boolean; minuten: number };

export interface Einstellungen {
  stufen: [number, number, number, number];
  anzahl: number;
  aktiv: number;
  polling: Polling;
  tasten: Record<TasteId, string>;
  filter: Record<FilterTaste, number>;
  gxLinks: Gx;
  gxRechts: Gx;
  slamclick: boolean;
  /** Zehntelmillimeter, 7 bis 17 */
  liftOff: number;
  motionSync: boolean;
  angleSnapping: boolean;
  rippleControl: boolean;
  winkel: number;
  maxFps: boolean;
  energiesparen: Timer;
  tiefschlaf: Timer;
  ledAnheben: boolean;
}

/** Offene Änderungen. Bei Stufen, Tasten usw. stehen nur die Einträge drin, die wirklich angefasst wurden. */
export type Aenderungen = {
  [K in keyof Einstellungen]?: Einstellungen[K] extends object ? Partial<Einstellungen[K]> : Einstellungen[K];
};
type Werte = Record<string, unknown>;
const istObjekt = (x: unknown): x is Werte => typeof x === "object" && x !== null;

export function anwenden(maus: Einstellungen, offen: Aenderungen): Einstellungen {
  const r: Werte = { ...maus };
  for (const [k, v] of Object.entries(offen)) {
    const alt = r[k];
    r[k] = Array.isArray(alt) ? Object.assign([...alt], v) : istObjekt(v) ? { ...(alt as Werte), ...v } : v;
  }
  return r as unknown as Einstellungen;
}

/** Merkt sich nur, was von den angezeigten Werten abweicht, oder mit `alles` jeden Wert (Profil anwenden). */
export function merke(offen: Aenderungen, gezeigt: Einstellungen, teil: Partial<Einstellungen>, alles = false): Aenderungen {
  const r: Werte = { ...offen };
  for (const [k, v] of Object.entries(teil)) {
    const alt = (gezeigt as unknown as Werte)[k];
    if (istObjekt(v)) {
      const neu = Object.entries(v).filter(([u, w]) => alles || w !== (alt as Werte)[u]);
      r[k] = { ...(r[k] as Werte), ...Object.fromEntries(neu) };
    } else if (alles || v !== alt) r[k] = v;
  }
  return r as Aenderungen;
}

export type Verbindung = "funk" | "kabel" | "schlaf" | "getrennt";
export const NAME_MAX = 24;
export interface Profil {
  id: string;
  name: string;
  werte: Einstellungen;
}

export const TASTEN: Record<TasteId, string> = {
  links: "Left button",
  rechts: "Right button",
  mitte: "Wheel click",
  vor: "Front side button",
  zurueck: "Rear side button",
  dpi: "DPI button (bottom)",
  radHoch: "Wheel up",
  radRunter: "Wheel down",
};

/** Diese zwei Tasten ändert auch die Originalsoftware nicht. */
export const GESPERRT: Partial<Record<TasteId, string>> = {
  links: "This button always stays left click, so you can always control your PC.",
  dpi: "This button on the bottom of the mouse always switches to the next DPI stage.",
};

export const STANDARD_TASTEN: Record<TasteId, string> = {
  links: "maus:links",
  rechts: "maus:rechts",
  mitte: "maus:mitte",
  vor: "maus:vor",
  zurueck: "maus:zurueck",
  dpi: "dpi:weiter",
  radHoch: "maus:radHoch",
  radRunter: "maus:radRunter",
};

export const GRUPPEN: { id: string; name: string; eintraege: [string, string][] }[] = [
  {
    id: "maus",
    name: "Mouse",
    eintraege: [
      ["maus:links", "Left click"],
      ["maus:rechts", "Right click"],
      ["maus:mitte", "Middle click"],
      ["maus:vor", "Forward"],
      ["maus:zurueck", "Back"],
      ["maus:radHoch", "Scroll up"],
      ["maus:radRunter", "Scroll down"],
    ],
  },
  { id: "key", name: "Keyboard", eintraege: [] },
  {
    id: "media",
    name: "Media",
    eintraege: [
      ["media:play", "Play / Pause"],
      ["media:weiter", "Next track"],
      ["media:zurueck", "Previous track"],
      ["media:lauter", "Volume up"],
      ["media:leiser", "Volume down"],
      ["media:stumm", "Mute"],
      ["media:browser", "Open browser"],
      ["media:explorer", "Open File Explorer"],
    ],
  },
  { id: "dpi", name: "DPI", eintraege: [["dpi:weiter", "Next DPI stage"]] },
  { id: "aus", name: "Off", eintraege: [["aus", "No function"]] },
];

const NAMEN = new Map(GRUPPEN.flatMap((g) => g.eintraege));
export function belegungText(b: string): string {
  if (b.startsWith("key:")) return tastenName(b);
  if (b.startsWith("unbekannt:")) return "Unknown function";
  if (b.startsWith("dpi:fest:")) return `Fixed DPI ${b.slice(9)}`;
  return NAMEN.get(b) ?? b;
}

export const POLLING: { id: Polling; wert: string; zusatz?: string; text: string }[] = [
  { id: "4000", wert: "4000", text: "Smoothest. Uses the most battery and processing power." },
  { id: "2000", wert: "2000", text: "Smoother than normal, with shorter battery life." },
  { id: "1000", wert: "1000", text: "A good default for games and everyday use." },
  { id: "1000s", wert: "1000", zusatz: "power saving", text: "Same rate, but the wireless link uses less power." },
  { id: "125", wert: "125", zusatz: "office", text: "Longest battery life. Noticeably slower in games." },
];
export const pollingText = (p: Polling) => {
  const o = POLLING.find((x) => x.id === p)!;
  return `${o.wert} Hz${o.zusatz ? ` (${o.zusatz})` : ""}`;
};

export const STUFEN_LED = ["blue", "green", "yellow", "red"];
export const DPI_MIN = 10;
export const DPI_MAX = 30000;
/** Bis 10'000 in Zehnerschritten, darüber in Fünfzigerschritten (PROTOCOL.md, 6.1). */
export function rundeDpi(n: number): number {
  if (!Number.isFinite(n)) return DPI_MIN;
  const k = Math.min(DPI_MAX, Math.max(DPI_MIN, n));
  return k <= 10000 ? Math.round(k / 10) * 10 : Math.round(k / 50) * 50;
}

export const mm = (z: number) => `${(z / 10).toFixed(1)} mm`;
export const grad = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n)}°`;
const anAus = (b: boolean) => (b ? "On" : "Off");
const timer = (t: Timer) => (t.an ? `${t.minuten} min` : "Off");
const GX_TEXT: Record<Gx, string> = { aus: "Off", safe: "GX Safe", speed: "GX Speed" };

export interface Aenderung {
  name: string;
  alt: string;
  neu: string;
}

/** Was sich zwischen zwei Ständen unterscheidet, in lesbarer Form. */
export function vergleiche(a: Einstellungen, b: Einstellungen): Aenderung[] {
  const r: Aenderung[] = [];
  const add = (name: string, alt: string, neu: string) => {
    if (alt !== neu) r.push({ name, alt, neu });
  };
  a.stufen.forEach((s, i) => add(`DPI stage ${i + 1}`, String(s), String(b.stufen[i])));
  add("Number of stages", String(a.anzahl), String(b.anzahl));
  add("Active stage", String(a.aktiv + 1), String(b.aktiv + 1));
  add("Polling rate", pollingText(a.polling), pollingText(b.polling));
  (Object.keys(TASTEN) as TasteId[]).forEach((t) => add(TASTEN[t], belegungText(a.tasten[t]), belegungText(b.tasten[t])));
  add("GX mode left", GX_TEXT[a.gxLinks], GX_TEXT[b.gxLinks]);
  add("GX mode right", GX_TEXT[a.gxRechts], GX_TEXT[b.gxRechts]);
  // Mit GX gilt der Klickfilter dieser Taste nicht.
  const mitGx = { links: b.gxLinks !== "aus", rechts: b.gxRechts !== "aus", mitte: false, zurueck: false, vor: false };
  (Object.keys(a.filter) as FilterTaste[]).filter((t) => !mitGx[t]).forEach((t) =>
    add(`Click filter, ${TASTEN[t].toLowerCase()}`, String(a.filter[t]), String(b.filter[t])),
  );
  add("Slam click filter", anAus(a.slamclick), anAus(b.slamclick));
  add("Lift-off distance", mm(a.liftOff), mm(b.liftOff));
  add("Motion sync", anAus(a.motionSync), anAus(b.motionSync));
  add("Angle snapping", anAus(a.angleSnapping), anAus(b.angleSnapping));
  add("Ripple control", anAus(a.rippleControl), anAus(b.rippleControl));
  add("Sensor angle", grad(a.winkel), grad(b.winkel));
  add("Maximum sensor FPS", anAus(a.maxFps), anAus(b.maxFps));
  add("Power saving", timer(a.energiesparen), timer(b.energiesparen));
  add("Deep sleep", timer(a.tiefschlaf), timer(b.tiefschlaf));
  add("Light on lift-off", anAus(a.ledAnheben), anAus(b.ledAnheben));
  return r;
}

export const gleich = (a: Einstellungen, b: Einstellungen) => vergleiche(a, b).length === 0;

// --- Profildateien ---
type Regel = (x: unknown) => boolean;
const ganz =
  (von: number, bis: number): Regel =>
  (x) =>
    Number.isInteger(x) && (x as number) >= von && (x as number) <= bis;
const janein: Regel = (x) => typeof x === "boolean";
const eines =
  (namen: string[]): Regel =>
  (x) =>
    typeof x === "string" && namen.includes(x);
/** Genau diese Felder, keines mehr und keines weniger. */
const felder =
  (regeln: Record<string, Regel>): Regel =>
  (x) =>
    istObjekt(x) && Object.keys(x).length === Object.keys(regeln).length && Object.entries(regeln).every(([k, r]) => r(x[k]));
const jedes = (namen: string[], r: Regel) => felder(Object.fromEntries(namen.map((n) => [n, r])));
const dpi: Regel = (x) => ganz(DPI_MIN, DPI_MAX)(x) && rundeDpi(x as number) === x;
const belegung: Regel = (x) => {
  if (typeof x !== "string") return false;
  const [art, a, b, ...mehr] = x.split(":");
  if (art === "key") return ganz(0, 255)(Number(a || NaN)) && ganz(0, 255)(Number(b || NaN)) && !mehr.length;
  return NAMEN.has(x) || (x.startsWith("dpi:fest:") && dpi(Number(b))) || /^unbekannt:[0-9a-f ]{1,40}$/i.test(x);
};
const laufzeit = felder({ an: janein, minuten: ganz(0, 127) });
const REGELN: Record<keyof Einstellungen, Regel> = {
  // Nicht benutzte Stufen dürfen alles enthalten, was in zwei Byte passt.
  stufen: (x) => Array.isArray(x) && x.length === 4 && x.every(ganz(0, 65535)),
  anzahl: ganz(1, 4),
  aktiv: ganz(0, 3),
  polling: eines(POLLING.map((p) => p.id)),
  tasten: jedes(Object.keys(TASTEN), belegung),
  filter: jedes(["links", "rechts", "mitte", "zurueck", "vor"], ganz(0, 25)),
  gxLinks: eines(Object.keys(GX_TEXT)),
  gxRechts: eines(Object.keys(GX_TEXT)),
  slamclick: janein,
  liftOff: ganz(7, 20),
  motionSync: janein,
  angleSnapping: janein,
  rippleControl: janein,
  winkel: ganz(-127, 127),
  maxFps: janein,
  energiesparen: laufzeit,
  tiefschlaf: laufzeit,
  ledAnheben: janein,
};

/** Liest ein exportiertes Profil oder ein Backup der App. Nichts zurück heisst: Die Datei passt nicht. */
export function leseProfildatei(text: string, datei: string): { name: string; werte: Einstellungen } | undefined {
  let d: unknown;
  try {
    d = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!istObjekt(d)) return undefined;
  const w = d.werte ?? d.einstellungen;
  if (!felder(REGELN)(w)) return undefined;
  const werte = w as Einstellungen;
  if (werte.aktiv >= werte.anzahl || !werte.stufen.slice(0, werte.anzahl).every(dpi)) return undefined;
  // Backups heissen nach ihrer Zeit, zum Beispiel 2026-12-20_11-46-10-027.
  const zeit = typeof d.zeit === "string" && /^(\d{4}-\d\d-\d\d)_(\d\d)-(\d\d)/.exec(d.zeit);
  const name = zeit ? `Backup ${zeit[1]} ${zeit[2]}:${zeit[3]}` : typeof d.name === "string" ? d.name : "";
  const sauber = (s: string) => s.trim().slice(0, NAME_MAX);
  return { name: sauber(name) || sauber(datei.replace(/\.json$/i, "")) || "Imported profile", werte };
}

// --- Platzhalterdaten für den Entwurf. Keine echten Werte von der Maus. ---
const BASIS: Einstellungen = {
  stufen: [400, 800, 1600, 3200],
  anzahl: 4,
  aktiv: 1,
  polling: "1000",
  tasten: STANDARD_TASTEN,
  filter: { links: 4, rechts: 8, mitte: 8, vor: 8, zurueck: 8 },
  gxLinks: "aus",
  gxRechts: "aus",
  slamclick: true,
  liftOff: 10,
  motionSync: true,
  angleSnapping: false,
  rippleControl: false,
  winkel: 0,
  maxFps: false,
  energiesparen: { an: true, minuten: 1 },
  tiefschlaf: { an: true, minuten: 3 },
  ledAnheben: true,
};
export const DEMO_PROFILE: Profil[] = [
  { id: "gaming", name: "Gaming", werte: BASIS },
  {
    id: "desktop",
    name: "Desktop",
    werte: { ...BASIS, aktiv: 2, tasten: { ...STANDARD_TASTEN, zurueck: "key:1:6", vor: "key:1:25" } },
  },
  {
    id: "sparsam",
    name: "Battery saver",
    werte: { ...BASIS, polling: "125", motionSync: false, tiefschlaf: { an: true, minuten: 1 }, ledAnheben: false },
  },
];
