/**
 * Minimal ESC/POS: text in TIS-620 (the Thai single-byte code page), with
 * optional double height, then feed and cut. Printers render Thai vowels and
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

/** One complete print: reset, code page, text, feed, partial cut. */
export function escposDocument(text: string, opts: EscposOptions): Uint8Array {
  const head = [ESC, 0x40, ESC, 0x74, opts.codePage & 0xff, GS, 0x21, opts.tall ? 0x01 : 0x00];
  const tail = [GS, 0x21, 0x00, 0x0a, GS, 0x56, 0x42, 0x03];
  if (opts.beep) tail.push(ESC, 0x42, 0x02, 0x02);
  const body = encodeTis620(text.endsWith("\n") ? text : `${text}\n`);
  const out = new Uint8Array(head.length + body.length + tail.length);
  out.set(head, 0);
  out.set(body, head.length);
  out.set(tail, head.length + body.length);
  return out;
}
