import { useRef, useState } from "react";
import { gleich, leseProfildatei, NAME_MAX, POLLING, type Profil } from "../model";
import { Icon, IconKnopf, Titel } from "../ui";
import type { SeitenProps } from "./typen";

const neuerName = (wunsch: string, profile: Profil[]) => {
  let n = wunsch;
  for (let i = 2; profile.some((p) => p.name === n); i++) n = `${wunsch} ${i}`;
  return n;
};

function exportiere(p: Profil) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(p, null, 2)], { type: "application/json" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `${p.name.replace(/[^\p{L}\p{N} _-]/gu, "").trim() || "Profile"}.json` });
  a.click();
  URL.revokeObjectURL(url);
}

export function Profile({ maus, entwurf, setze, profile, setzeProfile, stand: { verbindung } }: SeitenProps) {
  const [bearbeitet, setBearbeitet] = useState<string>();
  const [loescht, setLoescht] = useState<string>();
  const [fehler, setFehler] = useState<string>();
  const datei = useRef<HTMLInputElement>(null);
  const umbenennen = (id: string, name: string) => {
    setBearbeitet(undefined);
    const andere = profile.filter((p) => p.id !== id);
    if (name.trim()) setzeProfile(profile.map((p) => (p.id === id ? { ...p, name: neuerName(name.trim(), andere) } : p)));
  };
  const neu = (name: string, werte = entwurf) => {
    setFehler(undefined);
    const p = { id: crypto.randomUUID(), name: neuerName(name, profile), werte };
    setzeProfile([...profile, p]);
    return p;
  };
  const importiere = async (f: File) => {
    // Profile und Backups sind nur wenige Kilobyte gross.
    const p = f.size < 100_000 ? leseProfildatei(await f.text(), f.name) : undefined;
    setFehler(p ? undefined : `${f.name} was not imported. It is not a complete profile or backup from this app.`);
    if (p) setBearbeitet(neu(p.name, p.werte).id);
  };

  return (
    <div className="seite profile">
      <Titel name="My profiles">
        <div className="aktionen">
          <input
            ref={datei}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importiere(f);
              // Sonst meldet der Browser dieselbe Datei beim zweiten Mal nicht.
              e.target.value = "";
            }}
          />
          <button type="button" className="knopf" onClick={() => datei.current?.click()}>
            <Icon name="import" size={18} /> Import
          </button>
          <button type="button" className="knopf" onClick={() => setBearbeitet(neu("New profile").id)}>
            <Icon name="plus" size={18} /> New profile
          </button>
        </div>
      </Titel>
      <p className="erklaerung">
        Profiles are stored on this PC. Apply one and save to put its values on the mouse, where they stay on any PC. Backup files can be
        imported as profiles too.
      </p>
      {fehler && <p role="alert">{fehler}</p>}
      {profile.length === 0 && <p className="karte">No profiles yet. Create one from the current values.</p>}
      {profile.length > 0 && (
        <ul className="profilliste">
          {profile.map((p) => {
            const rate = POLLING.find((x) => x.id === p.werte.polling)!;
            const gewaehlt = gleich(p.werte, entwurf);
            return (
              <li key={p.id} className={gewaehlt ? "karte gewaehlt" : "karte"}>
                <div>
                  {bearbeitet === p.id ? (
                    <input
                      autoFocus
                      aria-label="Profile name"
                      defaultValue={p.name}
                      maxLength={NAME_MAX}
                      autoComplete="off"
                      spellCheck={false}
                      onFocus={(e) => e.target.select()}
                      onBlur={(e) => umbenennen(p.id, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") e.currentTarget.blur();
                        if (e.key === "Escape") setBearbeitet(undefined);
                      }}
                    />
                  ) : (
                    <h2>{p.name}</h2>
                  )}
                  {gleich(p.werte, maus) && (
                    <span className="aktiv">
                      <i className="aktivpunkt" /> {verbindung === "funk" || verbindung === "kabel" ? "Active on the mouse" : "Last on the mouse"}
                    </span>
                  )}
                </div>
                <div className="wert">
                  <strong>{p.werte.stufen[p.werte.aktiv]}</strong>
                  <span>DPI</span>
                </div>
                <div className="wert">
                  <strong>{rate.wert}</strong>
                  <span>Hz {rate.zusatz}</span>
                </div>
                {loescht === p.id ? (
                  <div className="aktionen">
                    <button autoFocus type="button" className="knopf" onClick={() => setLoescht(undefined)}>
                      Keep
                    </button>
                    <button
                      type="button"
                      className="knopf"
                      onClick={() => setzeProfile(profile.filter((x) => x.id !== p.id))}
                    >
                      Delete profile
                    </button>
                  </div>
                ) : (
                  <div className="aktionen">
                    <IconKnopf name="stift" text={`Rename ${p.name}`} onClick={() => setBearbeitet(p.id)} />
                    <IconKnopf name="kopie" text={`Duplicate ${p.name}`} onClick={() => neu(`${p.name} copy`, p.werte)} />
                    <IconKnopf name="export" text={`Export ${p.name}`} onClick={() => exportiere(p)} />
                    <IconKnopf name="muell" text={`Delete ${p.name}`} onClick={() => setLoescht(p.id)} />
                    <button type="button" className="knopf anwenden" disabled={gewaehlt} onClick={() => (setFehler(undefined), setze(p.werte, true))}>
                      {gewaehlt ? "Selected" : "Apply"}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
