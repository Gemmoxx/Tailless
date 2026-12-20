//! Schaut auf der Download-Seite von Endgame Gear nach, welche Versionen es gibt.
//! Lädt nichts herunter, installiert nichts und sendet keine Angaben über den PC oder die Maus.

use serde::Serialize;
use std::time::Duration;
use ureq::{
    tls::{RootCerts, TlsConfig, TlsProvider},
    Agent,
};

const SEITE: &str = "https://endgamegear.com/pages/op1w-4k-v2-downloads";
const GRENZE: u64 = 4 * 1024 * 1024;

#[derive(Serialize, Debug, PartialEq)]
pub struct Offiziell {
    pub software: String,
    pub firmware: String,
}

pub fn pruefe() -> Result<Offiziell, String> {
    let agent: Agent = Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(20)))
        .https_only(true)
        .tls_config(
            TlsConfig::builder()
                .provider(TlsProvider::NativeTls)
                .root_certs(RootCerts::PlatformVerifier)
                .build(),
        )
        .build()
        .into();
    let seite = agent
        .get(SEITE)
        .call()
        .and_then(|mut a| a.body_mut().with_config().limit(GRENZE).read_to_string())
        .map_err(|_| "The Endgame Gear page cannot be reached".to_string())?;
    finde(&seite).ok_or_else(|| "No version found on the Endgame Gear page".into())
}

pub fn oeffne() -> Result<(), String> {
    tauri_plugin_opener::open_url(SEITE, None::<&str>).map_err(|e| e.to_string())
}

/// Die Versionen stehen in den Dateinamen: `…OP1w_4k_v2_Configuration_Tool_v1_02.exe`.
fn finde(seite: &str) -> Option<Offiziell> {
    Some(Offiziell {
        software: neuste(seite, "OP1w_4k_v2_Configuration_Tool_v")?,
        firmware: neuste(seite, "OP1w_4k_v2_Firmware_Updater_v")?,
    })
}

fn neuste(seite: &str, vor: &str) -> Option<String> {
    seite
        .split(vor)
        .skip(1)
        .filter_map(|rest| {
            let (haupt, rest) = rest.split_once('_')?;
            let neben = rest.split(|c: char| !c.is_ascii_digit()).next()?;
            if neben.len() != 2 {
                return None;
            }
            Some((haupt.parse::<u8>().ok()?, neben.parse::<u8>().ok()?))
        })
        .max()
        .map(|(h, n)| format!("{h}.{n:02}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn liest_versionen_aus_den_dateinamen() {
        let seite = r#"<a href="https://x/Endgame_Gear_OP1w_4k_v2_Configuration_Tool_v1_02.exe">
            <a href="https://x/Endgame_Gear_OP1w_4k_v2_Firmware_Updater_v1_07.zip">
            <a href="https://x/Endgame_Gear_OP1w_4k_v2_Firmware_Updater_v1_10.zip">
            <a href="https://x/Endgame_Gear_OP1w_4k_Firmware_Updater_v9_99.zip">"#;
        assert_eq!(
            finde(seite),
            Some(Offiziell {
                software: "1.02".into(),
                firmware: "1.10".into()
            })
        );
        assert_eq!(finde("<html>"), None);
        assert_eq!(
            neuste("OP1w_4k_v2_Firmware_Updater_vX_1", "Updater_v"),
            None
        );
    }
}
