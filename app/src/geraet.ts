import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useCallback, useEffect, useRef, useState } from "react";
import { anwenden, DEMO_PROFILE, type Aenderungen, type Einstellungen, type Profil, type Verbindung } from "./model";

/** Im Browser läuft der Entwurf mit Platzhalterwerten, in der App die echte Maus. */
export const ECHT = isTauri();

export interface Modell {
  name: string;
  /** Erste Generation, hat weniger Funktionen */
  v1: boolean;
  /** Nur getestete Modelle lassen sich speichern, der Rust-Teil sperrt es auch. */
  geprueft: boolean;
}
export interface Stand {
  verbindung: Verbindung;
  modell?: Modell | null;
  akku?: number | null;
  firmwareMaus?: string | null;
  firmwareDongle?: string | null;
  einstellungen?: Einstellungen | null;
  fehler?: string | null;
}
type Meldung = { art: "geraet" | "wach" | "schlaf" } | { art: "akku"; prozent: number };

export function gespeichert<T>(name: string, sonst: T): T {
  try {
    return JSON.parse(localStorage.getItem(name) ?? "null") ?? sonst;
  } catch {
    return sonst;
  }
}

const zustand = new URLSearchParams(location.search).get("zustand") as Verbindung | null;
const DEMO: Stand = { verbindung: zustand ?? "funk", modell: { name: "OP1w 4k v2", v1: false, geprueft: true }, akku: 75, firmwareMaus: "1.07", firmwareDongle: "1.01" };

export function useMaus() {
  const [stand, setStand] = useState<Stand>(ECHT ? { verbindung: "getrennt" } : DEMO);
  // Ohne Verbindung zeigt die App die zuletzt gelesenen Werte.
  const [maus, setMaus] = useState<Einstellungen | undefined>(() => (ECHT ? gespeichert("letzteWerte", undefined) : DEMO_PROFILE[0].werte));
  const [liest, setLiest] = useState(ECHT);
  const laeuft = useRef(false);
  const nochmals = useRef(false);

  const lesen = useCallback(async () => {
    if (!ECHT) return;
    if (laeuft.current) {
      nochmals.current = true;
      return;
    }
    laeuft.current = true;
    setLiest(true);
    do {
      nochmals.current = false;
      try {
        const s = await invoke<Stand>("lesen");
        setStand(s);
        if (s.einstellungen) {
          setMaus(s.einstellungen);
          localStorage.setItem("letzteWerte", JSON.stringify(s.einstellungen));
        }
      } catch (e) {
        setStand((s) => ({ ...s, fehler: `Reading failed (${e})` }));
      }
    } while (nochmals.current);
    laeuft.current = false;
    setLiest(false);
  }, []);

  useEffect(() => {
    if (!ECHT) return;
    const ab = listen<Meldung>("maus", ({ payload: m }) => {
      if (m.art === "akku") setStand((s) => ({ ...s, akku: m.prozent }));
      else if (m.art === "schlaf") setStand((s) => ({ ...s, verbindung: "schlaf", fehler: null }));
      else void lesen();
    });
    void lesen();
    return () => void ab.then((f) => f());
  }, [lesen]);

  /** Schreibt und gibt die Werte zurück, die danach wirklich auf der Maus stehen. */
  const schreiben = async (teil: Aenderungen) => {
    let gelesen = anwenden(maus!, teil);
    if (ECHT) {
      gelesen = await invoke<Einstellungen>("schreiben", {
        neu: { ...teil, stufen: teil.stufen && [0, 1, 2, 3].map((i) => teil.stufen?.[i] ?? null) },
      });
      localStorage.setItem("letzteWerte", JSON.stringify(gelesen));
    } else await new Promise((r) => setTimeout(r, 900));
    setMaus(gelesen);
    return gelesen;
  };

  return { stand, maus, schreiben, liest, lesen };
}

/** Profile liegen auf diesem PC. */
export function useProfile() {
  const [profile, setProfile] = useState<Profil[]>(() => (ECHT ? gespeichert("profile", []) : DEMO_PROFILE));
  const setze = (p: Profil[]) => {
    setProfile(p);
    if (ECHT) localStorage.setItem("profile", JSON.stringify(p));
  };
  return [profile, setze] as const;
}
