# Protokoll der Endgame Gear OP1w 4K v2

Stand: 20. Dezember 2026. Die Lesebefehle sind an der Testmaus über den Dongle bestätigt (Abschnitt 8). Geschrieben wurden bisher die Polling-Rate (`15`), die DPI-Stufen (`14`), die Tastenbelegung (`16`) und alle Werte unter «Advanced» (`14` und `15`). Andere Modelle stehen in Abschnitt 10.

Alle Bytes sind hexadezimal, Zahlen mit zwei Bytes stehen mit dem kleineren Byte zuerst (little-endian).

## 1. Quellen

| Kürzel | Quelle | Was ich selbst geprüft habe |
|---|---|---|
| **PC** | Test-PC, Windows-Geräteliste und HID-Schnittstellen | Selbst ausgelesen, ohne Befehl an die Maus |
| **EXE** | Originalsoftware V1.02, SHA-256 `d17c973ab415852bb6fb7c7cb30106c3f4f02dcc614b8b869a5d3a1ea97fa391` | Dialoge und Befehls-Bytes selbst in der Datei gefunden, Programm nicht gestartet |
| **AUF** | 44 öffentliche USB-Aufnahmen aus dem Projekt vole (`re/captures`) | Mit eigenem Skript ausgewertet. Aufgenommen an einer fremden OP1w 4K v2, Maus-Firmware 1.07, Dongle 1.01 |
| **VOLE** | [johanneszab/vole](https://github.com/johanneszab/vole), `re/PROTOCOL.md` | Nur gelesen. Untersucht dieselbe EXE (gleicher SHA-256) |
| **EGG** | [luponix/LeastOfficialEGGMouseConfigurator](https://github.com/luponix/LeastOfficialEGGMouseConfigurator), `PROTOCOL.md` | Nur gelesen. Untersucht V1.00 der Software und Firmware 1.03 |

**Lizenzen:** VOLE und EGG stehen unter MIT. Code darf übernommen werden, wenn der Copyright-Hinweis dabei bleibt. Der [Web Configurator von Janlhin](https://github.com/Janlhin/Endgame_Gear_Web_Configurator) steht unter GPL-3.0, bei [OP1-WebAPP](https://github.com/zexsso/OP1-WebAPP) erkennt GitHub keine Standardlizenz, bei [OP1wBattery](https://github.com/shohamc1/OP1wBattery) wurde keine gefunden. Aus diesen drei wird kein Code übernommen.

## 2. Geräte und Schnittstellen

| Gerät | VID:PID | Quelle |
|---|---|---|
| Funk-Dongle «Endgame Gear HS Dongle» | `3367:1970` | PC, EXE, AUF |
| Maus am USB-Kabel | `3367:1984` | EXE, VOLE. Am Test-PC noch nicht gesehen |

Schnittstellen des Dongles am Test-PC (PC):

| Schnittstelle | Usage Page / Usage | Grösse | Aufgabe |
|---|---|---|---|
| MI_00 | von Windows gesperrt | – | Mausbewegung |
| MI_01 COL01 | von Windows gesperrt | – | Tastatur (für umbelegte Tasten) |
| **MI_01 COL02** | **`FF01` / `0002`** | **Feature 1041 Byte** | **Einstellungen lesen und schreiben** |
| MI_01 COL03 | `000C` / `0001` | Input 3 Byte | Medientasten |
| MI_01 COL04 | `FF02` / `0001` | Input 8 Byte | Meldungen der Maus (Akku, Schlaf) |
| MI_01 COL05 | `FF02` / `0002` | Input 64 Byte | Meldungen, Inhalt unbekannt |

- Die App sucht die Schnittstelle über `FF01`/`0002`, nicht über die Nummer. (VOLE)
- Der Dongle `1970` wird auch mit anderen Endgame-Gear-Mäusen ausgeliefert. Vor jedem Schreiben muss `0E` ein getestetes Modell melden, bisher nur `1984`, sonst schreibt die App nicht. (VOLE, EGG)

## 3. Übertragung

Alles läuft über HID Feature Reports: zuerst `SET_FEATURE` mit dem Befehl, dann `GET_FEATURE` mit der Antwort. (EXE, AUF)

| Byte | Anfrage (Report `A1`, 64 Byte) | Antwort |
|---|---|---|
| 0 | `A1` | `A1`, auch beim grossen Report `A0` |
| 1 | Befehl | Status |
| 2 | Ziel: `0F` Maus, `01` Dongle, `00` egal | – |
| 3 | Länge der Daten | – |
| 6 | Nummer des Pakets (nur Befehl `16`) | – |
| ab 16 | Daten, Rest Nullen | Daten |

Aufbau: AUF, bestätigt durch VOLE. Eine Prüfsumme gibt es nicht. (VOLE)

| Status | Bedeutung | Quelle |
|---|---|---|
| `01` | In Ordnung | AUF, VOLE |
| `03` | Beschäftigt, später nochmals lesen | VOLE, EGG |
| `07` | Über diese Verbindung nicht möglich (zum Beispiel `0D` am Kabel) | VOLE |
| `08` | Ein früherer Befehl ist gescheitert, zuerst `0F` senden | VOLE |
| `11` | Maus schläft oder ist ausser Reichweite | VOLE, EGG |

**Regeln für die App**
- Befehle immer einzeln und nacheinander, nie gleichzeitig. Wartezeit zwischen Senden und Lesen 150 bis 360 ms. (VOLE)
- Vor jedem Befehl zuerst `0F` senden. Das macht auch die Originalsoftware. (AUF)
- Der Dongle kann nach einem Fehler alte Daten liefern. Antworten nur bei Status `01` verwenden. (VOLE)
- Die direkte Antwort auf einen Schreibbefehl ist kein Beweis für das Schreiben: Das erste Datenbyte weicht dort ab (gesendet `00`, Antwort `0F`). Geprüft wird immer mit einem neuen `12`. (AUF, zum Beispiel `01_cpi1_400to1000`)

## 4. Befehle

### Lesen (ändert keine Einstellung)

| Befehl | Bytes | Antwort ab Byte 16 | Quelle |
|---|---|---|---|
| Verbindung prüfen | `A1 0F 01 00`, sonst `A1 0F 0F 00` | nur Status | EXE, AUF |
| Dongle-Info | `A1 0D 00 00` | 2 Byte Firmware, `01 01` = 1.01 | EXE, AUF, VOLE |
| Maus-Info | `A1 0E 00 00` | VID, PID, PID des Update-Modus, Firmware. `67 33 84 19 83 19 01 07` = 1.07 | EXE, AUF, VOLE |
| Akku | `A1 B4 00 00` | 1 Byte Prozent, 2 Byte Spannung in mV. `41 33 0F` = 65 %, 3891 mV | EXE, AUF, VOLE |
| Alle Einstellungen | `A1 12 00 00`, Antwort über Report `A0` (1041 Byte) | 1024 Byte, siehe Abschnitt 5 | EXE, AUF |

Die Firmware-Version ist hexadezimal zu lesen: `01 10` heisst 1.10, nicht 1.16. (VOLE)

Am Kabel zeigt der Akku während des Ladens keinen brauchbaren Prozentwert. Die App zeigt dann «Lädt». (VOLE)

### Schreiben (erst in Phase 2, einzeln freigegeben)

| Befehl | Bytes | Inhalt | Quelle |
|---|---|---|---|
| Sensor und DPI | `A1 14 0F 1C` | 28 Byte, Abschnitt 6.1 | EXE, AUF |
| Polling, Energie, Klickfilter | `A1 15 0F 0A` | **11** Byte, obwohl die Länge `0A` (10) sagt. Abschnitt 6.2 | EXE, AUF, EGG |
| Tasten | `A1 16 0F 1C`, Byte 6 = `01`, dann `02` | 2 × 28 Byte, Abschnitt 6.3 | EXE, AUF |

Die Einstellungen bleiben ohne separaten Speicherbefehl erhalten, auch nach dem Aus- und Einschalten. (VOLE)

### Gesperrt: baut die App nicht ein

| Befehl | Wirkung | Grund |
|---|---|---|
| `13` | Werksreset (AUF `32_PressingFactoryReset`) | Löscht alle Einstellungen, nicht nötig |
| `70` | Maus neu mit dem Dongle koppeln (AUF `41_PairDongle`) | Kann die Verbindung trennen, nicht nötig |
| `71`, `72` | In der Originalsoftware versteckt, kaum erforscht (VOLE) | Wirkung nicht gesichert |
| Firmware-Update | Die EXE enthält ein Update-Fenster (Dialog 131) | Die App ändert nie die Firmware |
| alles andere | unbekannt | Kein Ausprobieren |

## 5. Einstellungsblock (Befehl `12`, 1024 Byte)

Die Position zählt ab dem ersten Datenbyte. EGG zählt 16 höher, weil dort der Kopf mitgezählt wird.

| Position | Einstellung | Werte | Quelle |
|---|---|---|---|
| `01` | Sensorwinkel | Zahl mit Vorzeichen, `F6` = −10 | AUF |
| `02`, `07` | unbekannt | in allen Aufnahmen `00` | AUF |
| `03` | Tiefschlaf | Minuten, `80` dazu = aus | AUF |
| `04` | Energiesparen | Minuten, `80` dazu = aus | AUF |
| `05` | Polling-Rate | siehe 6.2 | AUF |
| `06` | Schalter | siehe 6.2 | AUF |
| `08` | LED beim Anheben | `01` an, `00` aus | AUF |
| `09` | Lift-Off-Distanz | siehe 6.1 | AUF |
| `0A` | Angle Snapping | `00` / `01` | VOLE, EGG |
| `0B` | Ripple Control | `00` / `01` | AUF |
| `0C` | Motion Sync | `00` / `01` | VOLE, EGG |
| `0D` | Aktive DPI-Stufe | `00` bis `03` | AUF |
| `0E` | Anzahl DPI-Stufen | `01` bis `04` | AUF |
| `0F`–`22` | vier Farben, Bedeutung unklar | nicht ändern | VOLE |
| `23` + 5 × n | DPI-Stufe n | X/Y getrennt (`00`/`01`), X, Y | AUF |
| `37` + 7 × n | Taste n | siehe 6.3 | AUF |
| `6F` | Glasmodus | `00` / `01` | VOLE, EGG |
| ab `70` | leer | in den Aufnahmen alles `00` | AUF |

## 6. Aufbau der Schreibbefehle

Es wird immer ein ganzer Block geschrieben. Die App liest deshalb zuerst alles, ändert nur das gewünschte Byte und schickt den Rest unverändert zurück.

### 6.1 Sensor und DPI (`14`)

| Byte | Inhalt | Beleg |
|---|---|---|
| 0 | immer `00`, Bedeutung unbekannt | alle AUF |
| 1 | LED beim Anheben | `05_DisableLedOnLiftOff` |
| 2 | Lift-Off-Distanz: `00` = 0.7 mm, dann 0.1 mm pro Schritt bis `0A` = 1.7 mm | `22_LOD1.0mmTo1.5mm` (`03` → `08`) |
| 3 | Angle Snapping | `06_AngleSnapping` |
| 4 | Ripple Control | `23_RippleControlOffToOn` |
| 5 | Sensorwinkel | `19_…`, `20_…` (`0A`, `F6`) |
| 6 | Anzahl DPI-Stufen | `24_CPILevels4To2` |
| 7 | Aktive DPI-Stufe, beginnt bei 0 | `32_ToggleCPI1ToCPI2` |
| 8–27 | 4 × DPI-Stufe: X/Y getrennt, X (2 Byte), Y (2 Byte) | `01_cpi1_400to1000` (`90 01` → `E8 03`) |

- Nach dem Senden wartet die App 880 ms, bevor sie die Antwort holt, wie die Originalsoftware über den Dongle. (EGG)
- Hat eine Stufe getrennte Werte für X und Y, ändert die App nur X und lässt Y stehen.
- DPI-Bereich 10 bis 30'000. Bis 10'000 in Zehnerschritten, darüber in Fünfzigerschritten. (EGG)
- Im Glasmodus kennt die Originalsoftware nur 1.0 mm (`01`) und 2.0 mm (`02`). Beim Umschalten schreibt sie Lift-Off-Distanz und Glasmodus zusammen. (VOLE, AUF `35_SensorGlassModeOffToOn`)

### 6.2 Polling, Energie und Klickfilter (`15`)

| Byte | Inhalt | Beleg |
|---|---|---|
| 0 | Motion Sync | `17_MotionSyncOffToOn` |
| 1 | Polling-Rate | siehe unten |
| 2 | Schalter: `01` Slamclick-Filter, `20` Multiclick-Filter freigeschaltet, `40` maximale Sensor-FPS | `08_…`, `13_…`, `38_…` |
| 3 | Energiesparen in Minuten, `80` dazu = aus | `09_…`, `10_…`, `11_…` |
| 4–8 | Klickfilter links, rechts, Mitte, zurück, vor | `14_…` (links), Reihenfolge der anderen: VOLE, EGG |
| 9 | Tiefschlaf in Minuten, `80` dazu = aus | `12_DisableDeepSleep` |
| 10 | Glasmodus | `35_SensorGlassModeOffToOn` |

| Polling-Wert | Rate | Beleg |
|---|---|---|
| `02` | 4000 Hz | `25_…` |
| `04` | 2000 Hz | `07_…` |
| `08` | 1000 Hz | `07_…`, `25_…` |
| `80` | 1000 Hz mit Energiesparen | `37_…` |
| `40` | 125 Hz (Office) | `40_…` |

- Klickfilter: `00` bis `19` (0 bis 25), Standard 8. `F0` = GX Safe, `F1` = GX Speed, nur links und rechts. (AUF `16_…`, `17_…`, Bereich EGG)
- Am Kabel ist die Polling-Rate auf 1000 Hz begrenzt. Die App sperrt die Auswahl dort und lässt den gespeicherten Wert unverändert. (VOLE)

### 6.3 Tasten (`16`)

Reihenfolge: links, rechts, Mitte, zurück, vor, DPI-Taste, Rad hoch, Rad runter. Paket 1 enthält die ersten vier, Paket 2 den Rest. (AUF `18_…`, `26_…`, `28_…`)

Eine Taste hat 7 Byte: Typ, Wert, 4 Byte Zusatz, Klickfilter. Der Klickfilter ist derselbe Wert wie in Befehl `15`, beide müssen übereinstimmen. (VOLE)

| Belegung | Typ, Wert, Zusatz | Beleg |
|---|---|---|
| Linksklick, Rechtsklick, Mitte | `00 01`, `00 02`, `00 04` | AUF |
| Zurück, Vor | `00 08`, `00 10` | AUF |
| Rad hoch, Rad runter | `01 01`, `01 FF` | AUF |
| Tastaturtaste | `02`, Zusatztasten (1 Strg, 2 Shift, 4 Alt, 8 Win), Tastencode | AUF `27_…` (Shift+A = `02 02 04`), Zusatztasten EGG |
| Nächste DPI-Stufe | `09 F1` | AUF |
| Feste DPI | `0C`, X/Y getrennt, X, Y | VOLE, EGG |
| Play/Pause, weiter, zurück | `20 CD`, `20 B5`, `20 B6` | EXE |
| Stumm, lauter, leiser | `20 E2`, `20 E9`, `20 EA` | EXE, leiser auch AUF `28_…` |
| Browser, Explorer | `18 96 01`, `18 94 01` | EXE |
| Deaktiviert | `FF 00` | AUF `29_…` |

**Widerspruch geklärt:** VOLE nennt für Browser und Explorer den Typ `20`. In der EXE steht an der Stelle `18 96 01 00` (Dateiposition 78DB) und `18 94 01 00` (7A34). Es gilt `18`.

**Schutzregel für die App:** Mindestens eine Taste muss immer Linksklick sein. Sonst lässt sich der PC mit dieser Maus nicht mehr bedienen.

## 7. Meldungen der Maus

Auf der Schnittstelle `FF02`/`0001` meldet sich die Maus von selbst, 8 Byte pro Meldung:

| Meldung | Bedeutung | Beleg |
|---|---|---|
| `03 B4`, Prozent, Spannung (2 Byte) | Neuer Akkustand | AUF `09_…`, `42_…` |
| `03 B1 01` | Maus ist wach und verbunden | AUF `31_…` |
| `03 B1 F0` | Maus schläft oder ist weg | AUF `31_…`, `39_…` |
| `03 30 …` | unbekannt, kommt beim Verbinden | AUF `41_…` |

Die App muss den Akku darum nicht ständig abfragen.

## 8. An der Testmaus bestätigt

Gelesen am 20. Dezember 2026 über den Dongle, mit der eigenen App. Gesendet wurden nur `0F`, `0D`, `0E`, `B4` und `12`.

| Was | Ergebnis |
|---|---|
| Dongle-Firmware | 1.01 |
| Maus-Firmware | **1.03**. Die Aufnahmen (AUF) stammen von 1.07, EGG untersucht 1.03 |
| Modell | `3367:1984` |
| Akku | 95 % |
| Einstellungsblock | Zweimal gelesen, beide Male gleich. Aufbau passt zu Abschnitt 5, Position `02`, `07` und ab `70` sind `00` |
| Werte | 1 DPI-Stufe mit 1600, 1000 Hz, alle Tasten auf Standard, Klickfilter links und rechts 4, sonst 8 |

Die Werte wurden am 20. Dezember 2026 mit der Originalsoftware verglichen: alles gleich.

### Schreiben: Polling-Rate (`15`)

Getestet am 20. Dezember 2026 über den Dongle, Firmware 1.03, mit festem Ablauf (heute `examples/schreibtest.rs polling`). Vor jedem Schreiben entstand ein Backup.

| Schritt | Änderung im ganzen Block (1024 Byte) gegenüber dem Anfang |
|---|---|
| 1000 → 2000 Hz | nur Position `05`: `08` → `04` |
| 2000 → 1000 Hz | keine, Block wieder wie am Anfang |

Das Speichern in der App wurde danach am 20. Dezember 2026 von Hand getestet. Welche der übrigen Raten (4000 Hz, 1000 Hz mit Energiesparen, 125 Hz) dabei vorkamen, ist nicht festgehalten.

### Schreiben: DPI-Stufen (`14`)

Getestet am 20. Dezember 2026 über den Dongle, Firmware 1.03, mit `examples/schreibtest.rs dpi`.

| Schritt | Änderung im ganzen Block gegenüber dem Anfang |
|---|---|
| Stufe 1 von 1600 auf 800 | nur Position `24` bis `27` (X und Y) |
| Zurück auf 1600, 2 Stufen, Stufe 2 aktiv | nur Position `0D` und `0E` |
| Alles zurück nach Backup | keine, Block wieder wie am Anfang |

**«Beschäftigt» nach dem Schreiben.** Nach dem zweiten Schritt meldete die Maus beim Lesen rund drei Sekunden lang Status `03`. Die Werte waren richtig angekommen. Seither prüft die App in so einem Fall die Verbindung neu und fragt neu, höchstens dreimal. Das gilt nur fürs Lesen, ein Schreibbefehl wird nie wiederholt.

**Gerätesuche.** Die App fragt nur noch Windows, ob etwas ein- oder ausgesteckt wurde. Vorher las sie dafür alle zwei Sekunden die USB-Namen aller Eingabegeräte, auch die des Dongles, und konnte so einen laufenden Befehl stören.

Das Speichern der DPI in der App wurde danach am 20. Dezember 2026 von Hand getestet.

### Schreiben: Tasten (`16`)

Getestet am 20. Dezember 2026 über den Dongle, Firmware 1.03, mit `examples/schreibtest.rs tasten`.

| Schritt | Änderung im ganzen Block gegenüber dem Anfang |
|---|---|
| Hinten Shift+A, vorne leiser | nur Position `4C`–`4E` und `53`–`54` |
| Hinten Browser (`18 96 01`), vorne feste 800 DPI (`0C`) | nur Position `4C`–`4E` und `53`–`58` |
| Alles zurück nach Startwerten | keine, Block wieder wie am Anfang |

Bestätigt ist damit, dass die Maus die Werte annimmt und speichert. Das Speichern und die Wirkung der Tasten wurden danach am 20. Dezember 2026 in der App von Hand getestet. Welche Belegungen dabei vorkamen, ist nicht festgehalten.

- Die Nachrichten sind Byte für Byte gleich wie in den Aufnahmen AUF `26_…` bis `29_…`.
- Es gehen immer beide Pakete hinaus, mit rund einer Sekunde Abstand wie im Original.
- Der Klickfilter (7. Byte jeder Taste) wird aus dem gelesenen Block übernommen. Unbekannte Belegungen bleiben Byte für Byte erhalten.
- Linke Taste und DPI-Taste sind in der App fest. Ein Auftrag ohne Linksklick auf einer Taste wird abgelehnt.

### Schreiben: ganzes Profil und Backup zurückspielen

Getestet am 20. Dezember 2026 über den Dongle, Firmware 1.03, mit der echten App und ihrem Save-Knopf.

| Schritt | Änderung im ganzen Block gegenüber dem Anfang |
|---|---|
| Profil mit 800 DPI, 2000 Hz, vorne leiser | nur Position `05`, `24`–`27`, `53`–`54` |
| Backup der App importiert und gespeichert | keine, Block wieder wie am Anfang |

Die App sendet `14`, `16` und `15` nacheinander und legt vor jedem ein Backup an. Das erste davon ist der Stand vor dem Profil. Ein Wechsel dauert rund 8 Sekunden.

### Schreiben: alles unter «Advanced» (`14` und `15`)

Getestet am 20. Dezember 2026 über den Dongle, Firmware 1.03, mit `examples/schreibtest.rs rest` und `filter`.

| Schritt | Änderung im ganzen Block gegenüber dem Anfang |
|---|---|
| LED beim Anheben aus, Lift-Off 1.2 mm, Angle Snapping an, Ripple Control an, Winkel −5° | nur Position `01`, `08`–`0B` |
| Dazu Motion Sync an, Slam Click aus, maximale FPS an, Energiesparen 2 min, Tiefschlaf 5 min, alle Klickfilter 10 | zusätzlich nur `03`, `04`, `06`, `0C`, `3D`, `44`, `4B`, `52`, `59` |
| Dazu GX links Safe, rechts Speed, Energiesparen und Tiefschlaf aus | dieselben Positionen: `3D` = `F0`, `44` = `F1`, `04` = `82`, `03` = `85` |
| Alles zurück nach Startwerten | keine, Block wieder wie am Anfang |
| Klickfilter links 10, rechts 11, Mitte 12, zurück 13, vor 14 | nur `3D`, `44`, `4B`, `52`, `59`, jeder Wert an seiner Stelle |
| Klickfilter zurück nach Startwerten | keine, Block wieder wie am Anfang |

Bestätigt ist damit, dass die Maus die Werte annimmt und speichert. Das Speichern in der App wurde danach am 20. Dezember 2026 von Hand getestet. Welche Werte dabei vorkamen, ist nicht festgehalten.

- Kein neuer Befehl. Sensor und Licht (Lift-Off-Distanz, Winkel, Angle Snapping, Ripple Control, LED) stehen im Befehl `14`, alles andere im Befehl `15`.
- Verglichen mit den Aufnahmen AUF `05_…`, `06_…`, `08_…` bis `12_…`, `14_…`, `16_…`, `17_…`, `19_…`, `20_…`, `22_…`, `23_…` und `38_…`: gleiche Daten, Byte für Byte.
- Nicht in den Aufnahmen: die Klickfilter für rechts, Mitte, zurück und vor sowie GX an der rechten Taste. Die Reihenfolge stammt von VOLE und EGG und ist mit dem Test oben an der Maus bestätigt.
- Ändert jemand einen Klickfilter oder GX, setzt die App den Schalter `20` in Position `06` mit. Das Original erlaubt die Änderung nur so. An der Testmaus ist er schon an.
- Mit GX steht im Byte kein Klickfilter mehr. Nach dem Ausschalten von GX gilt 8, wenn kein anderer Wert gewählt ist.
- Beim Ausschalten von Energiesparen oder Tiefschlaf bleiben die Minuten gespeichert.
- Der Glasmodus bleibt, wie er ist. Ist er an, nimmt die App nur 1.0 und 2.0 mm an.

### Nur Angefasstes wird geändert

Die Oberfläche schickt nur Werte, die wirklich geändert wurden, auch bei einzelnen DPI-Stufen und Tasten. Alle anderen Bytes kommen aus dem Block, den die App direkt vor dem Schreiben liest. Ein veralteter Stand in der Oberfläche kann so keine andere Einstellung zurückstellen. Beim Anwenden eines Profils gehen dagegen alle Werte des Profils mit.

## 9. Noch offen

1. **Schreiben bestätigen.** Erledigt über den Dongle. Polling-Rate, DPI, Tasten und die Werte unter «Advanced» sind an der Maus bestätigt (Abschnitt 8). Alle vier sind in der App von Hand getestet. Ein Profil braucht keinen eigenen Befehl, es sendet `14`, `16` und `15` nacheinander. Auch das ist an der Maus bestätigt (Abschnitt 8). Die Profile sind danach von Hand getestet.
2. **Kabelverbindung.** Die Testmaus war nur über den Dongle verbunden. `3367:1984` ist noch nicht geprüft.
3. **Eigene Aufnahmen** gibt es noch keine. Ersatz ist der Vergleich mit der Originalsoftware (Abschnitt 8).
4. Bedeutung von Position `02`, `07` und `0F`–`22` im Einstellungsblock. Die App lässt sie unverändert.

## 10. Andere Modelle

Nichts in diesem Abschnitt ist mit dieser App an einer echten Maus getestet. Quellen sind VOLE und EGG.

| Modell | PID am Kabel | Stand in der App |
|---|---|---|
| OP1w 4k v2 | `1984` | lesen und schreiben |
| XM2w 4k v2 | `1982` | nur lesen. Gleicher Aufbau wie OP1w 4k v2 |
| OP1w 4k (erste Generation) | `1972` | nur lesen |
| XM2w 4k (erste Generation) | `1968` | nur lesen. Gleicher Aufbau wie OP1w 4k |
| OP1 8k, 8k Purple Frost, 8k v2 | `1964`, `1976`, `1978` | nicht unterstützt |
| XM2 8k, 8k v2 | `1966`, `1980` | nicht unterstützt |

Alle vier kabellosen Modelle benutzen den Dongle `1970`. Welche Maus dahinter steckt, sagt nur `0E`.

**Erste Generation, Unterschiede zu v2:**

- Lift-Off-Distanz: `01` = 1 mm, `02` = 2 mm, ohne Umrechnung. Bei v2 hiessen dieselben Bytes 0.8 und 0.9 mm.
- Polling nur 1000, 2000 und 4000 Hz. DPI 50 bis 26'000 in Schritten von 50.
- Kein Winkel, kein Glasmodus, keine maximale FPS. Die aktive DPI-Stufe lässt sich nicht per Befehl wechseln.
- Schalter `10` in Position `06` ist ein eigener Filter (Motion Jitter). Die App zeigt ihn noch nicht.
- Befehl `15` hat 10 statt 11 Byte.

**8k-Modelle** sind kabelgebunden, schreiben den ganzen Block mit einem anderen Befehl (`11`) und haben eine andere Reihenfolge der Seitentasten. Die App sendet ihnen nichts.

**Ein Modell freischalten:** Wer die Maus besitzt, vergleicht zuerst alle gelesenen Werte mit der Originalsoftware. Danach wird jeder Schreibbefehl einzeln getestet, mit Backup davor und Vergleich des ganzen Blocks danach, wie in Abschnitt 8. Erst dann wird `geprueft` in `MODELLE` gesetzt.
