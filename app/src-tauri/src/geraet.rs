//! Verbindung zur Maus über Windows-HID. Sendet nur `Lesebefehl`e und geprüfte `Plan`e.

use crate::protokoll::*;
use hidapi::HidApi;
use serde::Serialize;
use std::{
    ffi::c_void,
    fs,
    path::Path,
    ptr::null,
    sync::{Mutex, MutexGuard},
    thread::sleep,
    time::Duration,
};
use windows_sys::Win32::{
    Devices::DeviceAndDriverInstallation::{
        CM_Get_Device_Interface_ListW, CM_Get_Device_Interface_List_SizeW,
        CM_GET_DEVICE_INTERFACE_LIST_PRESENT, CR_SUCCESS,
    },
    Devices::HumanInterfaceDevice::{HidD_GetFeature, HidD_GetHidGuid, HidD_SetFeature},
    Foundation::{
        CloseHandle, GENERIC_READ, GENERIC_WRITE, HANDLE, INVALID_HANDLE_VALUE, SYSTEMTIME,
    },
    Storage::FileSystem::{CreateFileA, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING},
    System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
        TH32CS_SNAPPROCESS,
    },
    System::SystemInformation::GetLocalTime,
};

#[derive(Debug, PartialEq)]
enum Fehler {
    Schlaf,
    Beschaeftigt,
    Text(String),
}

impl Fehler {
    fn text(self) -> String {
        match self {
            Self::Schlaf => "The mouse is asleep. Move it and save again".into(),
            Self::Beschaeftigt => "The mouse is busy. Try again in a moment".into(),
            Self::Text(t) => t,
        }
    }
}

/// Meldet die Maus «beschäftigt», hilft nur eine neue Anfrage. Höchstens drei Runden.
/// Nur fürs Lesen: Ein Schreibbefehl darf nie wiederholt werden.
fn wiederhole<T>(mut lies: impl FnMut() -> Result<T, Fehler>) -> Result<T, Fehler> {
    for _ in 0..2 {
        match lies() {
            Err(Fehler::Beschaeftigt) => {}
            r => return r,
        }
    }
    lies()
}

/// Alles, was die Oberfläche über die Maus wissen muss.
#[derive(Serialize, Clone, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub struct Stand {
    /// funk, kabel, schlaf oder getrennt
    pub verbindung: &'static str,
    pub modell: Option<&'static Modell>,
    pub akku: Option<u8>,
    pub firmware_maus: Option<String>,
    pub firmware_dongle: Option<String>,
    pub einstellungen: Option<Einstellungen>,
    pub fehler: Option<String>,
    /// Einstellungsblock, wie ihn die Maus schickt. Geht nicht an die Oberfläche.
    #[serde(skip)]
    pub roh: Vec<u8>,
}

#[derive(Clone, PartialEq)]
struct Anschluss {
    kabel: bool,
    pfad: std::ffi::CString,
}

/// Liste nur der Geräte von Endgame Gear. Andere Eingabegeräte bleiben unberührt.
/// Nur mit gehaltener Sperre aufrufen: Die Suche liest auch die USB-Namen des Dongles.
fn liste() -> Result<HidApi, String> {
    HidApi::disable_device_discovery();
    let mut api = HidApi::new().map_err(|e| e.to_string())?;
    api.add_devices(VID, 0).map_err(|e| e.to_string())?;
    Ok(api)
}

/// Sucht die Schnittstelle für die Einstellungen. Das Kabel hat Vorrang.
fn suche(api: &HidApi) -> Option<Anschluss> {
    let finde = |pid| {
        api.device_list()
            .find(|d| {
                d.vendor_id() == VID
                    && d.product_id() == pid
                    && (d.usage_page(), d.usage()) == (0xFF01, 2)
            })
            .map(|d| Anschluss {
                kabel: pid != PID_DONGLE,
                pfad: d.path().to_owned(),
            })
    };
    MODELLE
        .iter()
        .find_map(|m| finde(m.pid))
        .or_else(|| finde(PID_DONGLE))
}

