//! Bytes der Maus lesen und verstehen. Jede Aussage ist in PROTOCOL.md belegt.
//! Schreiben geht nur über einen `Plan`. Für jede freigegebene Einstellung gibt es genau einen.

use serde::{Deserialize, Serialize};
use std::time::Duration;

pub const BEFEHL_LAENGE: usize = 64;
pub const BLOCK_LAENGE: usize = 1024;
/// Kopf vor den Daten, bei beiden Reports gleich.
pub const KOPF: usize = 16;
pub const PID_DONGLE: u16 = 0x1970;
pub const VID: u16 = 0x3367;

/// Eine Maus, die die App lesen kann. Alle vier benutzen denselben Dongle und dieselben Befehle.
#[derive(Serialize, Debug, PartialEq)]
pub struct Modell {
    #[serde(skip)]
    pub pid: u16,
    pub name: &'static str,
    /// Erste Generation: andere Skala bei der Abhebehöhe, weniger Funktionen (PROTOCOL.md, 10).
    pub v1: bool,
    /// Mit dieser App an einer echten Maus getestet. Nur dann darf sie schreiben.
    pub geprueft: bool,
}

pub const MODELLE: [Modell; 4] = [
    modell(0x1984, "OP1w 4k v2", false, true),
    modell(0x1982, "XM2w 4k v2", false, false),
    modell(0x1972, "OP1w 4k", true, false),
    modell(0x1968, "XM2w 4k", true, false),
];

const fn modell(pid: u16, name: &'static str, v1: bool, geprueft: bool) -> Modell {
    Modell {
        pid,
        name,
        v1,
        geprueft,
    }
}

/// Die freigegebenen Lesebefehle. Andere lassen sich nicht senden.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Lesebefehl {
    PruefeDongle,
    PruefeMaus,
    DongleInfo,
    MausInfo,
    Akku,
    Einstellungen,
}

impl Lesebefehl {
    pub fn bytes(self) -> [u8; BEFEHL_LAENGE] {
        let (befehl, ziel) = match self {
            Self::PruefeDongle => (0x0F, 0x01),
            Self::PruefeMaus => (0x0F, 0x0F),
            Self::DongleInfo => (0x0D, 0x00),
            Self::MausInfo => (0x0E, 0x00),
            Self::Akku => (0xB4, 0x00),
            Self::Einstellungen => (0x12, 0x00),
        };
        let mut b = [0; BEFEHL_LAENGE];
        b[..3].copy_from_slice(&[0xA1, befehl, ziel]);
        b
    }
}

const POLLING: [(u8, &str); 5] = [
    (0x02, "4000"),
    (0x04, "2000"),
    (0x08, "1000"),
    (0x80, "1000s"),
    (0x40, "125"),
];

/// Was die Oberfläche ändern will. Fehlende Werte bleiben, wie sie auf der Maus sind.
#[derive(Deserialize, Clone, Debug, Default)]
pub struct Aenderung {
    #[serde(flatten)]
    pub sensor: SensorAenderung,
    pub tasten: Option<TastenAenderung>,
    #[serde(flatten)]
    pub energie: EnergieAenderung,
}

/// Alles, was im Befehl `14` steht.
#[derive(Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SensorAenderung {
    pub stufen: Option<[Option<u16>; 4]>,
    pub anzahl: Option<u8>,
    pub aktiv: Option<u8>,
    /// Zehntelmillimeter
    pub lift_off: Option<u8>,
    pub angle_snapping: Option<bool>,
    pub ripple_control: Option<bool>,
    pub winkel: Option<i8>,
    pub led_anheben: Option<bool>,
}

/// Alles, was im Befehl `15` steht, ausser dem Glasmodus.
#[derive(Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EnergieAenderung {
    pub polling: Option<String>,
    pub motion_sync: Option<bool>,
    pub slamclick: Option<bool>,
    pub max_fps: Option<bool>,
    pub filter: Option<FilterAenderung>,
    pub gx_links: Option<String>,
    pub gx_rechts: Option<String>,
    pub energiesparen: Option<TimerAenderung>,
    pub tiefschlaf: Option<TimerAenderung>,
}

#[derive(Deserialize, Clone, Copy, Debug, Default, PartialEq)]
pub struct FilterAenderung {
    pub links: Option<u8>,
    pub rechts: Option<u8>,
    pub mitte: Option<u8>,
    pub zurueck: Option<u8>,
    pub vor: Option<u8>,
}

#[derive(Deserialize, Clone, Copy, Debug, Default, PartialEq)]
pub struct TimerAenderung {
    pub an: Option<bool>,
    pub minuten: Option<u8>,
}

/// Schreibbefehle, die zusammengehören, und der Block, der danach auf der Maus stehen muss.
#[derive(Debug)]
pub struct Plan {
    befehle: Vec<[u8; BEFEHL_LAENGE]>,
    erwartet: Vec<u8>,
    /// So lange braucht die Maus, bis sie antworten kann.
    pub pause: Duration,
    /// Steht die aktive DPI-Stufe im Befehl? Sonst zählt sie beim Vergleich nicht,
    /// weil sie sich per Taste an der Maus jederzeit ändern kann.
    mit_aktiver_stufe: bool,
}

impl Plan {
    pub fn energie(block: &[u8], neu: &EnergieAenderung) -> Result<Self, String> {
        let mut erwartet = block.to_vec();
        if let Some(wert) = &neu.polling {
            let (byte, _) = POLLING
                .iter()
                .find(|(_, name)| name == wert)
                .ok_or(format!("There is no polling rate {wert}"))?;
            erwartet[0x05] = *byte;
        }
        schalter(&mut erwartet[0x0C], 0xFF, neu.motion_sync);
        schalter(&mut erwartet[0x06], SLAMCLICK, neu.slamclick);
        schalter(&mut erwartet[0x06], MAX_FPS, neu.max_fps);
        stelle_timer("Power saving", &mut erwartet[0x04], neu.energiesparen)?;
        stelle_timer("Deep sleep", &mut erwartet[0x03], neu.tiefschlaf)?;
        let f = neu.filter.unwrap_or_default();
        let filter = [
            (f.links, neu.gx_links.as_deref()),
            (f.rechts, neu.gx_rechts.as_deref()),
            (f.mitte, None),
            (f.zurueck, None),
            (f.vor, None),
        ];
        for (n, (wert, gx)) in filter.into_iter().enumerate() {
            let alt = erwartet[0x3D + 7 * n];
            let (gx_alt, wert_alt) = klickfilter(alt)?;
            let byte = match gx.unwrap_or(gx_alt) {
                "aus" => bereich("Click filter", wert.unwrap_or(wert_alt), 0, 25)?,
                "safe" => GX_SAFE,
                "speed" => GX_SPEED,
                gx => return Err(format!("There is no GX mode {gx}")),
            };
            if byte != alt {
                erwartet[0x3D + 7 * n] = byte;
                // Die Originalsoftware ändert Klickfilter nur, wenn sie freigeschaltet sind.
                erwartet[0x06] |= FILTER_FREI;
            }
        }
        lies_einstellungen(&erwartet)?;
        Ok(Self {
            befehle: vec![energie_befehl(&erwartet)],
            erwartet,
            pause: Duration::from_millis(150),
            mit_aktiver_stufe: false,
        })
    }

