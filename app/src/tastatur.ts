// Tasten nach ihrer Position (HID-Code), benannt nach dem Schweizer Layout.
// Die Maus kennt nur die Position, nicht das Zeichen.

/** [HID-Code, KeyboardEvent.code, Name] */
const LISTE: [number, string, string][] = [
  ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((b, i): [number, string, string] => [4 + i, `Key${b}`, b === "Y" ? "Z" : b === "Z" ? "Y" : b]),
  ..."1234567890".split("").map((z, i): [number, string, string] => [0x1e + i, `Digit${z}`, z]),
  [0x28, "Enter", "Enter"],
  [0x29, "Escape", "Esc"],
  [0x2a, "Backspace", "Backspace"],
  [0x2b, "Tab", "Tab"],
  [0x2c, "Space", "Space"],
  [0x2d, "Minus", "'"],
  [0x2e, "Equal", "^"],
  [0x2f, "BracketLeft", "Ü"],
  [0x30, "BracketRight", "¨"],
  [0x31, "Backslash", "$"],
  [0x32, "", "$"],
  [0x33, "Semicolon", "Ö"],
  [0x34, "Quote", "Ä"],
  [0x35, "Backquote", "§"],
  [0x36, "Comma", ","],
  [0x37, "Period", "."],
  [0x38, "Slash", "-"],
  [0x39, "CapsLock", "Caps Lock"],
  ...Array.from({ length: 12 }, (_, i): [number, string, string] => [0x3a + i, `F${i + 1}`, `F${i + 1}`]),
  [0x46, "PrintScreen", "Print Screen"],
  [0x47, "ScrollLock", "Scroll Lock"],
  [0x48, "Pause", "Pause"],
  [0x49, "Insert", "Insert"],
  [0x4a, "Home", "Home"],
  [0x4b, "PageUp", "Page Up"],
  [0x4c, "Delete", "Delete"],
  [0x4d, "End", "End"],
  [0x4e, "PageDown", "Page Down"],
  [0x4f, "ArrowRight", "Right arrow"],
  [0x50, "ArrowLeft", "Left arrow"],
  [0x51, "ArrowDown", "Down arrow"],
  [0x52, "ArrowUp", "Up arrow"],
  [0x53, "NumLock", "Num Lock"],
  [0x54, "NumpadDivide", "Num /"],
  [0x55, "NumpadMultiply", "Num *"],
  [0x56, "NumpadSubtract", "Num -"],
  [0x57, "NumpadAdd", "Num +"],
  [0x58, "NumpadEnter", "Num Enter"],
  ...Array.from({ length: 9 }, (_, i): [number, string, string] => [0x59 + i, `Numpad${i + 1}`, `Num ${i + 1}`]),
  [0x62, "Numpad0", "Num 0"],
  [0x63, "NumpadDecimal", "Num ."],
  [0x64, "IntlBackslash", "<"],
  [0x65, "ContextMenu", "Menu"],
  ...Array.from({ length: 12 }, (_, i): [number, string, string] => [0x68 + i, `F${i + 13}`, `F${i + 13}`]),
];
const NAME = new Map(LISTE.map(([hid, , name]) => [hid, name]));
const HID = new Map(LISTE.filter(([, code]) => code).map(([hid, code]) => [code, hid]));
const ZUSATZ = ["Ctrl", "Shift", "Alt", "Win"];

/** `key:<Zusatztasten>:<HID-Code>`, Zusatztasten als Summe aus 1 Strg, 2 Shift, 4 Alt, 8 Win. */
export function ausEreignis(e: KeyboardEvent): string | undefined {
  const hid = HID.get(e.code);
  if (hid === undefined) return undefined;
  return `key:${(e.ctrlKey ? 1 : 0) + (e.shiftKey ? 2 : 0) + (e.altKey ? 4 : 0) + (e.metaKey ? 8 : 0)}:${hid}`;
}

export function tastenName(b: string): string {
  const [, zusatz, hid] = b.split(":").map(Number);
  // Die Bits 16 bis 128 sind dieselben Zusatztasten auf der rechten Seite.
  const halten = ZUSATZ.filter((_, i) => (zusatz & 15) & (1 << i) || (zusatz >> 4) & (1 << i));
  return [...halten, ...(hid ? [NAME.get(hid) ?? `Key ${hid}`] : [])].join(" + ") || "No key";
}
