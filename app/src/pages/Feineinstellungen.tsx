import { grad, mm, TASTEN, type FilterTaste, type Gx } from "../model";
import { Karte, Regler, Schalter, Titel, Wahl } from "../ui";
import { BASIS } from "../updates";
import type { SeitenProps } from "./typen";

const FILTER: FilterTaste[] = ["links", "rechts", "mitte", "vor", "zurueck"];
const GX: [Gx, string][] = [
  ["aus", "Off"],
  ["safe", "Safe"],
  ["speed", "Speed"],
];

// Kleine Werte sind die nützlichen, darum stehen sie auf dem Regler weiter auseinander.
const MINUTEN = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 20, 25, 30, 40, 50, 60, 75, 90, 105, 120];
const zuStelle = (m: number) => {
  const i = MINUTEN.findIndex((x) => x >= m);
  if (i < 1) return i < 0 ? MINUTEN.length - 1 : 0;
  return i - (MINUTEN[i] - m) / (MINUTEN[i] - MINUTEN[i - 1]);
};

const LAUFZEIT = {
  energiesparen: ["Power saving", "Lowers power use when you have not moved the mouse for this long."],
  tiefschlaf: ["Deep sleep", "Almost switches the mouse off after this time. It wakes up when you move it."],
} as const;

export function Laufzeit({ feld, entwurf, setze }: Pick<SeitenProps, "entwurf" | "setze"> & { feld: keyof typeof LAUFZEIT }) {
  const [name, text] = LAUFZEIT[feld];
  const t = entwurf[feld];
  return (
    <Karte
      name={name}
      text={text}
      schalter={<Schalter an={t.an} label={name} onChange={(an) => setze({ [feld]: { minuten: Math.max(1, t.minuten), an } })} />}
    >
      <Regler
        label={`${name} in minutes`}
        min={0}
        max={MINUTEN.length - 1}
        step={0.01}
        wert={zuStelle(t.minuten)}
        disabled={!t.an}
        anzeige={t.an ? `${t.minuten} min` : "Off"}
        schritt={(r) => setze({ [feld]: { ...t, minuten: Math.min(120, Math.max(1, t.minuten + r)) } })}
        onChange={(n) => setze({ [feld]: { ...t, minuten: MINUTEN[Math.round(n)] } })}
      />
    </Karte>
  );
}

export function Klicks({ entwurf: e, setze }: SeitenProps) {
  const gx: Partial<Record<FilterTaste, Gx>> = { links: e.gxLinks, rechts: e.gxRechts };
  return (
    <div className="seite klicks">
      <Titel name="Clicks" />
      <div className="karten">
        <Karte
          breit
          name="Click filter"
          text="Prevents accidental double clicks. A low value makes double clicking easier, a high one is safer. The default is 8."
        >
          <div className="filter">
            {FILTER.map((t) => {
              const gesperrt = (gx[t] ?? "aus") !== "aus";
              return (
                <div key={t}>
                  <span>{TASTEN[t]}</span>
                  <Regler
                    label={`Click filter, ${TASTEN[t].toLowerCase()}`}
                    min={0}
                    max={25}
                    wert={e.filter[t]}
                    disabled={gesperrt}
                    anzeige={gesperrt ? "GX" : String(e.filter[t])}
                    onChange={(n) => setze({ filter: { ...e.filter, [t]: n } })}
                  />
                </div>
              );
            })}
          </div>
        </Karte>
        <Karte
          name="GX mode"
          text="Uses both contacts of the button. Safe prevents double clicks, Speed reacts slightly faster. While it is on, the click filter of this button does not apply."
        >
          <div className="paar">
            <span>Left</span>
            <Wahl label="GX mode left" wert={e.gxLinks} optionen={GX} onChange={(gxLinks) => setze({ gxLinks })} />
            <span>Right</span>
            <Wahl label="GX mode right" wert={e.gxRechts} optionen={GX} onChange={(gxRechts) => setze({ gxRechts })} />
          </div>
        </Karte>
        <Karte
          name="Slam click filter"
          text="Prevents clicks when you put the mouse down hard."
          schalter={<Schalter an={e.slamclick} label="Slam click filter" onChange={(slamclick) => setze({ slamclick })} />}
        />
      </div>
    </div>
  );
}

