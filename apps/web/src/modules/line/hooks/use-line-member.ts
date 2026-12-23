"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { referralFromQuery } from "@rm/platform/line";
import { failureStatus } from "@/lib/api/client";
import * as lineApi from "../api-client";
import { startLiff, type Liff } from "../lib/liff-sdk";
import type { LineMember, MemberUpdate } from "../schema";

export type LineSession =
  | { kind: "loading" }
  /** Opened in an ordinary browser: they sign in with LINE first. */
  | { kind: "signed-out" }
  | { kind: "failed"; message: string; expired: boolean }
  | { kind: "ready"; member: LineMember | null };

const REF_KEY = "liff-ref";

/** Starts LIFF, finds the member, and runs their changes. `invitedBy` is the code in the link, if any. */
export function useLineMember(tenantId: string, liffId: string) {
  const liff = useRef<Liff | null>(null);
  const [session, setSession] = useState<LineSession>({ kind: "loading" });
  const [invitedBy, setInvitedBy] = useState<string | null>(null);
  const [canShare, setCanShare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let gone = false;
    (async () => {
      const sdk = await startLiff(liffId).catch(() => null);
      if (gone) return;
      if (!sdk) return setSession({ kind: "failed", message: "เปิดหน้านี้ผ่าน LINE ไม่สำเร็จ ลองอีกครั้ง", expired: false });
      liff.current = sdk;
      // Read after init (LINE's second redirect has unpacked the link). Signing in
      // with LINE leaves this page, so the code waits in this tab's storage.
      const ref = referralFromQuery(window.location.search) ?? sessionStorage.getItem(REF_KEY);
      if (ref) sessionStorage.setItem(REF_KEY, ref);
      setInvitedBy(ref);
      if (!sdk.isLoggedIn()) return setSession({ kind: "signed-out" });
      const token = sdk.getIDToken();
      if (!token) return setSession({ kind: "failed", message: "ร้านยังตั้งค่า LINE ไม่ครบ (ต้องเปิด scope openid)", expired: false });
      try {
        const member = await lineApi.fetchMe(tenantId, token);
        if (gone) return;
        setCanShare(sdk.isApiAvailable("shareTargetPicker"));
        setSession({ kind: "ready", member });
      } catch (err) {
        if (gone) return;
        setSession({ kind: "failed", message: err instanceof Error ? err.message : "โหลดข้อมูลสมาชิกไม่สำเร็จ", expired: failureStatus(err) === 401 });
      }
    })();
    return () => { gone = true; };
  }, [tenantId, liffId, attempt]);

  const signIn = useCallback(() => liff.current?.login({ redirectUri: window.location.href }), []);

  /** Try again; an expired sign-in (LINE's lasts an hour) starts over. */
  function retry() {
    const expired = session.kind === "failed" && session.expired;
    if (expired && liff.current) {
      if (!liff.current.isInClient()) liff.current.logout();
      window.location.reload();
      return;
    }
    setSession({ kind: "loading" });
    setAttempt((n) => n + 1);
  }

  /** Run a change with a fresh ID token; resolves false when it failed (the message is in `error`). */
  async function change(run: (idToken: string) => Promise<MemberUpdate>): Promise<boolean> {
    const token = liff.current?.getIDToken();
    if (busy || !token) return false;
    setBusy(true);
    setError(null);
    try {
      const { member, problem } = await run(token);
      setSession({ kind: "ready", member });
      setError(problem);
      return problem === null;
    } catch (err) {
      if (failureStatus(err) === 401) setSession({ kind: "failed", message: (err as Error).message, expired: true });
      else setError(err instanceof Error ? err.message : "ทำรายการไม่สำเร็จ");
      return false;
    } finally {
      setBusy(false);
    }
  }

  /** Ask for something with a fresh ID token; rejects with the reason. */
  const ask = useCallback(async <T,>(run: (idToken: string) => Promise<T>): Promise<T> => {
    const token = liff.current?.getIDToken();
    if (!token) throw new Error("เข้าสู่ระบบ LINE อีกครั้ง");
    try {
      return await run(token);
    } catch (err) {
      if (failureStatus(err) === 401) setSession({ kind: "failed", message: (err as Error).message, expired: true });
      throw err;
    }
  }, []);

  /** The invitation was used, or can't be: stop offering it. */
  const dropInvite = useCallback(() => {
    sessionStorage.removeItem(REF_KEY);
    setInvitedBy(null);
  }, []);

  return { session, liff, invitedBy, dropInvite, canShare, busy, error, setError, signIn, retry, change, ask };
}
