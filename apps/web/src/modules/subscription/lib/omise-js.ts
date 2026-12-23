"use client";

export interface CardInput { name: string; number: string; expiration_month: string; expiration_year: string; security_code: string }
interface OmiseJs {
  setPublicKey(key: string): void;
  createToken(type: "card", card: CardInput, done: (status: number, response: { id?: string; message?: string }) => void): void;
}

const SDK = "https://cdn.omise.co/omise.js";
let loading: Promise<OmiseJs> | null = null;

function load(): Promise<OmiseJs> {
  loading ??= new Promise<OmiseJs>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SDK;
    script.onload = () => {
      const omise = (window as unknown as { Omise?: OmiseJs }).Omise;
      if (omise) resolve(omise);
      else reject(new Error("Omise.js missing"));
    };
    script.onerror = () => reject(new Error("Omise.js failed to load"));
    document.head.append(script);
  });
  loading.catch(() => { loading = null; });
  return loading;
}

/** Swap a card for a one-time token. The number goes from the browser straight to Omise. */
export async function tokenizeCard(publicKey: string, card: CardInput): Promise<string> {
  const omise = await load().catch(() => { throw new Error("โหลดระบบชำระเงินไม่ได้ ลองอีกครั้ง"); });
  omise.setPublicKey(publicKey);
  return new Promise((resolve, reject) => {
    omise.createToken("card", card, (status, response) => {
      if (status === 200 && response.id) resolve(response.id);
      else reject(new Error("ข้อมูลบัตรไม่ถูกต้อง ตรวจแล้วลองอีกครั้ง"));
    });
  });
}
