import { useEffect, useRef, useState } from "react";
import { gleich, pollingText, type Einstellungen, type Profil } from "./model";
import { Icon } from "./ui";

interface Props {
  profile: Profil[];
  maus?: Einstellungen;
  entwurf?: Einstellungen;
  onWahl: (p: Profil) => void;
  onVerwalten: () => void;
}

/** Profil-Auswahl in der Leiste oben. Ein Klick daneben oder Esc schliesst sie. */
export function Profilwahl({ profile, maus, entwurf, onWahl, onVerwalten }: Props) {
  const [offen, setOffen] = useState(false);
  const ganzes = useRef<HTMLDivElement>(null);
  const knopf = useRef<HTMLButtonElement>(null);
  const gewaehlt = entwurf && profile.find((p) => gleich(p.werte, entwurf));
  const name = gewaehlt?.name ?? (entwurf ? "Custom" : "No values yet");

  useEffect(() => {
    if (!offen) return;
    const daneben = (e: PointerEvent) => {
      if (!ganzes.current?.contains(e.target as Node)) setOffen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOffen(false);
      knopf.current?.focus();
    };
    addEventListener("pointerdown", daneben);
    addEventListener("keydown", esc);
    return () => {
      removeEventListener("pointerdown", daneben);
      removeEventListener("keydown", esc);
    };
  }, [offen]);

  return (
    <div
      className="profilwahl"
      ref={ganzes}
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOffen(false);
      }}
    >
      <button type="button" ref={knopf} className="aktuell" aria-expanded={offen} disabled={!entwurf} onClick={() => setOffen(!offen)}>
        <span className="marke" aria-hidden="true">
          {[...name][0]}
        </span>
        <span className="name">
          <small>Profile</small>
          <strong>{name}</strong>
        </span>
        <Icon name="unten" size={18} />
      </button>
      {offen && (
        <div className="aufklapp">
          {profile.length === 0 && <p>No profiles yet. On the My profiles page you can store the current values under a name.</p>}
          <ul>
            {profile.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="profil"
                  aria-pressed={p === gewaehlt}
                  onClick={() => {
                    onWahl(p);
                    setOffen(false);
                    knopf.current?.focus();
                  }}
                >
                  <span className="marke" aria-hidden="true">
                    {[...p.name][0]}
                  </span>
                  <span className="name">
                    <strong>{p.name}</strong>
                    <small>
                      {p.werte.stufen[p.werte.aktiv]} DPI, {pollingText(p.werte.polling)}
                    </small>
                  </span>
                  {maus && gleich(p.werte, maus) && <i className="aktivpunkt" role="img" aria-label="On the mouse" title="On the mouse" />}
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="knopf"
            onClick={() => {
              onVerwalten();
              setOffen(false);
            }}
          >
            Manage profiles
          </button>
        </div>
      )}
    </div>
  );
}
