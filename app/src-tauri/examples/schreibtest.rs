//! Fester Ablauf zum Testen an der echten Maus: Backup, ändern, vergleichen, zurückstellen.
//! Schreibt auf die Maus, nur bewusst starten. Aufruf: schreibtest <polling|dpi|tasten|rest|filter> <Ordner für Backups>
//! oder: schreibtest zurueck <Ordner für Backups> <Backup, dessen Werte wieder gelten sollen>.
//! Stoppt bei der ersten Abweichung.
use tailless_lib::{
    geraet::{lies_alles, schreibe, Stand},
    protokoll::{Aenderung, EnergieAenderung, SensorAenderung, TastenAenderung},
};
use std::{path::Path, process::exit};

fn stopp(text: String) -> ! {
    println!("STOPP: {text}");
    exit(1)
}

fn lies() -> Stand {
    let s = lies_alles();
    if s.verbindung != "funk" || s.fehler.is_some() || s.einstellungen.is_none() {
        stopp(format!("{} {:?}", s.verbindung, s.fehler));
    }
    s
}

fn anders(a: &[u8], b: &[u8]) -> Vec<String> {
    (0..a.len().max(b.len()))
        .filter(|&i| a.get(i) != b.get(i))
        .map(|i| format!("{i:02X}: {:02X?} -> {:02X?}", a.get(i), b.get(i)))
        .collect()
}

