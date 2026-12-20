import { useEffect, useEffectEvent, useId, useRef, useState, type ReactNode } from "react";

const PFADE = {
  uebersicht: "M4 11 L12 4 L20 11 V20 H14.5 V14 H9.5 V20 H4 Z",
  empfindlichkeit: "M4 17 A9 9 0 1 1 20 17 M12 14 L16 8.5",
  tasten: "M12 3 C7.5 3 6 6 6 10 V15 C6 19 8.5 21 12 21 C15.5 21 18 19 18 15 V10 C18 6 16.5 3 12 3 Z M12 3 V10 M6 10.5 H18",
  profile: "M5 7 H19 M5 12 H19 M5 17 H13",
  klicks: "M9 9 L19 12.5 L14.5 14.5 L12.5 19 Z M9 3.5 V5.5 M3.5 9 H5.5 M5.1 5.1 L6.5 6.5",
  sensor: "M12 6 A6 6 0 1 1 11.99 6 M12 11 A1 1 0 1 1 11.99 11 M12 3 V6 M12 18 V21 M3 12 H6 M18 12 H21",
  energie: "M13 3 L6 13.5 H11.5 L10.5 21 L18 10 H12.5 Z",
  updates: "M12 4 V14 M8 10.5 L12 14.5 L16 10.5 M5 16 V20 H19 V16",
  unten: "M7 10 L12 15 L17 10",
  plus: "M12 5 V19 M5 12 H19",
  minus: "M5 12 H19",
  pfeil: "M5 12 H19 M13 6 L19 12 L13 18",
  kopie: "M9 9 H19 V19 H9 Z M15 9 V5 H5 V15 H9",
  export: "M12 4 V15 M7 10 L12 15 L17 10 M5 20 H19",
  import: "M12 15 V4 M7 9 L12 4 L17 9 M5 20 H19",
  stift: "M5 19 L6 15 L16 5 L19 8 L9 18 Z",
  muell: "M5 7 H19 M9 7 V4.5 H15 V7 M7 7 L8 20 H16 L17 7",
  neu: "M19.5 12 A7.5 7.5 0 1 1 17 6.4 M17.5 2.8 V6.8 H13.5",
  schloss: "M6 11 H18 V20 H6 Z M8.5 11 V8 A3.5 3.5 0 0 1 15.5 8 V11",
} as const;
export type IconName = keyof typeof PFADE;
export const Icon = ({ name, size = 20 }: { name: IconName; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" className="icon" aria-hidden="true">
    <path d={PFADE[name]} />
  </svg>
);

export const IconKnopf = (p: { name: IconName; text: string; onClick: () => void; disabled?: boolean; gross?: boolean }) => (
  <button
    type="button"
    className={`rund${p.gross ? " gross" : ""}`}
    aria-label={p.text}
    title={p.text}
    disabled={p.disabled}
    onClick={p.onClick}
  >
    <Icon name={p.name} size={p.gross ? 24 : 18} />
  </button>
);

export const Schalter = ({ an, onChange, label }: { an: boolean; onChange: (b: boolean) => void; label: string }) => (
  <button type="button" role="switch" aria-checked={an} aria-label={label} className="schalter" onClick={() => onChange(!an)}>
    <span />
  </button>
);

/** Titel der Seite, rechts davon ihre Aktionen. */
export const Titel = (p: { name: string; children?: ReactNode }) => (
  <header className="titel">
    <h1>{p.name}</h1>
    {p.children}
  </header>
);

/** Eine Einstellung als Karte: Name mit Schalter, ein Satz Erklärung, darunter das Bedienelement. */
export const Karte = (p: { name: string; text: string; schalter?: ReactNode; children?: ReactNode; breit?: boolean }) => (
  <section className={`karte${p.breit ? " breit" : ""}`}>
    <header>
      <h2>{p.name}</h2>
      {p.schalter}
    </header>
    <p>{p.text}</p>
    {p.children && <div className="bedienung">{p.children}</div>}
  </section>
);

export function Regler(p: {
  wert: number;
  min: number;
  max: number;
  step?: number;
  /** Wo die helle Spur beginnt, ohne Angabe links */
  von?: number;
  label: string;
  /** sichtbarer Wert rechts */
  anzeige?: string;
  /** Wert für Vorleseprogramme, wenn keiner sichtbar ist */
  vorlesen?: string;
  disabled?: boolean;
  /** Eigener Schritt für die Pfeiltasten, wenn `onChange` auf grössere Stufen rundet */
  schritt?: (richtung: 1 | -1) => void;
  onChange: (n: number) => void;
}) {
  const ort = (n: number) => Math.min(1, Math.max(0, (n - p.min) / (p.max - p.min)));
  const t = ort(p.wert);
  const start = ort(p.von ?? p.min);
  return (
    <div className={`regler${p.disabled ? " aus" : ""}`}>
      <div className="spur">
        <i style={{ transform: `translateX(${Math.min(t, start) * 100}%) scaleX(${Math.abs(t - start)})` }} />
        <b style={{ left: `${t * 100}%` }} />
        <input
          type="range"
          min={p.min}
          max={p.max}
          step={p.step ?? 1}
          value={p.wert}
          disabled={p.disabled}
          aria-label={p.label}
          aria-valuetext={p.vorlesen ?? p.anzeige}
          onChange={(e) => p.onChange(Number(e.target.value))}
          onKeyDown={(e) => {
            const richtung = ({ ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 } as const)[e.key];
            if (!richtung || !p.schritt) return;
            e.preventDefault();
            p.schritt(richtung);
          }}
        />
      </div>
      {p.anzeige !== undefined && <output>{p.anzeige}</output>}
    </div>
  );
}

export function Wahl<T extends string>(p: {
  wert: T;
  optionen: [T, string][];
  label: string;
  onChange: (t: T) => void;
}) {
  const name = useId();
  return (
    <div className="wahl" role="radiogroup" aria-label={p.label}>
      {p.optionen.map(([id, text]) => (
        <label key={id}>
          <input type="radio" name={name} checked={p.wert === id} onChange={() => p.onChange(id)} />
          <span>{text}</span>
        </label>
      ))}
    </div>
  );
}

/** Meldung über der ganzen App. Der helle Knopf bekommt den Fokus, Esc schliesst. */
export function Dialog(p: { titel: string; text: string; onZu: () => void; haken?: boolean; children: ReactNode }) {
  const id = useId();
  const karte = useRef<HTMLDivElement>(null);
  const zu = useEffectEvent(p.onZu);
  useEffect(() => {
    karte.current?.querySelector<HTMLElement>(".haupt-aktion")?.focus();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && zu();
    addEventListener("keydown", esc);
    return () => {
      removeEventListener("keydown", esc);
      // Der Knopf, der zum Dialog führte, ist oft weg, darum geht der Fokus zum Inhalt.
      document.querySelector("main")?.focus({ preventScroll: true });
    };
  }, []);
  return (
    <div className="bestaetigung" role="dialog" aria-modal="true" aria-labelledby={id}>
      <div className="karte" ref={karte}>
        {p.haken && (
          <div className="kreis">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 12.5 L10.5 17 L18 8" pathLength={1} />
            </svg>
          </div>
        )}
        <h2 id={id}>{p.titel}</h2>
        <p>{p.text}</p>
        {p.children}
      </div>
    </div>
  );
}

/** Zahlenfeld, das erst beim Verlassen oder mit Enter übernimmt. */
export function Zahlenfeld(p: { wert: number; label: string; onChange: (n: number) => void; className?: string; disabled?: boolean }) {
  const [text, setText] = useState(String(p.wert));
  useEffect(() => setText(String(p.wert)), [p.wert]);
  const fertig = () => {
    const n = parseInt(text.replace(/\D/g, ""), 10);
    if (Number.isNaN(n)) setText(String(p.wert));
    else {
      p.onChange(n);
      setText(String(p.wert));
    }
  };
  return (
    <input
      className={p.className}
      inputMode="numeric"
      autoComplete="off"
      aria-label={p.label}
      disabled={p.disabled}
      value={text}
      style={{ width: `${Math.max(2, text.length) + 0.4}ch` }}
      onChange={(e) => setText(e.target.value.replace(/\D/g, "").slice(0, 5))}
      onFocus={(e) => e.target.select()}
      onBlur={fertig}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
    />
  );
}
