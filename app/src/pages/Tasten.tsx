import { useEffect, useState } from "react";
import { Maus } from "../Maus";
import { belegungText, GESPERRT, GRUPPEN, rundeDpi, TASTEN, type TasteId } from "../model";
import { ausEreignis } from "../tastatur";
import { Icon, Titel, Wahl, Zahlenfeld } from "../ui";
import type { SeitenProps } from "./typen";

// Bühne 500 × 500, die Maus liegt bei (130, 40). Anker = Punkt auf der Maus.
const LINIEN: Record<TasteId, { seite: "l" | "r"; y: number; anker: [number, number] }> = {
  links: { seite: "l", y: 84, anker: [206, 138] },
  vor: { seite: "l", y: 190, anker: [158, 211] },
  zurueck: { seite: "l", y: 276, anker: [158, 263] },
  dpi: { seite: "l", y: 400, anker: [250, 362] },
  radHoch: { seite: "r", y: 52, anker: [250, 106] },
  mitte: { seite: "r", y: 128, anker: [250, 124] },
  radRunter: { seite: "r", y: 204, anker: [250, 142] },
  rechts: { seite: "r", y: 304, anker: [296, 190] },
};
const ALLE = Object.keys(LINIEN) as TasteId[];

function TastenAufnahme({ wert, onChange }: { wert: string; onChange: (b: string) => void }) {
  const [hoert, setHoert] = useState(false);
  useEffect(() => {
    if (!hoert) return;
    const f = (e: KeyboardEvent) => {
      e.preventDefault();
      // Enter startet die Aufnahme. Bleibt die Taste unten, darf sie nicht gleich selbst zählen.
      if (e.repeat) return;
      if (["Control", "Shift", "Alt", "Meta", "AltGraph"].includes(e.key)) return;
      const b = ausEreignis(e);
      if (!b) return;
      onChange(b);
      setHoert(false);
    };
    addEventListener("keydown", f);
    return () => removeEventListener("keydown", f);
  }, [hoert, onChange]);
  return (
    <div className="aufnahme">
      <button type="button" className={`feld${hoert ? " hoert" : ""}`} onClick={() => setHoert(!hoert)} onBlur={() => setHoert(false)}>
        {hoert ? "Press a key …" : wert.startsWith("key:") ? belegungText(wert) : "Record a key"}
      </button>
      <p>Click, then press the key you want. You can hold Ctrl, Shift, Alt and Win with it.</p>
    </div>
  );
}

const gruppeVon = (b: string) => b.split(":")[0];

export function Tasten({ entwurf, maus, setze }: SeitenProps) {
  const [taste, setTaste] = useState<TasteId>("zurueck");
  const wert = entwurf.tasten[taste];
  /** Ein Reiter, in dem nur geblättert wird. Er gilt, solange die Belegung dieselbe bleibt. */
  const [offen, setOffen] = useState<{ wert: string; gruppe: string }>();
  const gruppe = offen?.wert === wert ? offen.gruppe : gruppeVon(wert);
  const waehle = (t: TasteId) => {
    setTaste(t);
    setOffen(undefined);
  };
  const belege = (b: string) => setze({ tasten: { ...entwurf.tasten, [taste]: b } });
  const fest = wert.startsWith("dpi:fest:") ? Number(wert.slice(9)) : undefined;

  return (
    <div className="seite tasten">
      <Titel name="Buttons" />
      <div className="plan">
        <svg viewBox="0 0 500 500" aria-hidden="true">
          <g transform="translate(130 40)">
            <Maus markiert={taste} onWahl={waehle} />
          </g>
          {ALLE.map((t) => {
            const { seite, y, anker } = LINIEN[t];
            const [knick, ende] = seite === "l" ? [140, 126] : [360, 374];
            return (
              <g key={t} className={`hud${t === taste ? " an" : ""}`}>
                <path d={`M${anker[0]} ${anker[1]} L${knick} ${y} H${ende}`} />
                <circle cx={anker[0]} cy={anker[1]} r="3" />
              </g>
            );
          })}
        </svg>
        {ALLE.map((t) => (
          <button
            type="button"
            key={t}
            className={`schild ${LINIEN[t].seite}`}
            style={{ top: LINIEN[t].y }}
            aria-pressed={t === taste}
            onClick={() => waehle(t)}
          >
            <span>{TASTEN[t]}</span>
            <strong>{belegungText(entwurf.tasten[t])}</strong>
            {entwurf.tasten[t] !== maus.tasten[t] && <em>changed</em>}
          </button>
        ))}
      </div>

      <section className="karte belegung">
        <header>
          <h2>{TASTEN[taste]}</h2>
          <p>{GESPERRT[taste] ?? (taste.startsWith("rad") ? "Choose what happens when you scroll." : "Choose what happens when you press it.")}</p>
        </header>
        {GESPERRT[taste] ? (
          <div className="gesperrt">
            <Icon name="schloss" size={28} />
            <strong>{belegungText(wert)}</strong>
          </div>
        ) : (
          <>
            <Wahl
              label="Type of function"
              wert={gruppe}
              optionen={GRUPPEN.map((g) => [g.id, g.name])}
              onChange={(g) => {
                if (g === "aus") belege("aus");
                else setOffen({ wert, gruppe: g });
              }}
            />
            <div className="auswahl" key={`${taste}-${gruppe}`}>
              {gruppe === "unbekannt" && <p>This app does not know this function ({wert.slice(10)}). It stays until you choose something else.</p>}
              <div className="eintraege">
                {GRUPPEN.find((g) => g.id === gruppe)
                  ?.eintraege.filter(([id]) => id !== "aus")
                  .map(([id, name]) => (
                    <button type="button" key={id} className="eintrag" aria-pressed={wert === id} onClick={() => belege(id)}>
                      {name}
                    </button>
                  ))}
                {gruppe === "dpi" && (
                  <button type="button" className="eintrag" aria-pressed={fest !== undefined} onClick={() => belege(`dpi:fest:${fest ?? 400}`)}>
                    Fixed DPI
                  </button>
                )}
              </div>
              {gruppe === "key" && <TastenAufnahme wert={wert} onChange={belege} />}
              {gruppe === "dpi" && fest !== undefined && (
                <div className="aufnahme">
                  <span className="feld zahl">
                    <Zahlenfeld wert={fest} label="Fixed DPI" onChange={(n) => belege(`dpi:fest:${rundeDpi(n)}`)} /> DPI
                  </span>
                  <p>Sets the mouse to this value when pressed.</p>
                </div>
              )}
              {gruppe === "aus" && <p>The button does nothing until you give it a function again.</p>}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