/// Andere Maus von Endgame Gear am Kabel, zum Beispiel ein 8k-Modell. Sie bekommt keine Befehle.
fn fremde(api: &HidApi) -> Option<String> {
    api.device_list()
        .find(|d| d.vendor_id() == VID && (d.usage_page(), d.usage()) == (0xFF01, 2))
        .map(|d| {
            format!(
                "This mouse is not supported yet ({VID:04X}:{:04X})",
                d.product_id()
            )
        })
}

/// Was zum sicheren Schreiben nötig ist. Im Test steht dahinter eine nachgebaute Maus.
trait Leitung {
    fn lies(&self, befehl: Lesebefehl) -> Result<Vec<u8>, Fehler>;
    fn schreibe(&self, plan: &Plan) -> Result<(), Fehler>;
}

struct Kanal {
    griff: HANDLE,
    kabel: bool,
}

impl Drop for Kanal {
    fn drop(&mut self) {
        // SAFETY: Der Griff stammt aus `oeffne` und wird nur hier geschlossen.
        unsafe { CloseHandle(self.griff) };
    }
}

impl Kanal {
    fn oeffne(a: &Anschluss) -> Result<Self, Fehler> {
        // SAFETY: Der Pfad endet mit Null und lebt länger als der Aufruf.
        let h = unsafe {
            CreateFileA(
                a.pfad.as_ptr().cast(),
                GENERIC_READ | GENERIC_WRITE,
                FILE_SHARE_READ | FILE_SHARE_WRITE,
                null(),
                OPEN_EXISTING,
                0,
                std::ptr::null_mut(),
            )
        };
        if h == INVALID_HANDLE_VALUE {
            return Err(windows("The mouse cannot be opened"));
        }
        Ok(Self {
            griff: h,
            kabel: a.kabel,
        })
    }

    fn hole(&self, puffer: &mut [u8]) -> bool {
        let id = puffer[0];
        puffer.fill(0);
        puffer[0] = id;
        // SAFETY: Zeiger und Länge gehören zum selben Puffer.
        unsafe {
            HidD_GetFeature(
                self.griff,
                puffer.as_mut_ptr().cast::<c_void>(),
                puffer.len() as u32,
            )
        }
    }

    fn frage(&self, befehl: Lesebefehl) -> Result<Vec<u8>, Fehler> {
        let block = befehl == Lesebefehl::Einstellungen;
        let pause = Duration::from_millis(if block { 400 } else { 150 });
        self.sende(&befehl.bytes(), block, pause)
    }

    /// Sendet einen Befehl und gibt die Daten hinter dem Kopf zurück.
    fn sende(
        &self,
        sende: &[u8; BEFEHL_LAENGE],
        block: bool,
        pause: Duration,
    ) -> Result<Vec<u8>, Fehler> {
        // Gleiche Grösse (64 Byte) und gleicher Aufruf wie in der Originalsoftware.
        // SAFETY: Zeiger und Länge gehören zum selben Puffer.
        if !unsafe {
            HidD_SetFeature(
                self.griff,
                sende.as_ptr().cast::<c_void>(),
                sende.len() as u32,
            )
        } {
            return Err(windows("The mouse does not accept the request"));
        }
        sleep(pause);
        let mut antwort = vec![
            0;
            if block {
                KOPF + BLOCK_LAENGE + 1
            } else {
                BEFEHL_LAENGE
            }
        ];
        antwort[0] = if block { 0xA0 } else { 0xA1 };
        for versuch in 1..=4 {
            if !self.hole(&mut antwort) {
                return Err(windows("The mouse does not answer"));
            }
            match antwort[1] {
                0x01 => return Ok(antwort[KOPF..].to_vec()),
                0x03 => sleep(Duration::from_millis(200 * versuch)),
                0x11 => return Err(Fehler::Schlaf),
                s => return Err(Fehler::Text(format!("The mouse reports error {s:02X}"))),
            }
        }
        Err(Fehler::Beschaeftigt)
    }

