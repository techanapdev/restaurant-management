"use client";
import { liffSdkHost, type FlexMessage } from "@rm/platform/line";

/** The parts of LINE's LIFF SDK this app uses. */
export interface Liff {
  init(config: { liffId: string }): Promise<void>;
  isLoggedIn(): boolean;
  isInClient(): boolean;
  login(options?: { redirectUri?: string }): void;
  logout(): void;
  getIDToken(): string | null;
  isApiAvailable(name: "shareTargetPicker"): boolean;
  /** Resolves with a result once shared, with nothing when the person cancelled. */
  shareTargetPicker(messages: FlexMessage[], options?: { isMultiple?: boolean }): Promise<{ status: string } | void>;
}

/** LINE's own, or the stand-in on this machine (tools/line-mock). */
const SDK = `${liffSdkHost(process.env.NEXT_PUBLIC_LINE_MOCK_URL)}/liff/edge/2/sdk.js`;
let loading: Promise<Liff> | null = null;

/** Load LINE's SDK on the LIFF page only (the page's CSP allows its host) and start it. */
export function startLiff(liffId: string): Promise<Liff> {
  loading ??= new Promise<Liff>((resolve, reject) => {
    const get = () => (window as unknown as { liff?: Liff }).liff;
    const script = document.createElement("script");
    script.src = SDK;
    script.async = true;
    script.onload = () => {
      const liff = get();
      if (liff) resolve(liff);
      else reject(new Error("LIFF SDK missing"));
    };
    script.onerror = () => reject(new Error("LIFF SDK failed to load"));
    document.head.append(script);
  }).then(async (liff) => {
    await liff.init({ liffId });
    return liff;
  });
  // A failed start may be tried again.
  loading.catch(() => { loading = null; });
  return loading;
}
