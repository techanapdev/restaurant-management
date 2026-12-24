"use client";
import { useEffect, useState } from "react";
import { qrImage } from "@/lib/qr-image";

/** The QR code of `text` as an image source; null until it is drawn. */
export function useQrImage(text: string | null) {
  const [image, setImage] = useState<{ text: string; src: string } | null>(null);

  useEffect(() => {
    if (!text) return;
    let cancelled = false;
    void qrImage(text).then((src) => {
      if (!cancelled) setImage({ text, src });
    });
    return () => {
      cancelled = true;
    };
  }, [text]);

  // Never show a code for a previous link while the new one renders.
  return image && image.text === text ? image.src : null;
}