    /// Wie die Originalsoftware: vor jedem Befehl zuerst die Verbindung prüfen.
    /// Am Kabel gibt es diese Prüfung nicht (PROTOCOL.md, Status 07).
    fn pruefe(&self) -> Result<(), Fehler> {
        if !self.kabel && self.frage(Lesebefehl::PruefeDongle).is_err() {
            self.frage(Lesebefehl::PruefeMaus)?;
        }
        Ok(())
    }
}

impl Leitung for Kanal {
    fn lies(&self, befehl: Lesebefehl) -> Result<Vec<u8>, Fehler> {
        wiederhole(|| {
            self.pruefe()?;
            self.frage(befehl)
        })
    }

    fn schreibe(&self, plan: &Plan) -> Result<(), Fehler> {
        self.pruefe()?;
        for befehl in plan.befehle() {
            self.sende(befehl, false, plan.pause)?;
        }
        Ok(())
    }
}

/// Liest, sichert, schreibt, liest zurück und vergleicht jedes Byte.
/// Geschrieben wird genau einmal, auch wenn die Maus nicht wie erwartet antwortet.
fn schreibe_sicher(
    l: &impl Leitung,
    plane: impl Fn(&[u8]) -> Result<Plan, String>,
    sichere: impl Fn(&[u8]) -> Result<(), String>,
) -> Result<Einstellungen, Fehler> {
    let lies_block = || -> Result<Vec<u8>, Fehler> {
        let mut b = l.lies(Lesebefehl::Einstellungen)?;
        b.truncate(BLOCK_LAENGE);
        Ok(b)
    };
    let modell = pruefe_modell(&l.lies(Lesebefehl::MausInfo)?)?;
    if !modell.geprueft {
        return Err(Fehler::Text(format!(
            "Saving is locked for the {}, because it has not been tested with this app yet",
            modell.name
        )));
    }
    let vorher = lies_block()?;
    let jetzt = lies_einstellungen(&vorher).map_err(Fehler::Text)?;
    let plan = plane(&vorher).map_err(Fehler::Text)?;
    if plan.abweichungen(&vorher).is_empty() {
        return Ok(jetzt);
    }
    sichere(&vorher)
        .map_err(|e| Fehler::Text(format!("The backup failed, so nothing was written ({e})")))?;
    let antwort = l.schreibe(&plan);
    // Ob es geklappt hat, sagt nur ein neues Lesen, nicht die direkte Antwort.
    let nachher = lies_block().or_else(|_| lies_block()).map_err(|_| {
        Fehler::Text("Sent, but the check failed. Move the mouse and read it again".into())
    })?;
    let anders = plan.abweichungen(&nachher);
    if anders.is_empty() {
        return lies_einstellungen(&nachher).map_err(Fehler::Text);
    }
    if nachher == vorher {
        return Err(match antwort {
            Err(Fehler::Schlaf) => Fehler::Schlaf,
            Err(e) => Fehler::Text(format!("{}. The mouse is unchanged", e.text())),
            Ok(()) => {
                Fehler::Text("The mouse did not accept the value. The mouse is unchanged".into())
            }
        });
    }
    // Jedes Byte ist entweder neu oder noch das alte: Ein Paket ging verloren.
    if anders.iter().all(|i| nachher[*i] == vorher[*i]) {
        return Err(Fehler::Text(
            "Only part of it reached the mouse. Save again".into(),
        ));
    }
    let orte: Vec<_> = anders.iter().map(|i| format!("{i:02X}")).collect();
    Err(Fehler::Text(format!(
        "Something is wrong after writing (position {}). The old values are in the backup",
        orte.join(", ")
    )))
}

