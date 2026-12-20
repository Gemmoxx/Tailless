import { getCurrentWindow } from "@tauri-apps/api/window";
import { Fragment, useEffect, useEffectEvent, useState } from "react";
import { ECHT, useMaus, useProfile } from "./geraet";
import { Maus } from "./Maus";
import { anwenden, gleich, merke, vergleiche, type Aenderung, type Aenderungen, type Einstellungen, type Verbindung } from "./model";
import { Empfindlichkeit } from "./pages/Empfindlichkeit";
import { Energie, Klicks, Sensor, Updates } from "./pages/Feineinstellungen";
import { Profile } from "./pages/Profile";
import { Tasten } from "./pages/Tasten";
import { Uebersicht } from "./pages/Uebersicht";
import { Profilwahl } from "./Profilwahl";
import { useRuhe } from "./ruhe";
import { Dialog, Icon, IconKnopf } from "./ui";
import { useUpdates } from "./updates";

const SEITEN = [
  { id: "uebersicht", name: "Quick settings", El: Uebersicht, gruppe: "Profile" },
  { id: "profile", name: "My profiles", El: Profile },
  { id: "empfindlichkeit", name: "Sensitivity", El: Empfindlichkeit, gruppe: "Mouse settings" },
  { id: "tasten", name: "Buttons", El: Tasten },
  { id: "klicks", name: "Clicks", El: Klicks },
  { id: "sensor", name: "Sensor", El: Sensor },
  { id: "energie", name: "Power and light", El: Energie },
  { id: "updates", name: "Updates", El: Updates, gruppe: "App" },
] as const;

const VERBINDUNG: Record<Verbindung, string> = {
  funk: "Wireless",
  kabel: "On the cable",
  schlaf: "Asleep",
  getrennt: "No mouse found",
};

// Nur für den Entwurf: ?zustand=funk|kabel|schlaf|getrennt, ?seite=…
const q = new URLSearchParams(location.search);