    pub fn sensor(block: &[u8], neu: &SensorAenderung) -> Result<Self, String> {
        let mut erwartet = block.to_vec();
        if let Some(n) = neu.anzahl {
            erwartet[0x0E] = n;
            // Die letzte Stufe kann gerade aktiv sein, wenn sie wegfällt.
            erwartet[0x0D] = erwartet[0x0D].min(n.saturating_sub(1));
        }
        if let Some(n) = neu.aktiv {
            erwartet[0x0D] = n;
        }
        for (n, dpi) in neu.stufen.iter().flatten().enumerate() {
            let Some(dpi) = dpi else { continue };
            let o = 0x23 + 5 * n;
            let bytes = dpi.to_le_bytes();
            if erwartet[o + 1..o + 3] == bytes {
                continue;
            }
            pruefe_dpi(*dpi)?;
            erwartet[o + 1..o + 3].copy_from_slice(&bytes);
            // Sind X und Y in der Originalsoftware getrennt, bleibt Y unverändert.
            if erwartet[o] == 0 {
                erwartet[o + 3..o + 5].copy_from_slice(&bytes);
            }
        }
        if let Some(mm) = neu.lift_off {
            // Im Glasmodus gilt eine andere Skala, siehe `lies_einstellungen`.
            erwartet[0x09] = match (erwartet[0x6F], mm) {
                (0, 7..=17) => mm - 7,
                (1, 10 | 20) => mm / 10,
                _ => return Err(format!("Lift-off distance: value {mm} is not possible")),
            };
        }
        if let Some(grad) = neu.winkel {
            if grad == i8::MIN {
                return Err(format!("Sensor angle: value {grad} is not possible"));
            }
            erwartet[0x01] = grad as u8;
        }
        schalter(&mut erwartet[0x08], 0xFF, neu.led_anheben);
        schalter(&mut erwartet[0x0A], 0xFF, neu.angle_snapping);
        schalter(&mut erwartet[0x0B], 0xFF, neu.ripple_control);
        // Prüft auch Anzahl, aktive Stufe und alle benutzten Stufen.
        lies_einstellungen(&erwartet)?;
        Ok(Self {
            befehle: vec![sensor_befehl(&erwartet)],
            erwartet,
            pause: Duration::from_millis(880),
            mit_aktiver_stufe: true,
        })
    }

    pub fn tasten(block: &[u8], neu: &TastenAenderung) -> Result<Self, String> {
        let mut erwartet = block.to_vec();
        for (n, wunsch) in neu.liste().into_iter().enumerate() {
            let Some(wunsch) = wunsch else { continue };
            // Das siebte Byte ist der Klickfilter. Er gehört nicht zur Belegung und bleibt.
            let bytes = &mut erwartet[0x37 + 7 * n..0x3D + 7 * n];
            if belegung(bytes) == *wunsch {
                continue;
            }
            if n == TASTE_LINKS || n == TASTE_DPI {
                return Err("The left button and the DPI button cannot be changed".into());
            }
            bytes.copy_from_slice(&belegung_bytes(wunsch)?);
        }
        if !(0..8).any(|n| erwartet[0x37 + 7 * n..0x3D + 7 * n] == [0, 1, 0, 0, 0, 0]) {
            return Err("At least one button has to stay left click".into());
        }
        lies_einstellungen(&erwartet)?;
        Ok(Self {
            befehle: vec![tasten_befehl(&erwartet, 1), tasten_befehl(&erwartet, 2)],
            erwartet,
            // Zwischen den zwei Paketen lässt auch die Originalsoftware rund eine Sekunde.
            pause: Duration::from_millis(1000),
            mit_aktiver_stufe: false,
        })
    }

    pub fn befehle(&self) -> &[[u8; BEFEHL_LAENGE]] {
        &self.befehle
    }

    /// Positionen, die nicht wie geplant sind.
    pub fn abweichungen(&self, block: &[u8]) -> Vec<usize> {
        (0..BLOCK_LAENGE)
            .filter(|i| (self.mit_aktiver_stufe || *i != 0x0D) && self.erwartet[*i] != block[*i])
            .collect()
    }
}

/// Schalter in Position `06`
const SLAMCLICK: u8 = 0x01;
const FILTER_FREI: u8 = 0x20;
const MAX_FPS: u8 = 0x40;
const GX_SAFE: u8 = 0xF0;
const GX_SPEED: u8 = 0xF1;

/// Stellt einen Schalter. Ist er schon richtig, bleibt das Byte, wie es ist.
/// Maske `FF` heisst: Das ganze Byte ist der Schalter, `01` an und `00` aus.
fn schalter(byte: &mut u8, maske: u8, neu: Option<bool>) {
    match neu {
        Some(an) if an == (*byte & maske != 0) => {}
        Some(true) if maske == 0xFF => *byte = 1,
        Some(true) => *byte |= maske,
        Some(false) => *byte &= !maske,
        None => {}
    }
}

/// Minuten 1 bis 120. Bit 7 heisst aus, die Minuten bleiben dabei gespeichert.
fn stelle_timer(name: &str, byte: &mut u8, neu: Option<TimerAenderung>) -> Result<(), String> {
    let (alt, neu) = (timer(*byte), neu.unwrap_or_default());
    let ziel = Timer {
        an: neu.an.unwrap_or(alt.an),
        minuten: neu.minuten.unwrap_or(alt.minuten),
    };
    if ziel != alt {
        *byte = bereich(name, ziel.minuten, 1, 120)? | if ziel.an { 0 } else { 0x80 };
    }
    Ok(())
}