/// Derselbe Dongle gehört auch zu anderen Mäusen, darum immer zuerst das Modell prüfen.
fn pruefe_modell(info: &[u8]) -> Result<&'static Modell, Fehler> {
    let vid = u16::from_le_bytes([info[0], info[1]]);
    let pid = u16::from_le_bytes([info[2], info[3]]);
    MODELLE
        .iter()
        .find(|m| (vid, pid) == (VID, m.pid))
        .ok_or_else(|| {
            Fehler::Text(format!(
                "This mouse is not supported yet ({vid:04X}:{pid:04X})"
            ))
        })
}

/// Schreibt, was in `neu` steht. Vor jedem Befehl landet ein Backup in `ordner`.
pub fn schreibe(neu: &Aenderung, ordner: &Path) -> Result<Einstellungen, String> {
    let _sperre = sperre();
    let api = liste()?;
    let a = suche(&api).ok_or("No mouse found")?;
    if original_laeuft() {
        return Err("Close the official software first".into());
    }
    if a.kabel {
        return Err("Saving only works over the dongle so far".into());
    }
    Kanal::oeffne(&a)
        .and_then(|k| schreibe_alles(&k, neu, |b, grund| sichere(b, grund, ordner)))
        .map_err(Fehler::text)
}

/// Ein Befehl nach dem anderen. Scheitert einer, wird nichts Weiteres gesendet.
fn schreibe_alles(
    l: &impl Leitung,
    neu: &Aenderung,
    sichere: impl Fn(&[u8], &str) -> Result<(), String>,
) -> Result<Einstellungen, Fehler> {
    let mut gelesen = Err(Fehler::Text("There is nothing to save".into()));
    if neu.sensor != SensorAenderung::default() {
        gelesen = Ok(schreibe_sicher(
            l,
            |b| Plan::sensor(b, &neu.sensor),
            |b| sichere(b, "DPI and sensor"),
        )?);
    }
    if let Some(tasten) = &neu.tasten {
        gelesen = Ok(schreibe_sicher(
            l,
            |b| Plan::tasten(b, tasten),
            |b| sichere(b, "Buttons"),
        )?);
    }
    if neu.energie != EnergieAenderung::default() {
        gelesen = Ok(schreibe_sicher(
            l,
            |b| Plan::energie(b, &neu.energie),
            |b| sichere(b, "Polling, power and clicks"),
        )?);
    }
    gelesen
}

/// Legt den Block als JSON ab und prüft, ob die Datei wirklich so gespeichert ist.
fn sichere(block: &[u8], grund: &str, ordner: &Path) -> Result<(), String> {
    let mut t = SYSTEMTIME::default();
    // SAFETY: Der Zeiger gehört zu einer gültigen Struktur.
    unsafe { GetLocalTime(&mut t) };
    let zeit = format!(
        "{:04}-{:02}-{:02}_{:02}-{:02}-{:02}-{:03}",
        t.wYear, t.wMonth, t.wDay, t.wHour, t.wMinute, t.wSecond, t.wMilliseconds
    );
    let hex: String = block.iter().map(|b| format!("{b:02x}")).collect();
    let text = serde_json::to_string_pretty(&serde_json::json!({
        "zeit": zeit, "vor": grund, "einstellungen": lies_einstellungen(block).ok(), "roh": hex
    }))
    .map_err(|e| e.to_string())?;
    let datei = ordner.join(format!("maus-{zeit}.json"));
    fs::create_dir_all(ordner)
        .and_then(|_| fs::write(&datei, &text))
        .and_then(|_| fs::read_to_string(&datei))
        .map_err(|e| e.to_string())
        .and_then(|gelesen| {
            (gelesen == text)
                .then_some(())
                .ok_or("file incomplete".into())
        })
}

/// Immer nur ein Zugriff auf die Maus gleichzeitig.
fn sperre() -> MutexGuard<'static, ()> {
    static SPERRE: Mutex<()> = Mutex::new(());
    SPERRE.lock().unwrap_or_else(|e| e.into_inner())
}

fn windows(text: &str) -> Fehler {
    Fehler::Text(format!("{text} ({})", std::io::Error::last_os_error()))
}

