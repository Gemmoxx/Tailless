import { getCurrentWindow } from "@tauri-apps/api/window";
import { useEffect } from "react";
import { ECHT } from "./geraet";

/** Ist die App nicht vorne, steht jede Bewegung still und kostet keine Rechenzeit. */
export function useRuhe() {
  useEffect(() => {
    if (!ECHT) return;
    const fenster = getCurrentWindow();
    const schaue = async () => {
      // Beim Minimieren meldet Windows den Fokus nicht immer ab, darum beides fragen.
      const [fokus, klein] = await Promise.all([fenster.isFocused(), fenster.isMinimized()]);
      document.documentElement.classList.toggle("ruht", !fokus || klein);
    };
    const ab = [fenster.onFocusChanged(schaue), fenster.onResized(schaue)];
    return () => ab.forEach((a) => void a.then((f) => f()));
  }, []);
}