export function Sensor({ entwurf: e, setze, stand }: SeitenProps) {
  const v1 = stand.modell?.v1;
  return (
    <div className="seite sensor">
      <Titel name="Sensor" />
      <div className="karten">
        <Karte name="Lift-off distance" text="The height at which the mouse stops tracking when you lift it.">
          <Regler label="Lift-off distance" min={7} max={17} wert={e.liftOff} anzeige={mm(e.liftOff)} onChange={(liftOff) => setze({ liftOff })} />
        </Karte>
        {!v1 && (
          <Karte name="Sensor angle" text="Rotates the tracking direction if you hold the mouse at an angle.">
            <Regler label="Sensor angle" min={-45} max={45} von={0} wert={e.winkel} anzeige={grad(e.winkel)} onChange={(winkel) => setze({ winkel })} />
          </Karte>
        )}
        <Karte
          name="Motion sync"
          text="Aligns the sensor with the reports to the PC. More even, with a tiny bit more delay."
          schalter={<Schalter an={e.motionSync} label="Motion sync" onChange={(motionSync) => setze({ motionSync })} />}
        />
        <Karte
          name="Angle snapping"
          text="Straightens movements that are almost straight. Usually unwanted in games."
          schalter={<Schalter an={e.angleSnapping} label="Angle snapping" onChange={(angleSnapping) => setze({ angleSnapping })} />}
        />
        <Karte
          name="Ripple control"
          text="Smooths small jitter at high DPI, but makes movement slightly slower."
          schalter={<Schalter an={e.rippleControl} label="Ripple control" onChange={(rippleControl) => setze({ rippleControl })} />}
        />
        {!v1 && (
          <Karte
            name="Maximum sensor FPS"
            text="Keeps the sensor running at full speed. Uses more battery."
            schalter={<Schalter an={e.maxFps} label="Maximum sensor FPS" onChange={(maxFps) => setze({ maxFps })} />}
          />
        )}
      </div>
    </div>
  );
}

export function Energie({ entwurf: e, setze }: SeitenProps) {
  return (
    <div className="seite energie">
      <Titel name="Power and light" />
      <div className="karten">
        <Laufzeit feld="energiesparen" entwurf={e} setze={setze} />
        <Laufzeit feld="tiefschlaf" entwurf={e} setze={setze} />
        <Karte
          name="Light on lift-off"
          text="The light on the bottom turns on when you lift the mouse."
          schalter={<Schalter an={e.ledAnheben} label="Light on lift-off" onChange={(ledAnheben) => setze({ ledAnheben })} />}
        />
      </div>
    </div>
  );
}

export function Updates({ stand, updates: u }: SeitenProps) {
  const oeffne = (
    <button type="button" className="knopf" onClick={u.oeffne}>
      Open download page
    </button>
  );
  const firmware = !u.passt
    ? `Your mouse has ${stand.firmwareMaus}. The update check only covers the OP1w 4k v2 so far.`
    : !stand.firmwareMaus || !u.offiziell
      ? "Shows here whether Endgame Gear offers a newer version."
      : u.firmwareNeu
        ? `Your mouse has ${stand.firmwareMaus}, the newest version is ${u.offiziell.firmware}. This app never changes the firmware, the official updater does that.`
        : `Your mouse has ${stand.firmwareMaus}. There is no newer version.`;
  const software =
    u.offiziell && u.softwareNeu
      ? `Version ${u.offiziell.software} is out. This app is based on ${BASIS}, so new functions have to be added by hand.`
      : `This app is based on version ${BASIS}.${u.offiziell ? " There is no newer version." : ""}`;
  const zeit = u.zeit && new Date(u.zeit).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return (
    <div className="seite updates">
      <Titel name="Updates" />
      <div className="karten">
        <Karte name="Mouse firmware" text={firmware}>
          {u.firmwareNeu && oeffne}
        </Karte>
        <Karte name="Official software" text={software}>
          {u.softwareNeu && oeffne}
        </Karte>
        <Karte
          breit
          name="Check automatically"
          text="Looks at the Endgame Gear download page once a day. Nothing is downloaded or installed."
          schalter={<Schalter an={u.auto} label="Check automatically" onChange={u.setzeAuto} />}
        >
          <button type="button" className="knopf" disabled={u.prueft} onClick={u.pruefe}>
            {u.prueft ? "Checking …" : "Check now"}
          </button>
          <span role="status">{u.fehler ?? (zeit ? `Last check ${zeit}` : "")}</span>
        </Karte>
      </div>
    </div>
  );
}
