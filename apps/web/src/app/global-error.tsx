"use client";
import { useReportError } from "@/modules/observability/hooks/use-report-error";

// Replaces the root layout when it fails, so globals.css and the font are not loaded: styles are inline.
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useReportError(error);
  const digest = error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : null;

  return (
    <html lang="th" style={{ colorScheme: "light" }}>
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#ffffff",
          color: "#161a18",
          fontFamily: "ui-sans-serif, system-ui, sans-serif",
          textAlign: "center",
        }}
      >
        <title>เกิดข้อผิดพลาด</title>
        <main style={{ padding: 24, maxWidth: 420 }}>
          <h1 style={{ fontSize: 18, fontWeight: 600, margin: 0 }}>เกิดข้อผิดพลาด</h1>
          <p style={{ fontSize: 14, color: "#5c635e", margin: "6px 0 0" }}>
            ระบบทำงานไม่สำเร็จ ลองใหม่อีกครั้ง หากยังไม่ได้ ให้แจ้งผู้ดูแลระบบ
          </p>
          <div style={{ marginTop: 24, display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => retry()}
              style={{ height: 40, padding: "0 16px", border: 0, borderRadius: 4, background: "#155c37", color: "#fff", fontSize: 15, fontWeight: 500, cursor: "pointer" }}
            >
              ลองใหม่
            </button>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- the root layout failed: a full reload is wanted. */}
            <a
              href="/"
              style={{ height: 40, padding: "0 16px", display: "inline-flex", alignItems: "center", border: "1px solid #c2c7c3", borderRadius: 4, background: "#fff", color: "#292524", fontSize: 15, fontWeight: 500, textDecoration: "none" }}
            >
              กลับหน้าหลัก
            </a>
          </div>
          {digest && <p style={{ marginTop: 24, fontSize: 12, color: "#757c77" }}>รหัสอ้างอิง {digest}</p>}
        </main>
      </body>
    </html>
  );
}
