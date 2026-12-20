import type { Stand } from "../geraet";
import type { Einstellungen, Profil } from "../model";
import type { Updates } from "../updates";

export interface SeitenProps {
  /** Werte, die jetzt auf der Maus sind */
  maus: Einstellungen;
  /** Werte mit den noch nicht gespeicherten Änderungen */
  entwurf: Einstellungen;
  /** Mit `alles` gelten auch Werte, die schon gleich sind. Für Profile. */
  setze: (teil: Partial<Einstellungen>, alles?: boolean) => void;
  profile: Profil[];
  setzeProfile: (p: Profil[]) => void;
  stand: Stand;
  updates: Updates;
}