/// Befehl `14` (PROTOCOL.md, 6.1): 28 Byte, das erste ist immer 0.
fn sensor_befehl(b: &[u8]) -> [u8; BEFEHL_LAENGE] {
    let mut m = [0; BEFEHL_LAENGE];
    m[..4].copy_from_slice(&[0xA1, 0x14, 0x0F, 0x1C]);
    for (n, ort) in [0x08, 0x09, 0x0A, 0x0B, 0x01, 0x0E, 0x0D]
        .iter()
        .enumerate()
    {
        m[KOPF + 1 + n] = b[*ort];
    }
    m[KOPF + 8..KOPF + 28].copy_from_slice(&b[0x23..0x37]);
    m
}

const TASTE_LINKS: usize = 0;
const TASTE_DPI: usize = 5;

/// Befehl `16` (PROTOCOL.md, 6.3): Paket 1 enthält die ersten vier Tasten, Paket 2 den Rest.
fn tasten_befehl(b: &[u8], paket: u8) -> [u8; BEFEHL_LAENGE] {
    let mut m = [0; BEFEHL_LAENGE];
    m[..4].copy_from_slice(&[0xA1, 0x16, 0x0F, 0x1C]);
    m[6] = paket;
    let ort = 0x37 + 28 * (paket as usize - 1);
    m[KOPF..KOPF + 28].copy_from_slice(&b[ort..ort + 28]);
    m
}

