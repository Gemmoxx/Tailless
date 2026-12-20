import { Maus } from "../Maus";
import { rundeDpi, type Einstellungen } from "../model";
import { Karte, Titel, Zahlenfeld } from "../ui";
import { DpiRegler, Raten } from "./Empfindlichkeit";
import { Laufzeit } from "./Feineinstellungen";
import type { SeitenProps } from "./typen";

export function Uebersicht({ entwurf, setze, stand }: SeitenProps) {
  const { verbindung, akku } = stand;
  const erreichbar = verbindung === "funk" || verbindung === "kabel";
  const { aktiv } = entwurf;
  const dpi = entwurf.stufen[aktiv];
  const setzeDpi = (n: number) => {
    const stufen = [...entwurf.stufen] as Einstellungen["stufen"];
    stufen[aktiv] = rundeDpi(n);
    setze({ stufen });
  };
  return (
    <div className="seite uebersicht">
      <div className="szene">
        <section aria-label="Battery">
          {verbindung === "funk" && akku != null ? (
            <>
              <div className="riesig">
                {akku}
                <small>%</small>
              </div>
              <div className="balken" aria-hidden="true">
                <i style={{ transform: `scaleX(${akku / 100})` }} />
              </div>
            </>
          ) : (
            <div className="riesig wort">{{ funk: "Unknown", kabel: akku === 100 ? "Full" : "Charging", schlaf: "Asleep", getrennt: "Offline" }[verbindung]}</div>
          )}
          <p>
            {verbindung === "funk" && (akku != null ? "Mouse battery, reported in steps of 5%." : "The level has not been read yet.")}
            {verbindung === "kabel" && "On the cable the mouse does not report an exact level."}
            {verbindung === "schlaf" && "Move the mouse to wake it and see the level."}
            {verbindung === "getrennt" && "Plug in the dongle or the cable so the mouse can be found."}
          </p>
        </section>
        <div className={`buehne${erreichbar ? "" : " matt"}`}>
          <svg viewBox="0 0 240 420" role="img" aria-label="Outline of the mouse">
            <Maus />
          </svg>
        </div>
        <dl>
          <div>
            <dt>Mouse firmware</dt>
            <dd>{stand.firmwareMaus ?? "Not read yet"}</dd>
          </div>
          <div>
            <dt>Dongle firmware</dt>
            <dd>{stand.firmwareDongle ?? (verbindung === "kabel" ? "Not in use" : "Not read yet")}</dd>
          </div>
        </dl>
      </div>

      <Titel name="Quick settings" />
      <div className="karten drei">
        <Karte name="DPI" text="Pick the active stage and how fast the pointer moves.">
          <div className="stufen">
            {entwurf.stufen.slice(0, entwurf.anzahl).map((s, i) => (
              <button
                type="button"
                key={i}
                className="stufe"
                aria-label={`Stage ${i + 1}, ${s} DPI`}
                aria-pressed={i === aktiv}
                onClick={() => setze({ aktiv: i })}
              >
                {i + 1}
              </button>
            ))}
          </div>
          <DpiRegler dpi={dpi} stufe={aktiv} setze={setzeDpi} />
          <label className="feld zahl">
            <Zahlenfeld wert={dpi} label={`DPI for stage ${aktiv + 1}`} onChange={setzeDpi} /> DPI
          </label>
        </Karte>
        <section className="karte">
          <header>
            <h2>Polling rate</h2>
          </header>
          <Raten kurz entwurf={entwurf} setze={setze} stand={stand} />
        </section>
        <Laufzeit feld="tiefschlaf" entwurf={entwurf} setze={setze} />
      </div>
    </div>
  );
}