export function App() {
  const [seite, setSeite] = useState(() => Math.max(0, SEITEN.findIndex((s) => s.id === q.get("seite"))));
  const { stand, maus, schreiben, liest, lesen } = useMaus();
  /** Nur die geänderten Werte. So bleiben sie stehen, wenn die Maus neu gelesen wird. */
  const [geaendert, setGeaendert] = useState<Aenderungen>({});
  const entwurf = maus && anwenden(maus, geaendert);
  const [profile, setProfile] = useProfile();
  const nurLesen = stand.modell?.geprueft === false;
  const updates = useUpdates(stand.firmwareMaus, !nurLesen);
  const [schreibt, setSchreibt] = useState(false);
  const [fertig, setFertig] = useState<Aenderung[]>();
  const [fehler, setFehler] = useState<string>();
  const [schliesst, setSchliesst] = useState(false);
  const erreichbar = !stand.fehler && (stand.verbindung === "funk" || stand.verbindung === "kabel");
  const aenderungen = maus && entwurf ? vergleiche(maus, entwurf) : [];
  const anzahl = aenderungen.length === 1 ? "1 change" : `${aenderungen.length} changes`;
  const geheZu = (ziel: (typeof SEITEN)[number]["id"]) => {
    setSeite(SEITEN.findIndex((s) => s.id === ziel));
    if (ziel === "updates") updates.gesehen();
  };
  useRuhe();

  // Während dem Speichern bleibt das Fenster offen, sonst stünde vielleicht nur ein Teil auf der Maus.
  const beimSchliessen = useEffectEvent((e: { preventDefault: () => void }) => {
    if (!schreibt && aenderungen.length === 0) return;
    e.preventDefault();
    if (!schreibt) setSchliesst(true);
  });
  useEffect(() => {
    if (!ECHT) return;
    const ab = getCurrentWindow().onCloseRequested((e) => beimSchliessen(e));
    return () => void ab.then((f) => f());
  }, []);

  const setze = (teil: Partial<Einstellungen>, alles?: boolean) =>
    setGeaendert((g) => {
      const neu = merke(g, anwenden(maus!, g), teil, alles);
      // Steht alles wieder wie auf der Maus, bleibt nichts hängen, das später unbemerkt mitginge.
      return gleich(maus!, anwenden(maus!, neu)) ? {} : neu;
    });

  const speichern = async () => {
    if (!maus) return;
    setSchreibt(true);
    setFehler(undefined);
    try {
      // Backup, Schreiben, Zurücklesen und Vergleichen passieren im Rust-Teil.
      const gelesen = await schreiben(geaendert);
      setGeaendert({});
      setFertig(vergleiche(maus, gelesen));
    } catch (e) {
      setFehler(String(e));
      void lesen();
    }
    setSchreibt(false);
  };

  const { id, El } = SEITEN[seite];
  return (
    <>
      <div className={erreichbar ? "app" : "app ohne-maus"} inert={!!fertig || schliesst || schreibt}>
        <div className="menue">
          <div className="wortmarke">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <rect x="6.5" y="3" width="11" height="18" rx="5.5" />
              <path d="M6.5 9.5 H17.5 M12 3 V9.5" />
              <circle cx="12" cy="15" r="1.8" />
            </svg>
            <strong>Tailless</strong>
            <IconKnopf name="neu" text="Read the mouse again" disabled={liest} onClick={lesen} />
          </div>
          <section className="geraet" aria-label="Mouse">
            <svg viewBox="14 8 212 404" aria-hidden="true">
              <Maus />
            </svg>
            <div>
              <p role="status">
                <i className="aktivpunkt" />
                {liest && !stand.firmwareMaus ? "Reading …" : VERBINDUNG[stand.verbindung]}
                {stand.verbindung === "funk" && stand.akku != null && `, ${stand.akku}%`}
              </p>
              <strong>{stand.modell?.name ?? "Mouse"}</strong>
              {erreichbar && nurLesen && <p>Read only</p>}
            </div>
            {stand.fehler && <p role="alert">{stand.fehler}.</p>}
          </section>
          <nav aria-label="Pages">
            {SEITEN.map((s, i) => (
              <Fragment key={s.id}>
                {"gruppe" in s && <small>{s.gruppe}</small>}
                <button type="button" aria-current={i === seite ? "page" : undefined} onClick={() => geheZu(s.id)}>
                  <Icon name={s.id} size={18} />
                  {s.name}
                  {s.id === "updates" && updates.hinweis && <em>New</em>}
                </button>
              </Fragment>
            ))}
          </nav>
          <p className="unabhaengig">Not affiliated with Endgame Gear</p>
        </div>
        <div className="haupt">
          <header className="leiste">
            <Profilwahl profile={profile} maus={maus} entwurf={entwurf} onWahl={(p) => setze(p.werte, true)} onVerwalten={() => geheZu("profile")} />
            {aenderungen.length > 0 ? (
              <aside className="speicherleiste" aria-label="Unsaved changes">
                <div>
                  <strong>
                    {anzahl}, {!erreichbar ? "wake or connect the mouse" : nurLesen ? "this model is read only" : "not on the mouse yet"}
                  </strong>
                  <p>
                    <span>
                      {aenderungen[0].name}: {aenderungen[0].alt} <Icon name="pfeil" size={12} /> <b>{aenderungen[0].neu}</b>
                    </span>
                    {aenderungen.length > 1 && <span>and {aenderungen.length - 1} more</span>}
                  </p>
                </div>
                <button type="button" className="knopf" onClick={() => (setGeaendert({}), setFehler(undefined))}>
                  Discard
                </button>
                <button type="button" className="knopf haupt-aktion" disabled={!erreichbar || nurLesen} onClick={speichern}>
                  {schreibt ? "Saving …" : "Save"}
                </button>
              </aside>
            ) : (
              <div className="ruhig">
                <p>{maus && (erreichbar ? "Everything is on the mouse" : "Last values from the mouse")}</p>
                <button type="button" className="knopf haupt-aktion" disabled>
                  Save
                </button>
              </div>
            )}
          </header>
          {fehler && aenderungen.length > 0 && (
            <p className="meldung" role="alert">
              {fehler}.
            </p>
          )}
          <main key={id} tabIndex={-1}>
            {maus && entwurf ? (
              <El maus={maus} entwurf={entwurf} setze={setze} profile={profile} setzeProfile={setProfile} stand={stand} updates={updates} />
            ) : (
              <section className="leer">
                <h1>{liest ? "Reading the mouse …" : "No values yet"}</h1>
                {!liest && <p>Plug in the dongle or the cable and move the mouse. The app then reads its settings.</p>}
              </section>
            )}
          </main>
          <p className="nur-vorlesen" role="status">
            {aenderungen.length > 0 && `${anzahl} not saved`}
          </p>
        </div>
      </div>
      {fertig && (
        <Dialog haken titel="Saved" text="The new values are on the mouse and have been read back to check them." onZu={() => setFertig(undefined)}>
          <div className="tabelle">
            <table>
              <thead>
                <tr>
                  <th scope="col">Setting</th>
                  <th scope="col">Before</th>
                  <th scope="col">Now</th>
                </tr>
              </thead>
              <tbody>
                {fertig.map((a) => (
                  <tr key={a.name}>
                    <th scope="row">{a.name}</th>
                    <td>{a.alt}</td>
                    <td>{a.neu}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" className="knopf haupt-aktion" onClick={() => setFertig(undefined)}>
            Done
          </button>
        </Dialog>
      )}
      {schliesst && (
        <Dialog
          titel="Close without saving?"
          text={`You have ${anzahl} not on the mouse yet. Closing the app discards ${aenderungen.length === 1 ? "it" : "them"}.`}
          onZu={() => setSchliesst(false)}
        >
          <div className="wege">
            <button type="button" className="knopf" onClick={() => void getCurrentWindow().destroy()}>
              Close app
            </button>
            <button type="button" className="knopf haupt-aktion" onClick={() => setSchliesst(false)}>
              Keep editing
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