fn main() {
    let arg = |n| std::env::args().nth(n).expect("Angabe fehlt");
    let start = lies();
    let e = start.einstellungen.as_ref().unwrap();
    println!(
        "Start: {:?}, {} Stufe(n), aktiv {}, {} Hz",
        e.stufen,
        e.anzahl,
        e.aktiv + 1,
        e.polling
    );
    let polling = |p: &str| Aenderung {
        energie: EnergieAenderung {
            polling: Some(p.into()),
            ..Default::default()
        },
        ..Default::default()
    };
    let dpi = |stufen: [u16; 4], anzahl, aktiv| Aenderung {
        sensor: SensorAenderung {
            stufen: Some(stufen.map(Some)),
            anzahl: Some(anzahl),
            aktiv: Some(aktiv),
            ..Default::default()
        },
        ..Default::default()
    };
    if arg(1) == "zurueck" {
        let text = std::fs::read_to_string(arg(3)).expect("Backup fehlt");
        let alt: serde_json::Value = serde_json::from_str(&text).unwrap();
        let neu: Aenderung = serde_json::from_value(alt["einstellungen"].clone()).unwrap();
        println!("Ziel: {neu:?}");
        if let Err(e) = schreibe(&neu, Path::new(&arg(2))) {
            stopp(e);
        }
        let hex = alt["roh"].as_str().unwrap();
        let soll: Vec<u8> = (0..hex.len() / 2)
            .map(|i| u8::from_str_radix(&hex[2 * i..2 * i + 2], 16).unwrap())
            .collect();
        println!("Maus gegen Backup: {:?}", anders(&soll, &lies().roh));
        return;
    }
    // Schritt und die Positionen, die sich dabei gegenüber dem Start ändern dürfen.
    let schritte = match arg(1).as_str() {
        "polling" => vec![(polling("2000"), vec![0x05]), (polling(e.polling), vec![])],
        "dpi" => {
            let mut s = e.stufen;
            s[0] = if s[0] == 800 { 1600 } else { 800 };
            vec![
                (dpi(s, e.anzahl, e.aktiv), vec![0x24, 0x25, 0x26, 0x27]),
                (dpi(e.stufen, 2, 1), vec![0x0D, 0x0E]),
                (dpi(e.stufen, e.anzahl, e.aktiv), vec![]),
            ]
        }
        "tasten" => {
            // Nur die zwei Seitentasten. Ihr Klickfilter (52 und 59) muss gleich bleiben.
            let seiten = |zurueck: &str, vor: &str| Aenderung {
                tasten: Some(TastenAenderung {
                    zurueck: Some(zurueck.into()),
                    vor: Some(vor.into()),
                    ..Default::default()
                }),
                ..Default::default()
            };
            let orte: Vec<usize> = (0x4C..0x52).chain(0x53..0x59).collect();
            vec![
                (seiten("key:2:4", "media:leiser"), orte.clone()),
                (seiten("media:browser", "dpi:fest:800"), orte),
                (seiten(&e.tasten.zurueck, &e.tasten.vor), vec![]),
            ]
        }
        "rest" => {
            // Alles unter «Advanced»: zuerst Sensor und Licht, dann Energie und Klicks, dann GX.
            let json = |j: serde_json::Value| serde_json::from_value::<Aenderung>(j).unwrap();
            let f = |n: u8| if n == 10 { 9 } else { 10 };
            let m = |t: u8, n: u8| if t == n { n + 1 } else { n };
            let sensor = vec![0x01, 0x08, 0x09, 0x0A, 0x0B];
            let energie = vec![0x0C, 0x06, 0x04, 0x03, 0x3D, 0x44, 0x4B, 0x52, 0x59];
            vec![
                (
                    json(serde_json::json!({
                        "ledAnheben": !e.led_anheben, "liftOff": if e.lift_off == 12 { 13 } else { 12 },
                        "angleSnapping": !e.angle_snapping, "rippleControl": !e.ripple_control,
                        "winkel": if e.winkel == -5 { 5 } else { -5 },
                    })),
                    sensor.clone(),
                ),
                (
                    json(serde_json::json!({
                        "motionSync": !e.motion_sync, "slamclick": !e.slamclick, "maxFps": !e.max_fps,
                        "energiesparen": { "minuten": m(e.energiesparen.minuten, 2) },
                        "tiefschlaf": { "minuten": m(e.tiefschlaf.minuten, 5) },
                        "filter": { "links": f(e.filter.links), "rechts": f(e.filter.rechts), "mitte": f(e.filter.mitte),
                            "zurueck": f(e.filter.zurueck), "vor": f(e.filter.vor) },
                    })),
                    [sensor.clone(), energie.clone()].concat(),
                ),
                (
                    json(serde_json::json!({
                        "gxLinks": "safe", "gxRechts": "speed",
                        "energiesparen": { "an": !e.energiesparen.an }, "tiefschlaf": { "an": !e.tiefschlaf.an },
                    })),
                    [sensor, energie].concat(),
                ),
                (json(serde_json::to_value(e).unwrap()), vec![]),
            ]
        }
        "filter" => {
            // Fünf verschiedene Werte, damit eine vertauschte Reihenfolge auffällt.
            let json = |j: serde_json::Value| serde_json::from_value::<Aenderung>(j).unwrap();
            vec![
                (
                    json(serde_json::json!({
                        "filter": { "links": 10, "rechts": 11, "mitte": 12, "zurueck": 13, "vor": 14 },
                    })),
                    vec![0x06, 0x3D, 0x44, 0x4B, 0x52, 0x59],
                ),
                (json(serde_json::to_value(e).unwrap()), vec![]),
            ]
        }
        a => stopp(format!("{a} kenne ich nicht")),
    };
    for (n, (neu, erlaubt)) in schritte.iter().enumerate() {
        match schreibe(neu, Path::new(&arg(2))) {
            Ok(e) => println!(
                "{}. geschrieben: {} / {}, {:?}, {} Stufe(n), aktiv {}, {} Hz",
                n + 1,
                e.tasten.zurueck,
                e.tasten.vor,
                e.stufen,
                e.anzahl,
                e.aktiv + 1,
                e.polling
            ),
            Err(e) => stopp(e),
        }
        let ist = lies().roh;
        println!("   gegen Start: {:?}", anders(&start.roh, &ist));
        if (0..ist.len()).any(|i| ist[i] != start.roh[i] && !erlaubt.contains(&i)) {
            stopp("unerwartete Änderung".into());
        }
    }
    println!("FERTIG: Block wieder wie am Anfang");
}
