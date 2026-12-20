import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useState } from "react";
import { ECHT, gespeichert } from "./geraet";

/** Version der Originalsoftware, nach der diese App gebaut ist (PROTOCOL.md, Abschnitt 1). */
export const BASIS = "1.02";
const TAG = 24 * 60 * 60 * 1000;

interface Offiziell {
  software: string;
  firmware: string;
}
interface Gemerkt {
  offiziell: Offiziell;
  zeit: number;
}

export function neuerAls(a: string, b: string): boolean {
  const [a1, a2] = a.split(".").map(Number);
  const [b1, b2] = b.split(".").map(Number);
  return a1 > b1 || (a1 === b1 && a2 > b2);
}

/**
 * Schaut einmal am Tag nach, welche Versionen Endgame Gear anbietet. Lädt nichts herunter.
 * `passt`: Die Versionen gelten nur für die OP1w 4k v2, bei anderen Mäusen gibt es keinen Hinweis.
 */
export function useUpdates(firmwareMaus?: string | null, passt = true) {
  const [auto, setAuto] = useState(() => gespeichert("updatesAutomatisch", true));
  const [gemerkt, setGemerkt] = useState<Gemerkt | undefined>(() => gespeichert("updates", undefined));
  const [gesehen, setGesehen] = useState(() => gespeichert("updatesGesehen", ""));
  const [prueft, setPrueft] = useState(false);
  const [fehler, setFehler] = useState<string>();

  const pruefe = useCallback(async () => {
    if (!ECHT) return;
    setPrueft(true);
    setFehler(undefined);
    try {
      const g = { offiziell: await invoke<Offiziell>("pruefe_updates"), zeit: Date.now() };
      localStorage.setItem("updates", JSON.stringify(g));
      setGemerkt(g);
    } catch (e) {
      setFehler(String(e));
    }
    setPrueft(false);
  }, []);

  useEffect(() => {
    if (!auto) return;
    const faellig = () => {
      const zeit = gespeichert<Gemerkt | undefined>("updates", undefined)?.zeit ?? 0;
      if (Math.abs(Date.now() - zeit) > TAG) void pruefe();
    };
    faellig();
    const uhr = setInterval(faellig, TAG / 24);
    return () => clearInterval(uhr);
  }, [auto, pruefe]);

  const o = gemerkt?.offiziell;
  const firmwareNeu = passt && !!o && !!firmwareMaus && neuerAls(o.firmware, firmwareMaus);
  const softwareNeu = passt && !!o && neuerAls(o.software, BASIS);
  const stand = o ? `${o.software}/${o.firmware}` : "";
  return {
    offiziell: o,
    passt,
    zeit: gemerkt?.zeit,
    prueft,
    fehler,
    firmwareNeu,
    softwareNeu,
    auto,
    setzeAuto: (an: boolean) => {
      setAuto(an);
      localStorage.setItem("updatesAutomatisch", JSON.stringify(an));
    },
    pruefe: () => void pruefe(),
    /** Der Hinweis oben verschwindet, sobald er einmal angeklickt wurde, bis es wieder etwas Neues gibt. */
    hinweis: (firmwareNeu || softwareNeu) && gesehen !== stand,
    gesehen: () => {
      setGesehen(stand);
      localStorage.setItem("updatesGesehen", JSON.stringify(stand));
    },
    oeffne: () => {
      if (ECHT) invoke("oeffne_downloads").catch((e) => setFehler(String(e)));
    },
  };
}
export type Updates = ReturnType<typeof useUpdates>;