/// Beide Programme würden sonst auf dieselbe Schnittstelle zugreifen.
fn original_laeuft() -> bool {
    // SAFETY: Der Eintrag hat die verlangte Grösse, der Griff wird geschlossen.
    unsafe {
        let h = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if h == INVALID_HANDLE_VALUE {
            return true; // Im Zweifel nichts an die Maus senden.
        }
        let mut p: PROCESSENTRY32W = std::mem::zeroed();
        p.dwSize = size_of::<PROCESSENTRY32W>() as u32;
        let mut weiter = Process32FirstW(h, &mut p) != 0;
        let mut gefunden = false;
        while weiter && !gefunden {
            gefunden = ist_original(&String::from_utf16_lossy(&p.szExeFile));
            weiter = Process32NextW(h, &mut p) != 0;
        }
        CloseHandle(h);
        gefunden
    }
}

fn ist_original(name: &str) -> bool {
    let n = name.to_lowercase();
    n.starts_with("endgame") && n.contains("configuration")
}

/// Liest die Maus einmal ganz aus.
pub fn lies_alles() -> Stand {
    let _sperre = sperre();

    let mut stand = Stand {
        verbindung: "getrennt",
        ..Default::default()
    };
    let api = match liste() {
        Ok(a) => a,
        Err(e) => {
            stand.fehler = Some(format!("Windows does not provide the device list ({e})"));
            return stand;
        }
    };
    let Some(anschluss) = suche(&api) else {
        stand.fehler = fremde(&api);
        return stand;
    };
    stand.verbindung = if anschluss.kabel { "kabel" } else { "funk" };
    if original_laeuft() {
        stand.fehler = Some("Close the official software first".into());
        return stand;
    }
    match fuelle(&mut stand, &anschluss) {
        Ok(()) => {}
        Err(Fehler::Schlaf) => stand.verbindung = "schlaf",
        Err(e) => stand.fehler = Some(e.text()),
    }
    stand
}

fn fuelle(stand: &mut Stand, a: &Anschluss) -> Result<(), Fehler> {
    let k = Kanal::oeffne(a)?;
    if !a.kabel {
        stand.firmware_dongle = Some(version(&k.lies(Lesebefehl::DongleInfo)?));
    }
    let info = k.lies(Lesebefehl::MausInfo)?;
    let modell = pruefe_modell(&info)?;
    stand.modell = Some(modell);
    stand.firmware_maus = Some(version(&info[6..8]));
    stand.akku = Some(k.lies(Lesebefehl::Akku)?[0])
        .filter(|p| *p <= 100 || a.kabel)
        .map(|p| p.min(100));
    stand.roh = k.lies(Lesebefehl::Einstellungen)?;
    stand.roh.truncate(BLOCK_LAENGE);
    stand.einstellungen =
        Some(lies_einstellungen_von(&stand.roh, modell.v1).map_err(Fehler::Text)?);
    Ok(())
}

/// Pfade aller angesteckten Geräte von Endgame Gear. Fragt nur Windows, nicht die Geräte.
fn angesteckt() -> Vec<String> {
    const FLAGS: u32 = CM_GET_DEVICE_INTERFACE_LIST_PRESENT;
    let mut laenge = 0;
    // SAFETY: Die Länge kommt von Windows, der Puffer ist genau so gross.
    let text = unsafe {
        let mut hid = std::mem::zeroed();
        HidD_GetHidGuid(&mut hid);
        if CM_Get_Device_Interface_List_SizeW(&mut laenge, &hid, null(), FLAGS) != CR_SUCCESS {
            return vec![];
        }
        let mut puffer = vec![0u16; laenge as usize];
        if CM_Get_Device_Interface_ListW(&hid, null(), puffer.as_mut_ptr(), laenge, FLAGS)
            != CR_SUCCESS
        {
            return vec![];
        }
        String::from_utf16_lossy(&puffer)
    };
    let mut pfade: Vec<_> = text
        .split('\0')
        .map(str::to_lowercase)
        .filter(|p| p.contains(&format!("vid_{VID:04x}")))
        .collect();
    pfade.sort();
    pfade
}

