import { useState } from "react";
import { DPI_MAX, DPI_MIN, POLLING, rundeDpi, STUFEN_LED, type Einstellungen } from "../model";
import { IconKnopf, Regler, Titel, Zahlenfeld } from "../ui";
import type { SeitenProps } from "./typen";

// Der Regler läuft logarithmisch, sonst läge der nützliche Bereich auf wenigen Pixeln.
const LOG = Math.log(DPI_MAX / DPI_MIN);
const zuRegler = (d: number) => (Math.log(d / DPI_MIN) / LOG) * 1000;
const vonRegler = (t: number) => {
  const d = DPI_MIN * Math.exp((t / 1000) * LOG);
  return rundeDpi(d < 1000 ? d : Math.round(d / 50) * 50);
};

export const DpiRegler = ({ dpi, stufe, setze }: { dpi: number; stufe: number; setze: (n: number) => void }) => (
  <Regler
    label={`Slider for stage ${stufe + 1}`}
    min={0}
    max={1000}
    wert={zuRegler(dpi)}
    vorlesen={`${dpi} DPI`}
    schritt={(r) => setze(dpi + r * (dpi + r <= 1000 ? 10 : 50))}
    onChange={(t) => setze(vonRegler(t))}
  />
);

/** Die möglichen Raten als Liste. Am Kabel ist 1000 Hz fest. */
export function Raten({ entwurf, setze, stand, kurz }: Pick<SeitenProps, "entwurf" | "setze" | "stand"> & { kurz?: boolean }) {
  const kabel = stand.verbindung === "kabel";
  return (
    <>
      <fieldset disabled={kabel} className="raten">
        <legend className="nur-vorlesen">Polling rate</legend>
        {POLLING.filter((p) => !stand.modell?.v1 || !p.zusatz).map((p) => (
          <label key={p.id} className="option">
            <input type="radio" name="polling" checked={entwurf.polling === p.id} onChange={() => setze({ polling: p.id })} />
            <span className="punkt" />
            <span>
              <strong>
                {p.wert} <small>Hz{p.zusatz ? ` ${p.zusatz}` : ""}</small>
              </strong>
              {!kurz && <span>{p.text}</span>}
            </span>
          </label>
        ))}
      </fieldset>
      {kabel && <p className="hinweis">On the cable 1000 Hz is the maximum. Use the dongle to choose again.</p>}
    </>
  );
}

export function Empfindlichkeit({ maus, entwurf, setze, stand }: SeitenProps) {
  const [nr, setNr] = useState(entwurf.aktiv);
  const stufe = Math.min(nr, entwurf.anzahl - 1);
  const dpi = entwurf.stufen[stufe];

  const setzeDpi = (n: number) => {
    const stufen = [...entwurf.stufen] as Einstellungen["stufen"];
    stufen[stufe] = rundeDpi(n);
    setze({ stufen });
  };

  return (
    <div className="seite empfindlichkeit">
      <Titel name="Sensitivity" />
      <section className="karte dpi">
        <header>
          <h2>DPI</h2>
          <p>How far the pointer moves when you move your hand. Higher DPI means faster.</p>
        </header>

        <div className="stufen">
          {entwurf.stufen.slice(0, entwurf.anzahl).map((s, i) => (
            <button type="button" key={i} className="stufe" aria-pressed={i === stufe} onClick={() => setNr(i)}>
              <span>
                Stage {i + 1}
                {i === maus.aktiv && <i className="aktivpunkt" role="img" aria-label="Active on the mouse" title="Active on the mouse" />}
              </span>
              <strong>{s}</strong>
            </button>
          ))}
        </div>

        <div className="stepper">
          <IconKnopf gross name="minus" text="50 DPI less" disabled={dpi <= DPI_MIN} onClick={() => setzeDpi(dpi - 50)} />
          <div>
            <Zahlenfeld wert={dpi} label={`DPI for stage ${stufe + 1}`} onChange={setzeDpi} className="riesig" />
            <small>DPI</small>
          </div>
          <IconKnopf gross name="plus" text="50 DPI more" disabled={dpi >= DPI_MAX} onClick={() => setzeDpi(dpi + 50)} />
        </div>
        <DpiRegler dpi={dpi} stufe={stufe} setze={setzeDpi} />

        <footer>
          <p>
            The button on the bottom of the mouse switches between stages. For stage {stufe + 1} it lights up {STUFEN_LED[stufe]}.
          </p>
          <div className="knoepfe">
            <button type="button" className="knopf" disabled={entwurf.aktiv === stufe} onClick={() => setze({ aktiv: stufe })}>
              {entwurf.aktiv === stufe ? "This is the active stage" : "Make this the active stage"}
            </button>
            <IconKnopf
              name="minus"
              text="Remove last stage"
              disabled={entwurf.anzahl === 1}
              onClick={() => setze({ anzahl: entwurf.anzahl - 1, aktiv: Math.min(entwurf.aktiv, entwurf.anzahl - 2) })}
            />
            <span className="anzahl">{entwurf.anzahl === 1 ? "1 stage" : `${entwurf.anzahl} stages`}</span>
            <IconKnopf
              name="plus"
              text="Add a stage"
              disabled={entwurf.anzahl === 4}
              onClick={() => setze({ anzahl: entwurf.anzahl + 1 })}
            />
          </div>
        </footer>
      </section>

      <section className="karte polling">
        <header>
          <h2>Polling rate</h2>
          <p>How often the mouse reports its position. Higher is smoother but uses more battery.</p>
        </header>
        <Raten entwurf={entwurf} setze={setze} stand={stand} />
      </section>
    </div>
  );
}
