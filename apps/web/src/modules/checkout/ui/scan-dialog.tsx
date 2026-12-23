"use client";
import { useRef, useState } from "react";
import { formatScanCode, memberScanCode, SCAN_CODE_LENGTH, scanDigits } from "@rm/platform/membership";
import { QrScanner } from "@/components/qr-scanner";
import { Button, Dialog, Field, Input } from "@/components/ui";

/**
 * Take the QR from a customer's LINE member page: by camera, by a scanner that types
 * like a keyboard, or typed by hand. The code works once, so each is sent only once.
 */
export function ScanDialog({ onScan, onClose }: {
  /** Rejects with the reason to show. */
  onScan: (code: string) => Promise<void>;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Ready for a scanner that types; on a tablet the on-screen keyboard would cover the camera.
  const [focusInput] = useState(() => window.matchMedia("(pointer: fine)").matches);
  const sending = useRef(false);
  const lastRead = useRef("");

  async function send(code: string) {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      await onScan(code);
    } catch (err) {
      setError(err instanceof Error ? err.message : "สแกนไม่สำเร็จ ลองอีกครั้ง");
      setTyped("");
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  /** The camera sees the same QR many times a second: act once on each. */
  function read(text: string) {
    if (sending.current || text === lastRead.current) return;
    lastRead.current = text;
    const code = memberScanCode(text);
    if (code) void send(code);
    else setError("QR นี้ไม่ใช่ QR สมาชิก ให้ลูกค้าเปิดจากหน้าสมาชิกใน LINE");
  }

  function type(text: string) {
    const code = scanDigits(text);
    setTyped(code);
    if (code.length === SCAN_CODE_LENGTH) void send(code);
  }

  return (
    <Dialog open title="สแกน QR ลูกค้า" description="ลูกค้าเปิด QR จากหน้าสมาชิกใน LINE ของร้าน" onClose={onClose} size="sm">
      <div className="space-y-4">
        <QrScanner onRead={read} />
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (typed.length === SCAN_CODE_LENGTH) void send(typed); }}>
          <Field label="หรือพิมพ์เลข 8 หลักใต้ QR" className="min-w-0 flex-1">
            <Input autoFocus={focusInput} inputMode="numeric" autoComplete="off" placeholder="1234 5678" value={formatScanCode(typed)}
              onChange={(e) => type(e.target.value)} className="font-mono tracking-wider" />
          </Field>
          <Button type="submit" loading={busy} disabled={typed.length !== SCAN_CODE_LENGTH}>ใช้</Button>
        </form>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      </div>
    </Dialog>
  );
}