/// Hört zu, was die Maus von selbst meldet, und merkt, wenn sie ein- oder ausgesteckt wird.
/// Sendet nichts.
pub fn horche(melde: impl Fn(Meldung)) {
    let mut vorher: Option<Vec<String>> = None;
    let mut ohr = None;
    loop {
        let jetzt = angesteckt();
        if vorher.as_ref() != Some(&jetzt) {
            ohr = None;
            if vorher.is_some() {
                melde(Meldung::Geraet);
            }
        }
        if ohr.is_none() && !jetzt.is_empty() {
            let _sperre = sperre();
            ohr = liste().ok().and_then(|api| {
                api.device_list()
                    .find(|d| (d.usage_page(), d.usage()) == (0xFF02, 1))
                    .and_then(|d| d.open_device(&api).ok())
            });
        }
        vorher = Some(jetzt);
        let mut b = [0; 64];
        match ohr.as_ref().map(|o| o.read_timeout(&mut b, 2000)) {
            Some(Ok(n)) => {
                if let Some(m) = lies_meldung(&b[..n]) {
                    melde(m);
                }
            }
            Some(Err(_)) => {
                ohr = None;
                sleep(Duration::from_secs(1));
            }
            None => sleep(Duration::from_secs(2)),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::{Cell, RefCell};

    /// Nachgebaute Maus. `art` bestimmt, wie sie auf das Schreiben reagiert.
    struct Testmaus {
        block: RefCell<Vec<u8>>,
        art: &'static str,
        geschrieben: Cell<usize>,
    }

    impl Testmaus {
        fn neu(art: &'static str) -> Self {
            let mut b = vec![0; BLOCK_LAENGE];
            (b[0x05], b[0x0E], b[0x24], b[0x25]) = (8, 1, 0x40, 0x06);
            b[0x38] = 1; // linke Taste: Linksklick
            Self {
                block: RefCell::new(b),
                art,
                geschrieben: Cell::new(0),
            }
        }
    }

    impl Leitung for Testmaus {
        fn lies(&self, befehl: Lesebefehl) -> Result<Vec<u8>, Fehler> {
            if self.art == "taub" && self.geschrieben.get() > 0 {
                return Err(Fehler::Schlaf);
            }
            Ok(match befehl {
                Lesebefehl::MausInfo if self.art == "fremd" => vec![0x67, 0x33, 0x64, 0x19],
                Lesebefehl::MausInfo if self.art == "xm2w" => vec![0x67, 0x33, 0x82, 0x19],
                Lesebefehl::MausInfo if self.art == "v1" => vec![0x67, 0x33, 0x72, 0x19],
                Lesebefehl::MausInfo => vec![0x67, 0x33, 0x84, 0x19],
                _ => [self.block.borrow().clone(), vec![0]].concat(),
            })
        }

        fn schreibe(&self, plan: &Plan) -> Result<(), Fehler> {
            self.geschrieben.set(self.geschrieben.get() + 1);
            let mut b = self.block.borrow_mut();
            match self.art {
                "stur" => return Ok(()),
                "schlaf" => return Err(Fehler::Schlaf),
                _ => {}
            }
            for m in plan.befehle() {
                match m[1] {
                    0x14 => {
                        for (n, ort) in [0x08, 0x09, 0x0A, 0x0B, 0x01, 0x0E, 0x0D]
                            .iter()
                            .enumerate()
                        {
                            b[*ort] = m[KOPF + 1 + n];
                        }
                        b[0x23..0x37].copy_from_slice(&m[KOPF + 8..KOPF + 28]);
                    }
                    0x15 => {
                        let orte = [
                            0x0C, 0x05, 0x06, 0x04, 0x3D, 0x44, 0x4B, 0x52, 0x59, 0x03, 0x6F,
                        ];
                        for (n, ort) in orte.iter().enumerate() {
                            b[*ort] = m[KOPF + n];
                        }
                    }
                    0x16 => {
                        let o = 0x37 + 28 * (m[6] as usize - 1);
                        b[o..o + 28].copy_from_slice(&m[KOPF..KOPF + 28]);
                        if self.art == "halb" {
                            return Err(Fehler::Beschaeftigt);
                        }
                    }
                    n => panic!("Befehl {n:02X}"),
                }
            }
            if self.art == "falsch" {
                b[0x03] = 99;
            }
            // Auch wenn die Antwort fehlschlägt, zählt das Zurücklesen.
            if self.art == "stumm" {
                Err(Fehler::Text("keine Antwort".into()))
            } else {
                Ok(())
            }
        }
    }

    fn rate(wert: &str) -> EnergieAenderung {
        EnergieAenderung {
            polling: Some(wert.into()),
            ..Default::default()
        }
    }

    fn stelle(
        art: &'static str,
        wert: &str,
        backup: Result<(), String>,
    ) -> (Result<&'static str, Fehler>, usize, usize) {
        let m = Testmaus::neu(art);
        let backups = Cell::new(0);
        let r = schreibe_sicher(
            &m,
            |b| Plan::energie(b, &rate(wert)),
            |_| {
                assert_eq!(
                    m.geschrieben.get(),
                    0,
                    "Backup muss vor dem Schreiben kommen"
                );
                backups.set(backups.get() + 1);
                backup.clone()
            },
        );
        (r.map(|e| e.polling), m.geschrieben.get(), backups.get())
    }

    #[test]
    fn schreibt_nach_backup_und_kontrolliert() {
        assert_eq!(stelle("gut", "2000", Ok(())), (Ok("2000"), 1, 1));
        assert_eq!(stelle("stumm", "2000", Ok(())), (Ok("2000"), 1, 1));
        // Wert steht schon auf der Maus: nichts senden.
        assert_eq!(stelle("gut", "1000", Ok(())), (Ok("1000"), 0, 0));
    }

    #[test]
    fn schreibt_nicht_ohne_backup_oder_auf_fremde_maus() {
        let (r, geschrieben, _) = stelle("gut", "2000", Err("voll".into()));
        assert!(r.is_err() && geschrieben == 0);
        for art in ["fremd", "xm2w", "v1"] {
            let (r, geschrieben, backups) = stelle(art, "2000", Ok(()));
            assert!(r.is_err() && geschrieben == 0 && backups == 0, "{art}");
        }
        let (r, geschrieben, _) = stelle("gut", "8000", Ok(()));
        assert!(r.is_err() && geschrieben == 0);
    }

    #[test]
    fn meldet_jedes_misslungene_schreiben() {
        for (art, text) in [
            ("stur", "did not accept"),
            ("falsch", "position 03"),
            ("taub", "check failed"),
        ] {
            let (r, geschrieben, _) = stelle(art, "2000", Ok(()));
            assert_eq!(geschrieben, 1, "{art}: nie zweimal schreiben");
            assert!(
                matches!(&r, Err(Fehler::Text(t)) if t.contains(text)),
                "{art}: {r:?}"
            );
        }
        assert_eq!(stelle("schlaf", "2000", Ok(())).0, Err(Fehler::Schlaf));
    }

    #[test]
    fn schreibt_dpi_und_polling_nacheinander() {
        let neu = Aenderung {
            energie: rate("2000"),
            sensor: SensorAenderung {
                stufen: Some([Some(800), Some(400), None, None]),
                anzahl: Some(2),
                aktiv: Some(1),
                ..Default::default()
            },
            tasten: None,
        };
        let m = Testmaus::neu("gut");
        let backups = RefCell::new(vec![]);
        let e = schreibe_alles(&m, &neu, |b, grund| {
            backups
                .borrow_mut()
                .push((grund.to_owned(), b[0x05], b[0x0E]));
            Ok(())
        })
        .unwrap();
        assert_eq!(
            (e.stufen, e.anzahl, e.aktiv, e.polling),
            ([800, 400, 0, 0], 2, 1, "2000")
        );
        assert_eq!(m.geschrieben.get(), 2);
        assert_eq!(
            backups.into_inner(),
            [
                ("DPI and sensor".into(), 8, 1),
                ("Polling, power and clicks".into(), 8, 2)
            ]
        );
        // Scheitert der erste Befehl, wird der zweite nicht mehr gesendet.
        let m = Testmaus::neu("stur");
        assert!(schreibe_alles(&m, &neu, |_, _| Ok(())).is_err());
        assert_eq!(m.geschrieben.get(), 1);
        assert!(schreibe_alles(&m, &Aenderung::default(), |_, _| Ok(())).is_err());
    }

    #[test]
    fn schreibt_tasten_und_meldet_halbes_schreiben() {
        let versuch = |art: &'static str| {
            let m = Testmaus::neu(art);
            let tasten = TastenAenderung {
                zurueck: Some("key:1:6".into()),
                vor: Some("media:play".into()),
                ..Default::default()
            };
            let neu = Aenderung {
                tasten: Some(tasten),
                ..Default::default()
            };
            let r = schreibe_alles(&m, &neu, |_, _| Ok(()));
            (
                r.map(|e| [e.tasten.links, e.tasten.zurueck, e.tasten.vor]),
                m.geschrieben.get(),
            )
        };
        let soll = ["maus:links", "key:1:6", "media:play"].map(String::from);
        assert_eq!(versuch("gut"), (Ok(soll), 1));
        let (r, n) = versuch("halb");
        assert_eq!(n, 1);
        assert!(matches!(r, Err(Fehler::Text(t)) if t.contains("Only part")));
    }

    #[test]
    fn lesen_fragt_bei_beschaeftigt_neu_aber_nicht_ewig() {
        let lauf = |busy: usize, sonst: Result<u8, Fehler>| {
            let n = Cell::new(0);
            let sonst = RefCell::new(Some(sonst));
            let r = wiederhole(|| {
                n.set(n.get() + 1);
                if n.get() <= busy {
                    Err(Fehler::Beschaeftigt)
                } else {
                    sonst.borrow_mut().take().unwrap()
                }
            });
            (r, n.get())
        };
        assert_eq!(lauf(0, Ok(7)), (Ok(7), 1));
        assert_eq!(lauf(2, Ok(7)), (Ok(7), 3));
        assert_eq!(lauf(9, Ok(7)), (Err(Fehler::Beschaeftigt), 3));
        // Andere Fehler werden sofort gemeldet.
        assert_eq!(lauf(0, Err(Fehler::Schlaf)), (Err(Fehler::Schlaf), 1));
    }

    #[test]
    fn backup_datei_enthaelt_den_ganzen_block() {
        let ordner = std::env::temp_dir().join(format!("op1w-test-{}", std::process::id()));
        let b = Testmaus::neu("gut").block.into_inner();
        sichere(&b, "Test", &ordner).unwrap();
        let datei = fs::read_dir(&ordner)
            .unwrap()
            .next()
            .unwrap()
            .unwrap()
            .path();
        let j: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(datei).unwrap()).unwrap();
        assert_eq!(j["roh"].as_str().unwrap().len(), 2 * BLOCK_LAENGE);
        assert_eq!(j["einstellungen"]["polling"], "1000");
        fs::remove_dir_all(ordner).unwrap();
    }

    /// Braucht den echten Dongle: cargo test --lib -- --ignored
    #[test]
    #[ignore]
    fn findet_den_angesteckten_dongle() {
        let pfade = angesteckt();
        println!("{pfade:#?}");
        assert!(pfade.iter().any(|p| p.contains("pid_1970")));
        assert!(suche(&liste().unwrap()).is_some());
    }

    #[test]
    fn erkennt_die_originalsoftware() {
        assert!(ist_original(
            "Endgame_Gear_OP1w_4k_v2_Configuration_Tool_v1_02.exe\0\0"
        ));
        assert!(!ist_original("tailless.exe"));
    }
}
