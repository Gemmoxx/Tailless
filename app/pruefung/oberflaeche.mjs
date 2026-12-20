// Gebaute Oberfläche mit nachgestellter Maus: was schickt sie beim Speichern an den Rust-Teil?
// Läuft im unsichtbaren Edge und berührt die echte Maus nie. Aufruf im Ordner app: npm run pruefe
import { spawn } from "child_process"; import fs from "fs"; import http from "http"; import os from "os"; import path from "path";
let [, , dist = "dist", dir = os.tmpdir() + "/tailless-pruefung", sicherung = "pruefung/maus.json"] = process.argv;
const echt = JSON.parse(fs.readFileSync(sicherung, "utf8")).einstellungen;
const typ = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2", ".svg": "image/svg+xml" };
const server = http.createServer((q, a) => { const u = q.url.split("?")[0], f = path.join(dist, u === "/" ? "index.html" : decodeURIComponent(u)); if (!fs.existsSync(f)) return a.writeHead(404).end(); a.writeHead(200, { "content-type": typ[path.extname(f)] ?? "application/octet-stream" }).end(fs.readFileSync(f)); });
await new Promise(r => server.listen(1431, "127.0.0.1", r));
dir += "/lauf-" + Date.now(); fs.mkdirSync(dir, { recursive: true }); console.log("Bilder:", dir);
const edge = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe"].find(fs.existsSync);
const p = spawn(edge, ["--headless=new", "--remote-debugging-port=0", "--user-data-dir=" + dir + "/edge", "--no-first-run", "--window-size=1100,720", "about:blank"], { stdio: "ignore" });
const ende = async co => { await Promise.race([c("Browser.close"), new Promise(r => setTimeout(r, 3000))]); server.close(); process.exit(co) };
let z; for (let i = 0; i < 400 && !z; i++) { try { const port = fs.readFileSync(dir + "/edge/DevToolsActivePort", "utf8").split("\n")[0]; z = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === "page") } catch { } if (!z) await new Promise(r => setTimeout(r, 50)) }
const ws = new WebSocket(z.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r); let n = 0; const w = new Map, fehler = [];
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) w.get(m.id)(m.result ?? m); else if (m.method === "Runtime.exceptionThrown") fehler.push(m.params.exceptionDetails.exception?.description) };
const c = (method, params = {}) => new Promise(r => { w.set(++n, r); ws.send(JSON.stringify({ id: n, method, params })) });
const js = async x => { const r = await c("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw Error(x + " " + r.exceptionDetails.exception?.description); return r.result?.value };
const bis = async x => { const a = Date.now(); while (Date.now() - a < 8000) { if (await js(x)) return; await new Promise(r => setTimeout(r, 25)) } throw Error("nie wahr: " + x) };
const bild = async f => { await js("Promise.all(document.getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})))"); fs.writeFileSync(`${dir}/${f}.png`, Buffer.from((await c("Page.captureScreenshot", { format: "png" })).data, "base64")) };
const gleich = (was, ist, soll) => { const ok = JSON.stringify(ist) === JSON.stringify(soll); console.log(ok ? "OK    " : "FEHLER", was, ok ? "" : JSON.stringify(ist) + " statt " + JSON.stringify(soll)); if (!ok) schlecht++ }; let schlecht = 0;
const klick = t => js(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(t)}||b.getAttribute('aria-label')===${JSON.stringify(t)});if(!b||b.disabled)throw Error('Knopf fehlt: '+${JSON.stringify(t)});b.click()})()`);
/** Öffnet eine Seite und wartet, bis sie da ist. */
const SEITEN = { uebersicht: "Quick settings", profile: "My profiles", empfindlichkeit: "Sensitivity", tasten: "Buttons", klicks: "Clicks", sensor: "Sensor", energie: "Power and light", updates: "Updates" };
const geh = async s => { await js(`[...document.querySelectorAll('nav button')].find(b=>b.textContent.startsWith(${JSON.stringify(SEITEN[s])})).click()`); await bis(`!!document.querySelector('.seite.${s}')`) };
const neu = () => js("!!document.querySelector('nav em')");
const leiste = () => js("document.querySelector('.speicherleiste')?.innerText.replace(/\\s+/g,' ')??null");
try {
  await c("Runtime.enable"); await c("Page.enable"); await c("Emulation.setDeviceMetricsOverride", { width: 1100, height: 720, deviceScaleFactor: 1, mobile: false });
  await c("Page.addScriptToEvaluateOnNewDocument", { source: `
    globalThis.isTauri=true; globalThis.werte=${JSON.stringify(echt)}; globalThis.gesendet=[];globalThis.rufe=[];globalThis.zugemacht=0;globalThis.horcher={};globalThis.fensterZu=()=>rufe[horcher["tauri://close-requested"]-1]({event:"x",id:1,payload:null}); globalThis.scheitere=null;
    globalThis.__TAURI_EVENT_PLUGIN_INTERNALS__={unregisterListener(){}};
    globalThis.__TAURI_INTERNALS__={metadata:{currentWindow:{label:"main"},currentWebview:{windowLabel:"main",label:"main"}},transformCallback:f=>rufe.push(f),unregisterCallback(){},invoke:async(b,a)=>{
      if(b==='lesen'){await globalThis.warte;return {verbindung:'funk',modell:globalThis.modell??{name:'OP1w 4k v2',v1:false,geprueft:true},akku:95,firmwareMaus:'1.03',firmwareDongle:'1.01',einstellungen:structuredClone(werte),fehler:null}};
      if(b==='schreiben'){gesendet.push(a);if(scheitere)throw scheitere;for(const [k,v] of Object.entries(a.neu)){if(v===undefined)continue;if(k==='stufen')v.forEach((s,i)=>{if(s!=null)werte.stufen[i]=s});else if(typeof v==='object')Object.assign(werte[k],v);else werte[k]=v}if(werte.gxLinks!=='aus')werte.filter.links=8;if(werte.gxRechts!=='aus')werte.filter.rechts=8;return structuredClone(werte)}
      if(b==='pruefe_updates'){updateAnfragen++;if(updateFehler)throw updateFehler;return offiziell}
      if(b==='oeffne_downloads'){geoeffnet++;return}
      if(b==='plugin:event|listen')horcher[a.event]=a.handler;if(b==='plugin:window|destroy')zugemacht++;if(b==='plugin:window|is_focused')return !globalThis.hinten;if(b==='plugin:window|is_minimized')return !!globalThis.klein;
      return 1}};globalThis.updateAnfragen=0;globalThis.geoeffnet=0;globalThis.updateFehler=null;globalThis.offiziell={software:'1.02',firmware:'1.07'};` });
  await c("Page.navigate", { url: "http://127.0.0.1:1431/?seite=empfindlichkeit" }); await bis("!!document.querySelector('.empfindlichkeit')");
  await klick("50 DPI more"); gleich("Leiste bei DPI", await leiste(), "1 change, not on the mouse yet DPI stage 1: 1600 1650 Discard Save"); await bild("dpi");
  await klick("Save"); await bis("!!document.querySelector('.bestaetigung')");
  gleich("Auftrag nur DPI", await js("gesendet"), [{ neu: { stufen: [1650, null, null, null] } }]); await bild("gespeichert");
  await klick("Done"); gleich("Leiste danach weg", await leiste(), null);
  await js("gesendet.length=0"); await klick("Add a stage"); await js("document.querySelectorAll('.stufe')[1].click()"); await klick("Make this the active stage");
  await js("[...document.querySelectorAll('.option')].find(o=>/^2000/.test(o.innerText.trim())).click()"); console.log("       ", await leiste()); await bild("stufe-dazu");
  await klick("Save"); await bis("!!document.querySelector('.bestaetigung')");
  gleich("Auftrag Stufe und Polling", await js("gesendet"), [{ neu: { anzahl: 2, aktiv: 1, polling: "2000" } }]); await klick("Done");
  // Erster Teil klappt, zweiter nicht: nur der Rest bleibt stehen.
  await js("gesendet.length=0;scheitere='The mouse is asleep. Move it and save again'"); await klick("50 DPI more"); await js("[...document.querySelectorAll('.option')].find(o=>/^4000/.test(o.innerText.trim())).click()");
  await js("werte.stufen=[1650,850,1600,3200]"); await klick("Save"); await bis("!!document.querySelector('[role=alert]')"); await bis("!document.querySelector('[aria-label=\"Read the mouse again\"]').disabled");
  gleich("Nach halbem Fehler", await leiste(), "1 change, not on the mouse yet Polling rate: 2000 Hz 4000 Hz Discard Save"); gleich("Fehler steht darunter", await js("document.querySelector('.meldung').textContent"), "The mouse is asleep. Move it and save again."); await bild("fehler");
  await klick("Discard"); await js("scheitere=null"); await geh("klicks");
  await js("document.querySelector('.klicks [role=switch]').click()"); await bis("!!document.querySelector('.speicherleiste')");
  console.log("       ", await leiste()); await js("gesendet.length=0"); await klick("Save"); await bis("!!document.querySelector('.bestaetigung')"); gleich("Ein Schalter allein", await js("gesendet"), [{ neu: { slamclick: false } }]); await klick("Done");
  // Clicks, Sensor und Power einmal ganz ändern, über drei Seiten hinweg
  await js("gesendet.length=0;globalThis.setze=(i,v)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,v);i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}))};globalThis.namens=l=>document.querySelector('[aria-label=\"'+l+'\"]')");
  const schalte = async (...l) => { for (const n of l) await js("namens(" + JSON.stringify(n) + ").click()") }, stelle = (l, v) => js("setze(namens(" + JSON.stringify(l) + ")," + v + ")");
  await schalte("Slam click filter"); await stelle("Click filter, left button", 5); await stelle("Click filter, front side button", 12); await js("[...document.querySelectorAll('.paar .wahl')][1].querySelectorAll('input')[1].click()");
  await geh("sensor"); await schalte("Motion sync", "Angle snapping", "Ripple control", "Maximum sensor FPS"); await stelle("Lift-off distance", 15); await stelle("Sensor angle", -10);
  await geh("energie"); await schalte("Deep sleep", "Light on lift-off"); await stelle("Power saving in minutes", 6);
  console.log("       ", await leiste()); gleich("Leiste bei vielen Änderungen", /and \d+ more/.test(await leiste()), true); await bild("viele"); await klick("Save"); await bis("!!document.querySelector('.bestaetigung')"); await bild("viele-gespeichert");
  gleich("Auftrag über drei Seiten", await js("JSON.stringify(Object.entries(JSON.parse(JSON.stringify(gesendet[0].neu))).sort())"), JSON.stringify(Object.entries({ slamclick: true, motionSync: !echt.motionSync, angleSnapping: !echt.angleSnapping, rippleControl: !echt.rippleControl, maxFps: !echt.maxFps, tiefschlaf: { an: !echt.tiefschlaf.an }, ledAnheben: !echt.ledAnheben, liftOff: 15, winkel: -10, energiesparen: { minuten: 7 }, filter: { links: 5, vor: 12 }, gxRechts: "safe" }).sort())); await klick("Done"); gleich("Leiste danach wieder weg", await leiste(), null); await geh("klicks");
  // Filter ändern und dann GX einschalten: der Filter zählt nicht und darf nicht offen bleiben
  await js("setze(namens('Click filter, left button'),9);[...document.querySelectorAll('.paar .wahl')][0].querySelectorAll('input')[2].click()"); gleich("GX verdrängt den Filter", await leiste(), "1 change, not on the mouse yet GX mode left: Off GX Speed Discard Save"); await klick("Save"); await bis("!!document.querySelector('.bestaetigung')"); await klick("Done"); gleich("Leiste nach GX weg", await leiste(), null);
  await js("Object.assign(werte," + JSON.stringify(echt) + ",{stufen:[1650,850,1600,3200],anzahl:2,aktiv:1,polling:'2000'})"); await klick("Read the mouse again"); await bis("!document.querySelector('[aria-label=\"Read the mouse again\"]').disabled"); await geh("sensor"); await klick("Motion sync");
  // Pfeiltasten am DPI-Regler: müssen immer weiterkommen, auch über 1000 DPI
  await klick("Discard"); await geh("empfindlichkeit"); await js("document.querySelectorAll('.stufe')[0].click();document.querySelector('.dpi input[type=range]').focus()");
  const pfeil = async (k, v) => { await c("Input.dispatchKeyEvent", { type: "keyDown", key: k, code: k, windowsVirtualKeyCode: v }); await c("Input.dispatchKeyEvent", { type: "keyUp", key: k, code: k, windowsVirtualKeyCode: v }); return js("document.querySelector('.dpi input[type=range]').getAttribute('aria-valuetext')") };
  gleich("Pfeiltasten am Regler", [await pfeil("ArrowRight", 39), await pfeil("ArrowRight", 39), await pfeil("ArrowLeft", 37)], ["1700 DPI", "1750 DPI", "1700 DPI"]); await klick("Discard");
  // Enter gedrückt halten darf nicht als Taste aufgenommen werden
  await geh("tasten"); await bild("tasten"); await js("[...document.querySelectorAll('.wahl label')].find(l=>l.textContent==='Keyboard').querySelector('input').click()"); await klick("Record a key");
  await js("dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',repeat:true,cancelable:true}))"); gleich("Gehaltenes Enter zählt nicht", await js("document.querySelector('.feld').textContent"), "Press a key …");
  await js("dispatchEvent(new KeyboardEvent('keydown',{key:'c',code:'KeyC',ctrlKey:true,cancelable:true}))"); gleich("Tastenkombination", await js("document.querySelector('.feld').textContent"), "Ctrl + C");
  await js("gesendet.length=0;[...document.querySelectorAll('.schild')].find(b=>/Front side/.test(b.textContent)).click()"); await js("[...document.querySelectorAll('.wahl label')].find(l=>l.textContent==='Media').querySelector('input').click()"); await klick("Open File Explorer");
  console.log("       ", await leiste()); await bild("tasten-leiste"); await klick("Save"); await bis("!!document.querySelector('.bestaetigung')");
  gleich("Auftrag Tasten", await js("gesendet"), [{ neu: { tasten: { zurueck: "key:1:6", vor: "media:explorer" } } }]); await bild("tasten-gespeichert"); await klick("Done"); gleich("Leiste nach Tasten weg", await leiste(), null);
  // Updates
  gleich("Eine Anfrage beim Start", await js("updateAnfragen"), 1); gleich("Hinweis im Menü", await neu(), true); await bild("hinweis");
  await geh("updates"); await js("new Promise(r=>setTimeout(r,60))"); console.log("       ", await js("document.querySelector('.seite.updates').innerText.replace(/\\s+/g,' ')")); await bild("updates");
  gleich("Hinweis nach Klick weg", await neu(), false);
  await klick("Open download page"); gleich("Seite geöffnet", await js("geoeffnet"), 1);
  await js("offiziell={software:'1.03',firmware:'1.10'}"); await klick("Check now"); await bis("/1\\.03 is out/.test(document.querySelector('.seite.updates').innerText)"); gleich("Neue Version meldet sich wieder", await neu(), true);
  await js("updateFehler='The Endgame Gear page cannot be reached'"); await klick("Check now"); await bis("/cannot be reached/.test(document.querySelector('.seite.updates').innerText)"); gleich("Offline: letzte Versionen bleiben", await js("/1\\.10/.test(document.querySelector('.seite.updates').innerText)"), true); await bild("updates-offline");
  await geh("uebersicht"); await bild("uebersicht");
  const deutsch = []; for (const s in SEITEN) { await geh(s); const t = await js("document.body.innerText+' '+[...document.querySelectorAll('[aria-label],[title]')].map(e=>(e.ariaLabel??'')+' '+(e.title??'')).join(' ')"); deutsch.push(...(t.match(/\b(der|die|das|und|nicht|mit|auf|ist|Maus|Taste\w*|Stufe\w*|Akku|Speichern|Aus|An|von)\b|\S*[äöü]\S*/g) ?? [])) } gleich("Kein deutscher Text", deutsch, []);
  // Ändern, bevor die Maus gelesen ist: veraltete Nachbarwerte dürfen nicht mitkommen
  await c("Page.addScriptToEvaluateOnNewDocument", { source: "globalThis.warte=new Promise(r=>globalThis.weiter=r);const alt=structuredClone(werte);alt.stufen=[1650,900,1600,3200];alt.aktiv=0;alt.tasten.mitte='media:play';localStorage.setItem('letzteWerte',JSON.stringify(alt))" });
  await c("Page.navigate", { url: "http://127.0.0.1:1431/?seite=empfindlichkeit&alt" }); await bis("!!globalThis.weiter&&!!document.querySelector('.empfindlichkeit')");
  await klick("50 DPI more"); await geh("tasten"); await js("[...document.querySelectorAll('.schild')].find(b=>/Front side/.test(b.textContent)).click()"); await klick("Back");
  await js("weiter()"); await bis("/95%/.test(document.querySelector('.geraet').innerText)"); await bis("/1600/.test(document.querySelector('.speicherleiste').innerText)"); console.log("       ", await leiste()); await klick("Save"); await bis("!!document.querySelector('.bestaetigung')");
  gleich("Nur Angefasstes wird geschickt", await js("gesendet"), [{ neu: { stufen: [1700, null, null, null], tasten: { vor: "maus:zurueck" } } }]); await klick("Done");
  // Profil anwenden schickt alle Werte, auch die gleichen
  await js("gesendet.length=0"); await geh("profile"); await js("[...document.querySelectorAll('button')].find(b=>/New profile/.test(b.textContent)).click()"); await bis("!!document.querySelector('.profilliste input')"); await js("document.querySelector('.profilliste input').blur()");
  await geh("empfindlichkeit"); await klick("50 DPI more"); await klick("Save"); await bis("!!document.querySelector('.bestaetigung')"); await klick("Done"); await js("gesendet.length=0"); await geh("profile"); await klick("Apply"); console.log("       ", await leiste()); await klick("Save"); await bis("!!document.querySelector('.bestaetigung')");
  gleich("Profil schickt alle Stufen und Tasten", await js("[gesendet[0].neu.stufen,Object.keys(gesendet[0].neu.tasten).length,gesendet[0].neu.polling]"), [[1700, 800, 1600, 3200], 8, "1000"]); await klick("Done");
  // Import: Profil, Backup und kaputte Dateien
  const namen = () => js("[...document.querySelectorAll('.profilliste li')].map(l=>l.querySelector('h2,input').value??l.querySelector('h2').textContent)");
  const lade = async (text, name) => { await js("(()=>{const d=new DataTransfer();d.items.add(new File([" + JSON.stringify(text) + "]," + JSON.stringify(name) + "));const i=document.querySelector('input[type=file]');i.files=d.files;i.dispatchEvent(new Event('change',{bubbles:true}))})()"); await js("new Promise(r=>setTimeout(r,80))") };
  const zu = () => js("document.querySelector('.profilliste input')?.blur()");
  const gespeichert = async () => JSON.parse(await js("localStorage.getItem('profile')"));
  const eins = (await gespeichert())[0]; await lade(JSON.stringify(eins, null, 2), "x.json"); await zu();
  const zwei = await gespeichert(); gleich("Export kommt gleich zurück, Name eindeutig", [zwei.length, zwei[1].name, zwei[1].werte, zwei[1].id !== eins.id], [2, eins.name + " 2", eins.werte, true]);
  gleich("Beide Kopien aktiv", await js("document.querySelectorAll('.profilliste .aktiv').length"), 2);
  const roh = fs.readFileSync(sicherung, "utf8"); await lade(roh, "maus-2026-12-20-original.json"); await bild("profil-import"); await zu();
  gleich("Backup als Profil", [(await gespeichert())[2].name, (await gespeichert())[2].werte], ["maus-2026-12-20-original", echt]); await lade(JSON.stringify({ zeit: "2026-12-20_11-46-10-027", vor: "DPI", einstellungen: echt, roh: "00" }), "b.json"); await zu(); gleich("Backup heisst nach der Zeit", (await namen())[3], "Backup 2026-12-20 11:46"); await klick("Delete Backup 2026-12-20 11:46"); await klick("Delete profile"); console.log("       ", (await namen()).join(" | "));
  const ab = f => { const d = structuredClone(eins); f(d); return JSON.stringify(d) };
  const kaputt = { "kein JSON": "hallo", leer: "{}", Liste: "[1]", nichts: "null", "Feld fehlt": ab(d => delete d.werte.polling), "Feld zu viel": ab(d => d.werte.filter.dpi = 1), "Stufe krumm": ab(d => d.werte.stufen[0] = 405), "Stufe Text": ab(d => d.werte.stufen[0] = "800"), "Polling falsch": ab(d => d.werte.polling = "8000"), "aktiv zu hoch": ab(d => d.werte.aktiv = 3), "Taste falsch": ab(d => d.werte.tasten.vor = "firmware"), "key leer": ab(d => d.werte.tasten.vor = "key::"), "Filter zu hoch": ab(d => d.werte.filter.links = 99), "zu gross": " ".repeat(2e5) };
  const durch = []; for (const [was, text] of Object.entries(kaputt)) { await lade(text, "bad.json"); if ((await gespeichert()).length !== 3 || !/bad\.json was not imported/.test(await js("document.querySelector('.profile [role=alert]')?.textContent??''"))) durch.push(was) } gleich("Kaputte Dateien abgelehnt", durch, []); await bild("profil-fehler");
  await js("gesendet.length=0;[...document.querySelectorAll('.profilliste li')][2].querySelector('.anwenden').click()"); console.log("       ", await leiste()); await klick("Save"); await bis("!!document.querySelector('.bestaetigung')");
  gleich("Backup anwenden stellt die Werte her", await js("werte"), echt); gleich("Alle Werte geschickt", await js("Object.keys(gesendet[0].neu).length"), Object.keys(echt).length); await klick("Done"); await bild("profile"); gleich("Meldung und Rahmen weg", [await js("!!document.querySelector('.profile [role=alert]')"), await js("getComputedStyle(document.querySelector('main')).outlineStyle")], [false, "none"]);
  gleich("Nur das Backup ist aktiv", await js("[...document.querySelectorAll('.profilliste li')].map(l=>!!l.querySelector('.aktiv'))"), [false, false, true]);
  await klick("Rename " + (await namen())[0]); await js("(()=>{const i=document.querySelector('.profilliste input');i.value=document.querySelectorAll('.profilliste h2')[0].textContent;i.blur()})()"); gleich("Umbenennen bleibt eindeutig", new Set(await namen()).size, 3);
  // Sperrtexte, Minutenregler, Schliessen
  const dialog = () => js("document.querySelector('[role=dialog]')?.innerText.replace(/\\s+/g,' ')??null"); const pause = () => js("new Promise(r=>setTimeout(r,60))");
  await geh("tasten"); const satz = async t => { await js("[...document.querySelectorAll('.schild')].find(b=>b.textContent.startsWith(" + JSON.stringify(t) + ")).click()"); return js("document.querySelector('.belegung header p').textContent") };
  gleich("Sätze zu den Tasten", [await satz("Left button"), await satz("DPI button"), await satz("Wheel up"), await satz("Right button")], ["This button always stays left click, so you can always control your PC.", "This button on the bottom of the mouse always switches to the next DPI stage.", "Choose what happens when you scroll.", "Choose what happens when you press it."]);
  await geh("energie"); const min = () => js("namens2('Deep sleep in minutes').getAttribute('aria-valuetext')"); await js("globalThis.namens2=l=>document.querySelector('[aria-label=\"'+l+'\"]');globalThis.setze2=(l,v)=>{const i=namens2(l);Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,v);i.dispatchEvent(new Event('input',{bubbles:true}))}");
  const werteMin = [await min()]; for (const v of [0, 9, 10, 20]) { await js("setze2('Deep sleep in minutes'," + v + ")"); werteMin.push(await min()) } await js("namens2('Deep sleep in minutes').focus()");
  for (const [k, v] of [["ArrowRight", 39], ["ArrowLeft", 37], ["ArrowLeft", 37]]) { await c("Input.dispatchKeyEvent", { type: "keyDown", key: k, code: k, windowsVirtualKeyCode: v }); await c("Input.dispatchKeyEvent", { type: "keyUp", key: k, code: k, windowsVirtualKeyCode: v }); werteMin.push(await min()) }
  gleich("Minutenregler", werteMin, ["3 min", "1 min", "10 min", "15 min", "120 min", "120 min", "119 min", "118 min"]);
  gleich("Regler steht zwischen 105 und 120", await js("(p=>p>95&&p<100)(parseFloat(namens2('Deep sleep in minutes').closest('.spur').querySelector('b').style.left))"), true);
  await js("fensterZu()"); await bis("!!document.querySelector('[role=dialog]')"); gleich("Schliessen fragt nach", [await dialog(), await js("document.activeElement.textContent"), await js("zugemacht")], ["Close without saving? You have 1 change not on the mouse yet. Closing the app discards it. Close app Keep editing", "Keep editing", 0]); await bild("schliessen");
  await klick("Keep editing"); await pause(); gleich("Weiter bearbeiten", [await dialog(), !!(await leiste()), await js("document.activeElement.tagName"), await js("document.querySelector('.app').inert")], [null, true, "MAIN", false]);
  await js("fensterZu()"); await bis("!!document.querySelector('[role=dialog]')"); await klick("Close app"); await pause(); gleich("Schliessen ohne Speichern", await js("zugemacht"), 1); await klick("Keep editing"); await klick("Discard"); await js("fensterZu()"); await pause(); gleich("Ohne Änderungen schliesst es sofort", [await js("zugemacht"), await dialog()], [2, null]);
  // Mitten im Speichern darf das Fenster nicht zugehen.
  await js("(()=>{const alt=__TAURI_INTERNALS__.invoke;__TAURI_INTERNALS__.invoke=async(b,a)=>{if(b==='schreiben')await new Promise(r=>globalThis.fertigschreiben=r);return alt(b,a)}})()"); await geh("sensor"); await klick("Motion sync"); await klick("Save"); await bis("!!globalThis.fertigschreiben"); await js("fensterZu()"); await pause();
  gleich("Beim Speichern bleibt es offen", [await js("zugemacht"), await dialog()], [2, null]); await js("fertigschreiben()"); await bis("!!document.querySelector('.bestaetigung')"); await js("fensterZu()"); await pause(); gleich("Nach dem Speichern schliesst es", await js("zugemacht"), 3); await klick("Done");
  // Verworfenes «Off»: Die Seite darf nicht weiter behaupten, die Taste tue nichts.
  await geh("tasten"); await satz("Front side"); const reiter = () => js("[document.querySelector('.belegung .wahl input:checked')?.parentElement.textContent??null,document.querySelector('.auswahl').textContent.includes('does nothing'),document.querySelector('.auswahl [aria-pressed=true]')?.textContent??null]");
  const reiterWahl = n => js("[...document.querySelectorAll('.belegung .wahl label')].find(l=>l.textContent===" + JSON.stringify(n) + ").querySelector('input').click()");
  await reiterWahl("Off"); gleich("Off gewählt", await reiter(), ["Off", true, null]); await klick("Discard"); gleich("Off verworfen", await reiter(), ["Mouse", false, "Forward"]);
  await reiterWahl("Media"); gleich("Nur geblättert", [await reiter(), await leiste()], [["Media", false, null], null]); await klick("Mute"); gleich("Belegt", await reiter(), ["Media", false, "Mute"]); await klick("Discard");
  // Zurückgestellte Werte sind keine Änderung: Wechselt die Stufe an der Maus, darf nichts offen sein.
  await geh("empfindlichkeit"); await klick("50 DPI more"); await klick("50 DPI less"); gleich("Hin und zurück: nichts offen", await leiste(), null);
  const klick2 = s => js("document.querySelector(" + JSON.stringify(s) + ").click()");
  const neuLesen = async () => { await klick("Read the mouse again"); await bis("!document.querySelector('[aria-label=\"Read the mouse again\"]').disabled"); await pause() };
  await js("globalThis.merkeDpi=werte.stufen[0];werte.stufen[0]=1200"); await neuLesen(); gleich("Danach an der Maus geändert", await leiste(), null); await js("werte.stufen[0]=merkeDpi"); if (await leiste()) await klick("Discard"); await neuLesen();
  await js("Object.assign(werte,"+JSON.stringify(echt)+")"); await neuLesen(); await geh("uebersicht"); await klick2(".aktuell"); await klick2(".profil[aria-pressed=true]"); gleich("Aktives Profil nochmals gewählt", await leiste(), null); await js("werte.polling='2000'"); await neuLesen(); gleich("Danach keine Geisteränderung", await leiste(), null);
  // Nicht vorne oder minimiert: Die Maus steht still, danach geht es weiter.
  const melde = e => js("rufe[horcher['tauri://" + e + "']-1]({event:'x',id:1,payload:{width:1,height:1}})");
  const bewegt = async () => { await pause(); const ort = () => js("document.querySelector('.buehne svg').getAnimations()[0].currentTime"), a = await ort(); await js("new Promise(r=>setTimeout(r,200))"); return [await ort() > a, await js("getComputedStyle(document.querySelector('.buehne svg')).animationPlayState")] };
  gleich("Vorne bewegt es sich", await bewegt(), [true, "running"]); await js("hinten=true"); await melde("blur"); gleich("Hinten steht es", await bewegt(), [false, "paused"]); await js("hinten=false"); await melde("focus"); gleich("Wieder vorne", await bewegt(), [true, "running"]);
  await js("klein=true"); await melde("resize"); gleich("Minimiert steht es", await bewegt(), [false, "paused"]); await js("klein=false"); await melde("resize"); gleich("Zurückgeholt", await bewegt(), [true, "running"]);
  // Der Hinweis steht auf jeder Seite, auch im kleinsten Fenster, und verdeckt keinen Knopf.
  const hinweis = () => js("(()=>{const a=document.querySelector('.unabhaengig'),r=a.getBoundingClientRect(),k=[...document.querySelectorAll('nav button')].at(-1).getBoundingClientRect();return a.textContent==='Not affiliated with Endgame Gear'&&r.bottom<=innerHeight&&r.top>k.bottom&&document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===a})()");
  await c("Emulation.setDeviceMetricsOverride", { width: 1000, height: 680, deviceScaleFactor: 1, mobile: false });
  for (const s in SEITEN) { await geh(s); gleich("Hinweis auf " + SEITEN[s], await hinweis(), true) }
  await bild("hinweis-klein");
  // Längster Änderungstext im kleinsten Fenster: «Save» muss ganz im Bild bleiben.
  await geh("tasten"); await satz("Rear side"); await reiterWahl("Keyboard"); await js("document.querySelector('.aufnahme .feld').click()"); await pause(); await js("dispatchEvent(new KeyboardEvent('keydown',{key:'PageDown',code:'PageDown',ctrlKey:true,shiftKey:true,altKey:true,cancelable:true}))"); await satz("Wheel down"); await reiterWahl("Off");
  gleich("Langer Text verdrängt nichts", await js("[[...document.querySelectorAll('.speicherleiste button')].at(-1).getBoundingClientRect().right<=innerWidth,document.querySelector('.belegung').getBoundingClientRect().right<=innerWidth,document.querySelector('.profilwahl').getBoundingClientRect().right<=document.querySelector('.speicherleiste').getBoundingClientRect().left]"), [true, true, true]); await bild("lang"); await klick("Discard"); await c("Emulation.setDeviceMetricsOverride", { width: 1100, height: 720, deviceScaleFactor: 1, mobile: false });
  // Andere Modelle: lesen ja, speichern nein. Die erste Generation zeigt nur, was sie hat.
  await js("Object.assign(werte," + JSON.stringify(echt) + ");globalThis.modell={name:'XM2w 4k',v1:true,geprueft:false};gesendet.length=0"); await neuLesen();
  gleich("Modell im Kopf", await js("document.querySelector('.geraet').innerText.replace(/\\s+/g,' ')"), "Wireless, 95% XM2w 4k Read only");
  await geh("sensor"); gleich("v1 ohne Winkel und FPS", await js("['Sensor angle','Maximum sensor FPS'].filter(n=>document.querySelector('main').innerText.includes(n))"), []); await geh("updates"); gleich("Kein Hinweis auf Updates", await js("document.querySelector('.seite.updates').innerText.includes('Open download page')"), false);
  await geh("empfindlichkeit"); gleich("v1 hat drei Raten", await js("document.querySelectorAll('.option').length"), 3);
  await klick("50 DPI more"); gleich("Speichern gesperrt", await js("document.querySelector('.speicherleiste .haupt-aktion').disabled"), true); await bild("nur-lesen"); await klick("Discard"); gleich("Nichts geschickt", await js("gesendet.length"), 0);
  gleich("Laufzeitfehler", fehler, []);
} catch (e) { console.log("ABBRUCH", e.message, fehler.join("\n")); await bild("abbruch"); schlecht++ }
await ende(schlecht ? 1 : 0);
