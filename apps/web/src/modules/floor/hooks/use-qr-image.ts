"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";

/** Customer ordering link printed on a table's QR sticker. */
export const qrOrderUrl = (origin: string, token: string) => `${origin}/q/${token}`;

/** SVG data URL of a QR code for `text`, generated on the device (no third-party service). */
export function useQrImage(text: string | null) {
  const [image, setImage] = useState<{ text: string; src: string } | null>(null);

  useEffect(() => {
    if (!text) return;
    let cancelled = false;
    QRCode.toString(text, { type: "svg", errorCorrectionLevel: "M", margin: 1 }).then((svg) => {
      if (!cancelled) setImage({ text, src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` });
    });
    return () => {
      cancelled = true;
    };
  }, [text]);

  // Never show a code for a previous link while the new one renders.
  return image && image.text === text ? image.src : null;
}