/// Befehl `15` (PROTOCOL.md, 6.2): 11 Byte, obwohl die Länge 10 sagt. Alle Werte
/// ausser dem geänderten kommen unverändert aus dem eben gelesenen Block.
fn energie_befehl(b: &[u8]) -> [u8; BEFEHL_LAENGE] {
    let mut m = [0; BEFEHL_LAENGE];
    m[..4].copy_from_slice(&[0xA1, 0x15, 0x0F, 0x0A]);
    let daten = [
        0x0C, 0x05, 0x06, 0x04, 0x3D, 0x44, 0x4B, 0x52, 0x59, 0x03, 0x6F,
    ];
    for (n, ort) in daten.iter().enumerate() {
        m[KOPF + n] = b[*ort];
    }
    m
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Einstellungen {
    pub stufen: [u16; 4],
    pub anzahl: u8,
    pub aktiv: u8,
    pub polling: &'static str,
    pub tasten: Tasten,
    pub filter: Filter,
    pub gx_links: &'static str,
    pub gx_rechts: &'static str,
    pub slamclick: bool,
    /// Zehntelmillimeter
    pub lift_off: u8,
    pub motion_sync: bool,
    pub angle_snapping: bool,
    pub ripple_control: bool,
    pub winkel: i8,
    pub max_fps: bool,
    pub energiesparen: Timer,
    pub tiefschlaf: Timer,
    pub led_anheben: bool,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Tasten {
    pub links: String,
    pub rechts: String,
    pub mitte: String,
    pub zurueck: String,
    pub vor: String,
    pub dpi: String,
    pub rad_hoch: String,
    pub rad_runter: String,
}

/// Nur die Tasten, die sich ändern sollen. So kann ein veralteter Stand der
/// Oberfläche keine andere Taste zurückstellen.
#[derive(Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct TastenAenderung {
    pub links: Option<String>,
    pub rechts: Option<String>,
    pub mitte: Option<String>,
    pub zurueck: Option<String>,
    pub vor: Option<String>,
    pub dpi: Option<String>,
    pub rad_hoch: Option<String>,
    pub rad_runter: Option<String>,
}

impl TastenAenderung {
    /// Reihenfolge wie auf der Maus
    fn liste(&self) -> [&Option<String>; 8] {
        [
            &self.links,
            &self.rechts,
            &self.mitte,
            &self.zurueck,
            &self.vor,
            &self.dpi,
            &self.rad_hoch,
            &self.rad_runter,
        ]
    }
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Filter {
    pub links: u8,
    pub rechts: u8,
    pub mitte: u8,
    pub zurueck: u8,
    pub vor: u8,
}

#[derive(Serialize, Clone, Copy, Debug, PartialEq)]
pub struct Timer {
    pub an: bool,
    pub minuten: u8,
}

/// Übersetzt den Einstellungsblock der zweiten Generation.
pub fn lies_einstellungen(b: &[u8]) -> Result<Einstellungen, String> {
    lies_einstellungen_von(b, false)
}

/// Übersetzt den Einstellungsblock. Passt ein Wert nicht zum bekannten Aufbau,
/// gibt es einen Fehler statt einer falschen Anzeige.
pub fn lies_einstellungen_von(b: &[u8], v1: bool) -> Result<Einstellungen, String> {
    if b.len() < BLOCK_LAENGE {
        return Err(format!("The answer is too short ({} bytes)", b.len()));
    }
    let mut stufen = [0; 4];
    for (n, stufe) in stufen.iter_mut().enumerate() {
        let o = 0x23 + 5 * n;
        *stufe = u16::from_le_bytes([b[o + 1], b[o + 2]]);
    }
    let anzahl = bereich("Number of DPI stages", b[0x0E], 1, 4)?;
    let aktiv = bereich("Active DPI stage", b[0x0D], 0, anzahl - 1)?;
    if let Some(s) = stufen[..anzahl as usize]
        .iter()
        .find(|s| !(10..=30_000).contains(*s))
    {
        return Err(format!("DPI value {s} is not possible"));
    }
    let taste = |n: usize| -> &[u8] { &b[0x37 + 7 * n..0x3E + 7 * n] };
    let (gx_links, links) = klickfilter(taste(0)[6])?;
    let (gx_rechts, rechts) = klickfilter(taste(1)[6])?;
    let filter = |n: usize| bereich("Click filter", taste(n)[6], 0, 25);
    Ok(Einstellungen {
        stufen,
        anzahl,
        aktiv,
        polling: POLLING
            .iter()
            .find(|(byte, _)| *byte == b[0x05])
            .map(|(_, name)| *name)
            .ok_or(format!("Unknown polling value {:02X}", b[0x05]))?,
        tasten: Tasten {
            links: belegung(taste(0)),
            rechts: belegung(taste(1)),
            mitte: belegung(taste(2)),
            zurueck: belegung(taste(3)),
            vor: belegung(taste(4)),
            dpi: belegung(taste(5)),
            rad_hoch: belegung(taste(6)),
            rad_runter: belegung(taste(7)),
        },
        filter: Filter {
            links,
            rechts,
            mitte: filter(2)?,
            zurueck: filter(3)?,
            vor: filter(4)?,
        },
        gx_links,
        gx_rechts,
        slamclick: b[0x06] & SLAMCLICK != 0,
        max_fps: b[0x06] & MAX_FPS != 0,
        // Im Glasmodus und bei der ersten Generation gilt: 01 = 1.0 mm, 02 = 2.0 mm.
        lift_off: match (v1 || b[0x6F] == 1, b[0x09]) {
            (true, n @ 1..=2) => n * 10,
            (false, n @ 0..=0x0A) if b[0x6F] == 0 => n + 7,
            (_, n) => return Err(format!("Unknown lift-off value {n:02X}")),
        },
        motion_sync: b[0x0C] != 0,
        angle_snapping: b[0x0A] != 0,
        ripple_control: b[0x0B] != 0,
        winkel: b[0x01] as i8,
        energiesparen: timer(b[0x04]),
        tiefschlaf: timer(b[0x03]),
        led_anheben: b[0x08] != 0,
    })
}

fn bereich(name: &str, wert: u8, von: u8, bis: u8) -> Result<u8, String> {
    if (von..=bis).contains(&wert) {
        Ok(wert)
    } else {
        Err(format!("{name}: value {wert} is not possible"))
    }
}

fn timer(b: u8) -> Timer {
    Timer {
        an: b & 0x80 == 0,
        minuten: b & 0x7F,
    }
}

/// GX-Modus und Klickfilter teilen sich ein Byte. Mit GX gilt der Standard 8 als Platzhalter.
fn klickfilter(b: u8) -> Result<(&'static str, u8), String> {
    match b {
        GX_SAFE => Ok(("safe", 8)),
        GX_SPEED => Ok(("speed", 8)),
        _ => Ok(("aus", bereich("Click filter", b, 0, 25)?)),
    }
}

/// Feste Belegungen: Typ, Wert, Zusatz (PROTOCOL.md, 6.3). Die restlichen Bytes sind 0.
const BELEGUNGEN: [(&str, [u8; 3]); 17] = [
    ("maus:links", [0x00, 0x01, 0]),
    ("maus:rechts", [0x00, 0x02, 0]),
    ("maus:mitte", [0x00, 0x04, 0]),
    ("maus:zurueck", [0x00, 0x08, 0]),
    ("maus:vor", [0x00, 0x10, 0]),
    ("maus:radHoch", [0x01, 0x01, 0]),
    ("maus:radRunter", [0x01, 0xFF, 0]),
    ("dpi:weiter", [0x09, 0xF1, 0]),
    ("media:play", [0x20, 0xCD, 0]),
    ("media:weiter", [0x20, 0xB5, 0]),
    ("media:zurueck", [0x20, 0xB6, 0]),
    ("media:stumm", [0x20, 0xE2, 0]),
    ("media:lauter", [0x20, 0xE9, 0]),
    ("media:leiser", [0x20, 0xEA, 0]),
    ("media:browser", [0x18, 0x96, 0x01]),
    ("media:explorer", [0x18, 0x94, 0x01]),
    ("aus", [0xFF, 0x00, 0]),
];

fn belegung(t: &[u8]) -> String {
    let rest_leer = t[3..6] == [0, 0, 0];
    if let Some((name, _)) = BELEGUNGEN.iter().find(|(_, b)| rest_leer && t[..3] == *b) {
        return (*name).into();
    }
    match t[0] {
        0x02 if rest_leer => format!("key:{}:{}", t[1], t[2]),
        0x0C => format!("dpi:fest:{}", u16::from_le_bytes([t[2], t[3]])),
        _ => {
            let hex: Vec<_> = t[..6].iter().map(|b| format!("{b:02X}")).collect();
            format!("unbekannt:{}", hex.join(" "))
        }
    }
}

/// Gegenstück zu `belegung`. Was die App nicht kennt, schreibt sie nicht.
fn belegung_bytes(name: &str) -> Result<[u8; 6], String> {
    if let Some((_, [a, b, c])) = BELEGUNGEN.iter().find(|(n, _)| *n == name) {
        return Ok([*a, *b, *c, 0, 0, 0]);
    }
    let unmoeglich = || format!("Button function {name} is not possible");
    if let Some((zusatz, code)) = name.strip_prefix("key:").and_then(|r| r.split_once(':')) {
        let zusatz: u8 = zusatz.parse().map_err(|_| unmoeglich())?;
        let code: u8 = code.parse().map_err(|_| unmoeglich())?;
        // Strg, Shift, Alt, Win und die Tasten von A bis F24
        if zusatz <= 0x0F && (0x04..=0x73).contains(&code) {
            return Ok([0x02, zusatz, code, 0, 0, 0]);
        }
    }
    if let Some(dpi) = name.strip_prefix("dpi:fest:") {
        let dpi: u16 = dpi.parse().map_err(|_| unmoeglich())?;
        pruefe_dpi(dpi)?;
        let [lo, hi] = dpi.to_le_bytes();
        return Ok([0x0C, 0, lo, hi, lo, hi]);
    }
    Err(unmoeglich())
}

/// Bis 10'000 in Zehnerschritten, darüber in Fünfzigerschritten.
fn pruefe_dpi(dpi: u16) -> Result<(), String> {
    let schritt = if dpi <= 10_000 { 10 } else { 50 };
    if (10..=30_000).contains(&dpi) && dpi.is_multiple_of(schritt) {
        Ok(())
    } else {
        Err(format!("DPI value {dpi} is not possible"))
    }
}

/// Die Version steht hexadezimal da: `01 10` heisst 1.10.
pub fn version(b: &[u8]) -> String {
    format!("{:x}.{:02x}", b[0], b[1])
}

/// Was die Maus von selbst meldet (Schnittstelle FF02/0001).
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(tag = "art", rename_all = "camelCase")]
pub enum Meldung {
    /// Dongle oder Kabel ein- oder ausgesteckt
    Geraet,
    Wach,
    Schlaf,
    Akku {
        prozent: u8,
    },
}

pub fn lies_meldung(b: &[u8]) -> Option<Meldung> {
    match b {
        [0x03, 0xB1, 0x01, ..] => Some(Meldung::Wach),
        [0x03, 0xB1, 0xF0, ..] => Some(Meldung::Schlaf),
        [0x03, 0xB4, prozent @ 0..=100, ..] => Some(Meldung::Akku { prozent: *prozent }),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Block nach der Tabelle in PROTOCOL.md, Abschnitt 5.
    fn block() -> Vec<u8> {
        let mut b = vec![0; BLOCK_LAENGE];
        b[..0x0F].copy_from_slice(&[0, 0xF6, 0, 0x83, 1, 8, 0x41, 0, 1, 3, 0, 1, 1, 1, 4]);
        for (n, dpi) in [400u16, 800, 1600, 30_000].iter().enumerate() {
            let [lo, hi] = dpi.to_le_bytes();
            b[0x23 + 5 * n..0x28 + 5 * n].copy_from_slice(&[0, lo, hi, lo, hi]);
        }
        let tasten: [[u8; 7]; 8] = [
            [0, 1, 0, 0, 0, 0, 4],
            [0, 2, 0, 0, 0, 0, 0xF1],
            [0, 4, 0, 0, 0, 0, 8],
            [2, 2, 4, 0, 0, 0, 9],
            [0x0C, 0, 0x90, 1, 0x90, 1, 10],
            [9, 0xF1, 0, 0, 0, 0, 0],
            [0x20, 0xEA, 0, 0, 0, 0, 0],
            [0x18, 0x96, 1, 0, 0, 0, 0],
        ];
        for (n, t) in tasten.iter().enumerate() {
            b[0x37 + 7 * n..0x3E + 7 * n].copy_from_slice(t);
        }
        b
    }

    fn rate(b: &[u8], wert: &str) -> Result<Plan, String> {
        let neu = EnergieAenderung {
            polling: Some(wert.into()),
            ..Default::default()
        };
        Plan::energie(b, &neu)
    }

    fn aus_hex(h: &str) -> Vec<u8> {
        (0..h.len() / 2)
            .map(|i| u8::from_str_radix(&h[2 * i..2 * i + 2], 16).unwrap())
            .collect()
    }

    fn aenderung(json: &str) -> Aenderung {
        serde_json::from_str(json).unwrap()
    }

    /// Aufnahmen aus vole/re/captures: Stand davor, Änderung, gesendete Daten.
    #[test]
    fn sensor_befehl_gleicht_der_originalsoftware() {
        const REST: &str = "00900190010020032003004006400600800c800c";
        for (aufnahme, vorher, neu, nachher) in [
            (
                "05",
                "0001040000000400",
                r#"{"ledAnheben":false}"#,
                "0000040000000400",
            ),
            (
                "05_LOD",
                "0001030000000400",
                r#"{"liftOff":11}"#,
                "0001040000000400",
            ),
            (
                "06",
                "0001040000000400",
                r#"{"angleSnapping":true}"#,
                "0001040100000400",
            ),
            (
                "19",
                "0001030000000400",
                r#"{"winkel":10}"#,
                "00010300000a0400",
            ),
            (
                "20",
                "00010300000a0400",
                r#"{"winkel":-10}"#,
                "0001030000f60400",
            ),
            (
                "22",
                "0001030000f60400",
                r#"{"liftOff":15}"#,
                "0001080000f60400",
            ),
            (
                "23",
                "0001080000f60400",
                r#"{"rippleControl":true}"#,
                "0001080001f60400",
            ),
        ] {
            let (mut b, v) = (block(), aus_hex(vorher));
            for (n, ort) in [0x08, 0x09, 0x0A, 0x0B, 0x01, 0x0E, 0x0D]
                .iter()
                .enumerate()
            {
                b[*ort] = v[1 + n];
            }
            b[0x23..0x37].copy_from_slice(&aus_hex(REST));
            let a = aenderung(neu);
            assert_eq!(a.energie, Default::default());
            let plan = Plan::sensor(&b, &a.sensor).unwrap();
            let m = plan.befehle()[0];
            assert_eq!(
                m[..KOPF],
                [0xA1, 0x14, 0x0F, 0x1C, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
            );
            assert_eq!(
                m[KOPF..KOPF + 28],
                aus_hex(&format!("{nachher}{REST}")),
                "{aufnahme}"
            );
            assert!(m[KOPF + 28..].iter().all(|x| *x == 0));
            assert_eq!(plan.abweichungen(&b).len(), 1, "{aufnahme}");
        }
    }

    #[test]
    fn energie_befehl_gleicht_der_originalsoftware() {
        for (aufnahme, vorher, neu, nachher) in [
            (
                "08",
                "0004010108080808080300",
                r#"{"slamclick":false}"#,
                "0004000108080808080300",
            ),
            (
                "09",
                "0008010108080808080300",
                r#"{"energiesparen":{"an":false}}"#,
                "0008018108080808080300",
            ),
            (
                "10",
                "0008018108080808080300",
                r#"{"energiesparen":{"an":true}}"#,
                "0008010108080808080300",
            ),
            (
                "11",
                "0008010108080808080300",
                r#"{"energiesparen":{"minuten":2}}"#,
                "0008010208080808080300",
            ),
            (
                "12",
                "0008010108080808080300",
                r#"{"tiefschlaf":{"an":false}}"#,
                "0008010108080808088300",
            ),
            (
                "14",
                "0008210108080808080300",
                r#"{"filter":{"links":7}}"#,
                "0008210107080808080300",
            ),
            (
                "16",
                "0008210108080808080300",
                r#"{"gxLinks":"speed"}"#,
                "00082101f1080808080300",
            ),
            (
                "17",
                "00082101f1080808080300",
                r#"{"gxLinks":"safe"}"#,
                "00082101f0080808080300",
            ),
            (
                "17_Motion",
                "0008210108080808080300",
                r#"{"motionSync":true}"#,
                "0108210108080808080300",
            ),
            (
                "38",
                "0008010108080808080300",
                r#"{"maxFps":true}"#,
                "0008410108080808080300",
            ),
            // Nicht aufgenommen: alle Filter, GX aus mit neuem Wert, Freischalten in einem Schritt.
            (
                "a",
                "0008010108080808080300",
                r#"{"filter":{"rechts":1,"mitte":2,"zurueck":3,"vor":25}}"#,
                "0008210108010203190300",
            ),
            (
                "b",
                "00082101f1f00808080300",
                r#"{"gxLinks":"aus","filter":{"links":4}}"#,
                "0008210104f00808080300",
            ),
            (
                "c",
                "00082101f1f00808080300",
                r#"{"gxRechts":"aus"}"#,
                "00082101f1080808080300",
            ),
        ] {
            let orte = [
                0x0C, 0x05, 0x06, 0x04, 0x3D, 0x44, 0x4B, 0x52, 0x59, 0x03, 0x6F,
            ];
            let (mut b, v) = (block(), aus_hex(vorher));
            for (n, ort) in orte.iter().enumerate() {
                b[*ort] = v[n];
            }
            let a = aenderung(neu);
            assert_eq!(a.sensor, Default::default());
            let plan = Plan::energie(&b, &a.energie).unwrap();
            let m = plan.befehle()[0];
            assert_eq!(
                m[..KOPF],
                [0xA1, 0x15, 0x0F, 0x0A, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
            );
            assert_eq!(m[KOPF..KOPF + 11], aus_hex(nachher), "{aufnahme}");
            assert!(m[KOPF + 11..].iter().all(|x| *x == 0));
            assert!(
                plan.abweichungen(&b).iter().all(|i| orte.contains(i)),
                "{aufnahme}"
            );
        }
    }

    #[test]
    fn unmoegliche_werte_ergeben_keinen_plan() {
        for neu in [
            r#"{"liftOff":6}"#,
            r#"{"liftOff":18}"#,
            r#"{"winkel":-128}"#,
            r#"{"filter":{"vor":26}}"#,
            r#"{"filter":{"links":240}}"#,
            r#"{"gxRechts":"turbo"}"#,
            r#"{"energiesparen":{"minuten":0}}"#,
            r#"{"tiefschlaf":{"minuten":121}}"#,
            r#"{"tiefschlaf":{"an":false,"minuten":200}}"#,
        ] {
            let a = aenderung(neu);
            let r =
                Plan::sensor(&block(), &a.sensor).and_then(|_| Plan::energie(&block(), &a.energie));
            assert!(r.is_err(), "{neu}");
        }
        for falsch in [
            r#"{"winkel":200}"#,
            r#"{"slamclick":1}"#,
            r#"{"filter":{"vor":-1}}"#,
        ] {
            assert!(
                serde_json::from_str::<Aenderung>(falsch).is_err(),
                "{falsch}"
            );
        }
        // Im Glasmodus gibt es nur 1.0 und 2.0 mm.
        let mut glas = block();
        (glas[0x6F], glas[0x09]) = (1, 1);
        let lod = |mm| {
            Plan::sensor(
                &glas,
                &SensorAenderung {
                    lift_off: Some(mm),
                    ..Default::default()
                },
            )
        };
        assert_eq!(lod(20).unwrap().abweichungen(&glas), [0x09]);
        assert!(lod(15).is_err());
    }

    #[test]
    fn befehle_sind_genau_die_freigegebenen() {
        use Lesebefehl::*;
        let soll = [
            (PruefeDongle, [0xA1, 0x0F, 0x01]),
            (PruefeMaus, [0xA1, 0x0F, 0x0F]),
            (DongleInfo, [0xA1, 0x0D, 0]),
            (MausInfo, [0xA1, 0x0E, 0]),
            (Akku, [0xA1, 0xB4, 0]),
            (Einstellungen, [0xA1, 0x12, 0]),
        ];
        for (befehl, kopf) in soll {
            let b = befehl.bytes();
            assert_eq!(b[..3], kopf);
            assert!(b[3..].iter().all(|x| *x == 0));
        }
    }

    #[test]
    fn liest_alle_werte() {
        let e = lies_einstellungen(&block()).unwrap();
        assert_eq!(
            (e.stufen, e.anzahl, e.aktiv, e.polling),
            ([400, 800, 1600, 30_000], 4, 1, "1000")
        );
        assert_eq!(
            (e.winkel, e.lift_off, e.slamclick, e.max_fps),
            (-10, 10, true, true)
        );
        assert_eq!(
            (
                e.motion_sync,
                e.angle_snapping,
                e.ripple_control,
                e.led_anheben
            ),
            (true, false, true, true)
        );
        assert_eq!(
            e.tiefschlaf,
            Timer {
                an: false,
                minuten: 3
            }
        );
        assert_eq!(
            e.energiesparen,
            Timer {
                an: true,
                minuten: 1
            }
        );
        assert_eq!((e.gx_links, e.gx_rechts), ("aus", "speed"));
        assert_eq!(
            e.filter,
            Filter {
                links: 4,
                rechts: 8,
                mitte: 8,
                zurueck: 9,
                vor: 10
            }
        );
        let t = &e.tasten;
        assert_eq!(
            [&t.links, &t.rechts, &t.mitte],
            ["maus:links", "maus:rechts", "maus:mitte"]
        );
        assert_eq!(
            [&t.zurueck, &t.vor, &t.dpi],
            ["key:2:4", "dpi:fest:400", "dpi:weiter"]
        );
        assert_eq!(
            [&t.rad_hoch, &t.rad_runter],
            ["media:leiser", "media:browser"]
        );
    }

    /// Nachrichten, die die Originalsoftware gesendet hat (Aufnahmen aus vole/re/captures).
    #[test]
    fn polling_befehl_gleicht_der_originalsoftware() {
        let mut b = block();
        (b[0x03], b[0x04], b[0x05], b[0x06], b[0x0C]) = (3, 1, 8, 1, 0);
        b[0x09] = 1; // in beiden Skalen gültig
        for n in 0..5 {
            b[0x3D + 7 * n] = 8;
        }
        let faelle = [
            ("2000", 0x01, 0, "0004010108080808080300"),  // 07
            ("4000", 0x21, 0, "0002210108080808080300"),  // 25
            ("1000s", 0x01, 0, "0080010108080808080300"), // 37
            ("125", 0x01, 0, "0040010108080808080300"),   // 40
            ("4000", 0x01, 1, "0002010108080808080301"),  // 35
        ];
        for (wert, schalter, glas, daten) in faelle {
            (b[0x06], b[0x6F]) = (schalter, glas);
            let plan = rate(&b, wert).unwrap();
            let hex: String = plan.befehle()[0]
                .iter()
                .map(|x| format!("{x:02x}"))
                .collect();
            let soll = format!("a1150f0a{}{daten}{}", "0".repeat(24), "0".repeat(74));
            assert_eq!(hex, soll, "{wert}");
        }
    }

    #[test]
    fn plan_aendert_nur_das_polling_byte() {
        let b = block();
        let plan = rate(&b, "125").unwrap();
        assert_eq!(plan.abweichungen(&b), [0x05]);
        let mut danach = b.clone();
        danach[0x05] = 0x40;
        assert!(plan.abweichungen(&danach).is_empty());
        danach[0x0D] = 2; // DPI-Taste an der Maus gedrückt
        assert!(plan.abweichungen(&danach).is_empty());
        danach[0x03] = 0;
        assert_eq!(plan.abweichungen(&danach), [0x03]);
        assert!(rate(&b, "8000").is_err());
    }

    /// Aufnahmen aus vole/re/captures: Stand vor der Änderung und gesendete Nachricht.
    #[test]
    fn dpi_befehl_gleicht_der_originalsoftware() {
        const REST: &str = "004006400600800c800c";
        let faelle = [
            // Aufnahme, (LED, LOD, Ripple, Winkel), Stufen 1 und 2, Anzahl, aktiv | Änderung | Daten
            (
                "01",
                (1, 4, 0, 0),
                [400, 800],
                (4, 1),
                SensorAenderung {
                    stufen: Some([1000, 800, 1600, 3200].map(Some)),
                    ..Default::default()
                },
                "000104000000040100e803e80300200320 03",
            ),
            (
                "02",
                (1, 4, 0, 0),
                [1000, 800],
                (4, 1),
                SensorAenderung {
                    stufen: Some([1000, 1000, 1600, 3200].map(Some)),
                    ..Default::default()
                },
                "000104000000040100e803e80300e803e803",
            ),
            (
                "04",
                (1, 4, 0, 0),
                [1000, 1000],
                (4, 1),
                SensorAenderung {
                    aktiv: Some(0),
                    ..Default::default()
                },
                "000104000000040000e803e80300e803e803",
            ),
            (
                "24",
                (1, 8, 1, 0xF6),
                [400, 800],
                (4, 0),
                SensorAenderung {
                    anzahl: Some(2),
                    ..Default::default()
                },
                "0001080001f6020000900190010020032003",
            ),
            (
                "33",
                (1, 3, 0, 0),
                [400, 800],
                (4, 1),
                SensorAenderung {
                    aktiv: Some(2),
                    ..Default::default()
                },
                "000103000000040200900190010020032003",
            ),
            (
                "34",
                (1, 3, 0, 0),
                [400, 800],
                (4, 2),
                SensorAenderung {
                    aktiv: Some(3),
                    ..Default::default()
                },
                "000103000000040300900190010020032003",
            ),
        ];
        for (name, (led, lod, ripple, winkel), stufen, (anzahl, aktiv), neu, daten) in faelle {
            let mut b = block();
            (b[0x08], b[0x09], b[0x0A], b[0x0B]) = (led, lod, 0, ripple);
            (b[0x01], b[0x0E], b[0x0D]) = (winkel, anzahl, aktiv);
            for (n, dpi) in [stufen[0], stufen[1], 1600u16, 3200].iter().enumerate() {
                let [lo, hi] = dpi.to_le_bytes();
                b[0x23 + 5 * n..0x28 + 5 * n].copy_from_slice(&[0, lo, hi, lo, hi]);
            }
            let plan = Plan::sensor(&b, &neu).unwrap();
            let hex: String = plan.befehle()[0]
                .iter()
                .map(|x| format!("{x:02x}"))
                .collect();
            let daten = daten.replace(' ', "");
            let soll = format!("a1140f1c{}{daten}{REST}{}", "0".repeat(24), "0".repeat(40));
            assert_eq!(hex, soll, "Aufnahme {name}");
        }
    }

    #[test]
    fn dpi_plan_aendert_nur_das_gewuenschte() {
        let b = block();
        let stufen = |s: [u16; 4]| SensorAenderung {
            stufen: Some(s.map(Some)),
            ..Default::default()
        };
        // Gleiche Werte: nichts zu tun.
        let plan = Plan::sensor(&b, &stufen([400, 800, 1600, 30_000])).unwrap();
        assert!(plan.abweichungen(&b).is_empty());
        let plan = Plan::sensor(&b, &stufen([400, 1000, 1600, 30_000])).unwrap();
        assert_eq!(plan.abweichungen(&b), [0x29, 0x2B]); // 0320 -> 03E8
                                                         // Hier gehört die aktive Stufe zum Befehl und wird mitgeprüft.
        let plan = Plan::sensor(
            &b,
            &SensorAenderung {
                aktiv: Some(3),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(plan.abweichungen(&b), [0x0D]);
        // Getrennte Y-Werte bleiben stehen.
        let mut xy = b.clone();
        xy[0x23..0x28].copy_from_slice(&[1, 0x90, 1, 0x58, 2]);
        let plan = Plan::sensor(&xy, &stufen([800, 800, 1600, 30_000])).unwrap();
        assert_eq!(plan.erwartet[0x23..0x28], [1, 0x20, 3, 0x58, 2]);
    }

    #[test]
    fn unmoegliche_dpi_ergeben_keinen_plan() {
        let b = block();
        for s in [0, 9, 405, 10_010, 30_050] {
            let neu = SensorAenderung {
                stufen: Some([Some(s), None, None, None]),
                ..Default::default()
            };
            assert!(Plan::sensor(&b, &neu).is_err(), "{s}");
        }
        for (anzahl, aktiv) in [(0, 0), (5, 0), (2, 2), (4, 4)] {
            let neu = SensorAenderung {
                anzahl: Some(anzahl),
                aktiv: Some(aktiv),
                ..Default::default()
            };
            assert!(Plan::sensor(&b, &neu).is_err(), "{anzahl} {aktiv}");
        }
    }

    #[test]
    fn aenderung_aus_der_oberflaeche() {
        let a: Aenderung = serde_json::from_str(
            r#"{"stufen":[800,null,null,null],"anzahl":2,"tasten":{"radHoch":"aus"}}"#,
        )
        .unwrap();
        assert_eq!(
            (a.energie.polling, a.sensor.anzahl, a.sensor.aktiv),
            (None, Some(2), None)
        );
        assert_eq!(a.sensor.stufen, Some([Some(800), None, None, None]));
        let tasten = a.tasten.unwrap();
        assert_eq!(tasten.liste()[6].as_deref(), Some("aus"));
        assert_eq!(tasten.liste().iter().filter(|t| t.is_some()).count(), 1);
        // Auch ein ganzes Backup lässt sich als Änderung lesen.
        let e = lies_einstellungen(&block()).unwrap();
        let a: Aenderung = serde_json::from_value(serde_json::to_value(&e).unwrap()).unwrap();
        assert_eq!(a.energie.polling.as_deref(), Some("1000"));
        let plan = Plan::tasten(&block(), &a.tasten.unwrap()).unwrap();
        assert!(plan.abweichungen(&block()).is_empty());
        let plan = Plan::sensor(&block(), &a.sensor).unwrap();
        assert!(plan.abweichungen(&block()).is_empty());
        let plan = Plan::energie(&block(), &a.energie).unwrap();
        assert!(plan.abweichungen(&block()).is_empty());
    }

    /// Aufnahmen aus vole/re/captures. Der Ausgangsblock ist der Standard, Klickfilter 8.
    #[test]
    fn tasten_befehl_gleicht_der_originalsoftware() {
        const L: &str = "00010000000008";
        const RE: &str = "00020000000008";
        const M: &str = "00040000000008";
        const PAKET2: &str = "0010000000000809f10000000008" /* vor, DPI */;
        let mut b = block();
        for (n, name) in [
            "maus:links",
            "maus:rechts",
            "maus:mitte",
            "maus:zurueck",
            "maus:vor",
            "dpi:weiter",
            "maus:radHoch",
            "maus:radRunter",
        ]
        .iter()
        .enumerate()
        {
            b[0x37 + 7 * n..0x3D + 7 * n].copy_from_slice(&belegung_bytes(name).unwrap());
            b[0x3D + 7 * n] = 8;
        }
        let hoch = "01010000000008";
        let runter = "01ff0000000008";
        let faelle = [
            (
                "26",
                "maus:links",
                "maus:radRunter",
                "00010000000008",
                runter,
            ),
            ("27", "key:2:4", "maus:radRunter", "02020400000008", runter),
            (
                "28",
                "key:2:4",
                "media:leiser",
                "02020400000008",
                "20ea0000000008",
            ),
            ("29", "key:2:4", "aus", "02020400000008", "ff000000000008"),
        ];
        for (aufnahme, zurueck, rad, b3, b7) in faelle {
            let neu = TastenAenderung {
                zurueck: Some(zurueck.into()),
                rad_runter: Some(rad.into()),
                ..Default::default()
            };
            let plan = Plan::tasten(&b, &neu).unwrap();
            let hex: Vec<String> = plan
                .befehle()
                .iter()
                .map(|m| m.iter().map(|x| format!("{x:02x}")).collect())
                .collect();
            let soll = |paket: &str, daten: String| {
                format!(
                    "a1160f1c0000{paket}{}{daten}{}",
                    "0".repeat(18),
                    "0".repeat(40)
                )
            };
            assert_eq!(hex.len(), 2);
            assert_eq!(hex[0], soll("01", format!("{L}{RE}{M}{b3}")), "{aufnahme}");
            assert_eq!(
                hex[1],
                soll("02", format!("{PAKET2}{hoch}{b7}")),
                "{aufnahme}"
            );
        }
    }

    #[test]
    fn belegungen_gehen_hin_und_zurueck() {
        let mut alle: Vec<String> = BELEGUNGEN.iter().map(|(n, _)| (*n).into()).collect();
        alle.extend(["key:0:4", "key:15:115", "dpi:fest:10", "dpi:fest:30000"].map(String::from));
        for name in alle {
            assert_eq!(belegung(&belegung_bytes(&name).unwrap()), name);
        }
        for falsch in [
            "",
            "key:0:3",
            "key:16:4",
            "key:0:116",
            "key:4",
            "key:a:4",
            "dpi:fest:405",
            "dpi:fest:0",
            "dpi:fest:99999",
            "unbekannt:55 01 02 03 04 05",
            "media:x",
        ] {
            assert!(belegung_bytes(falsch).is_err(), "{falsch}");
        }
    }

    #[test]
    fn tasten_plan_schuetzt_linksklick_und_unbekanntes() {
        let mut b = block();
        // Feste DPI mit getrenntem Y und eine unbekannte Belegung bleiben Byte für Byte.
        b[0x53..0x59].copy_from_slice(&[0x0C, 1, 0x58, 2, 0x90, 1]);
        b[0x61..0x67].copy_from_slice(&[0x55, 1, 2, 3, 4, 5]);
        let alt = serde_json::to_value(lies_einstellungen(&b).unwrap().tasten).unwrap();
        let alt: TastenAenderung = serde_json::from_value(alt).unwrap();
        let plan = Plan::tasten(&b, &alt).unwrap();
        assert!(plan.abweichungen(&b).is_empty());
        let neu = TastenAenderung {
            mitte: Some("media:play".into()),
            ..alt.clone()
        };
        let plan = Plan::tasten(&b, &neu).unwrap();
        assert_eq!(plan.abweichungen(&b), [0x45, 0x46]);
        for neu in [
            TastenAenderung {
                links: Some("aus".into()),
                ..Default::default()
            },
            TastenAenderung {
                dpi: Some("aus".into()),
                ..Default::default()
            },
            TastenAenderung {
                mitte: Some("unbekannt:01 02 03 04 05 06".into()),
                ..Default::default()
            },
        ] {
            assert!(Plan::tasten(&b, &neu).is_err());
        }
        // Linkshänder: Der einzige Linksklick liegt rechts und darf nicht verschwinden.
        (b[0x38], b[0x3F]) = (2, 1);
        let neu = TastenAenderung {
            rechts: Some("aus".into()),
            ..Default::default()
        };
        assert!(Plan::tasten(&b, &neu).is_err());
    }

    #[test]
    fn unmoegliche_werte_sind_fehler() {
        for (ort, wert) in [
            (0x05, 0x33),
            (0x0E, 0),
            (0x0E, 5),
            (0x0D, 4),
            (0x09, 0x0B),
            (0x34, 0x76),
            (0x3D, 99),
        ] {
            let mut b = block();
            b[ort] = wert;
            assert!(lies_einstellungen(&b).is_err(), "Position {ort:02X}");
        }
        assert!(lies_einstellungen(&[0; 64]).is_err());
    }

    #[test]
    fn erste_generation_hat_eine_andere_abhebehoehe() {
        let mut b = block();
        for (byte, mm) in [(1, 10), (2, 20)] {
            b[0x09] = byte;
            assert_eq!(lies_einstellungen_von(&b, true).unwrap().lift_off, mm);
            assert_eq!(lies_einstellungen(&b).unwrap().lift_off, byte + 7);
        }
        for byte in [0, 3] {
            b[0x09] = byte;
            assert!(lies_einstellungen_von(&b, true).is_err());
        }
    }

    #[test]
    fn schreiben_ist_nur_fuer_das_getestete_modell_frei() {
        let frei: Vec<_> = MODELLE
            .iter()
            .filter(|m| m.geprueft)
            .map(|m| m.pid)
            .collect();
        assert_eq!(frei, [0x1984]);
    }

    #[test]
    fn unbekannte_belegung_bleibt_sichtbar() {
        assert_eq!(
            belegung(&[0x55, 1, 2, 3, 4, 5, 8]),
            "unbekannt:55 01 02 03 04 05"
        );
    }

    #[test]
    fn version_und_meldungen() {
        assert_eq!(version(&[0x01, 0x07]), "1.07");
        assert_eq!(version(&[0x01, 0x10]), "1.10");
        assert_eq!(
            lies_meldung(&[3, 0xB4, 65, 0x33, 0x0F, 0, 0, 0]),
            Some(Meldung::Akku { prozent: 65 })
        );
        assert_eq!(lies_meldung(&[3, 0xB4, 200, 0, 0, 0, 0, 0]), None);
        assert_eq!(
            lies_meldung(&[3, 0xB1, 0xF0, 0, 0, 0, 0, 0]),
            Some(Meldung::Schlaf)
        );
        assert_eq!(lies_meldung(&[3, 0x30]), None);
    }
}
