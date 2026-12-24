/**
 * Minimal ESC/POS: text in TIS-620 (the Thai single-byte code page), with
 * optional double height, QR codes, then feed and cut. Printers render Thai vowels and
 * tone marks on top of the previous character themselves ("3-pass" Thai).
 */

const ESC = 0x1b;
/** Typographic characters TIS-620 lacks (menu names join options with " · "). */
const LOOKALIKE: Record<string, string> = {
  "·": "-", "•": "-", "–": "-", "—": "-", "“": '"', "”": '"', "‘": "'", "’": "'", "…": "...", "×": "x", "\u00a0": " ",
};
const GS = 0x1d;

/**
 * TIS-620 bytes for `text`: ASCII stays, Thai U+0E01–U+0E5B maps to
 * 0xA1–0xFB, common punctuation becomes its ASCII look-alike, anything
 * else becomes "?". Newlines are kept as LF.
 */
export function encodeTis620(text: string): Uint8Array {
  const out: number[] = [];
  for (const ch of text.normalize("NFC").replace(/[·•–—“”‘’…×\u00a0]/g, (c) => LOOKALIKE[c] ?? "?")) {
    const cp = ch.codePointAt(0)!;
    if (cp === 0x0a || (cp >= 0x20 && cp < 0x7f)) out.push(cp);
    else if (cp >= 0x0e01 && cp <= 0x0e5b) out.push(cp - 0x0e00 + 0xa0);
    else if (cp !== 0x0d) out.push(0x3f);
  }
  return Uint8Array.from(out);
}

export interface EscposOptions {
  /** ESC t n: the printer's number for its Thai (TIS-620) code page; varies by brand. */
  codePage: number;
  /** Double-height text (kitchen tickets read from a distance). */
  tall?: boolean;
  /** Sound the buzzer, if the printer has one. */
  beep?: boolean;
}

export interface QrPart {
  /** ASCII text the code holds (a link). */
  qr: string;
  /** Dots per module, 1–16. */
  size: number;
}

/**
 * A QR code drawn by the printer (GS ( k): model 2, error correction M, centred,
 * then back to left. Printers sold for receipts in the last decade have it.
 */
export function escposQr({ qr, size }: QrPart): number[] {
  if (!/^[\x21-\x7e]{1,300}$/.test(qr)) throw new Error("ข้อมูล QR ไม่ถูกต้อง");
  const data = [...qr].map((c) => c.charCodeAt(0));
  const fn = (code: number, ...params: number[]) => {
    const length = params.length + 2;
    return [GS, 0x28, 0x6b, length & 0xff, length >> 8, 0x31, code, ...params];
  };
  return [
    ESC, 0x61, 0x01,
    ...fn(0x41, 0x32, 0x00), // model 2
    ...fn(0x43, Math.min(16, Math.max(1, Math.round(size)))),
    ...fn(0x45, 0x31), // error correction M
    ...fn(0x50, 0x30, ...data), // store
    ...fn(0x51, 0x30), // print
    0x0a, ESC, 0x61, 0x00,
  ];
}

/** One complete print: reset, code page, text (and QR codes between it), feed, partial cut. */
export function escposDocument(content: string | Array<string | QrPart>, opts: EscposOptions): Uint8Array {
  const head = [ESC, 0x40, ESC, 0x74, opts.codePage & 0xff, GS, 0x21, opts.tall ? 0x01 : 0x00];
  const tail = [GS, 0x21, 0x00, 0x0a, GS, 0x56, 0x42, 0x03];
  if (opts.beep) tail.push(ESC, 0x42, 0x02, 0x02);
  const body = [content].flat().flatMap((part) =>
    typeof part === "string" ? [...encodeTis620(part.endsWith("\n") ? part : `${part}\n`)] : escposQr(part));
  return Uint8Array.from([...head, ...body, ...tail]);
}
