//! Liest die Maus einmal aus und gibt alles als JSON aus. Schreibt nichts auf die Maus.
fn main() {
    let s = tailless_lib::geraet::lies_alles();
    let hex: String = s.roh.iter().map(|b| format!("{b:02x}")).collect();
    let mut j = serde_json::to_value(&s).unwrap();
    j["roh"] = hex.into();
    println!("{}", serde_json::to_string_pretty(&j).unwrap());
}
