"use client";

import { useEffect } from "react";
import { Button, Icon } from "@/components/ui";
import { StatusView } from "@/components/status-view";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  const digest = error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : null;

  return (
    <StatusView
      icon="alert"
      title="เกิดข้อผิดพลาด"
      actions={
        <Button onClick={() => retry()}>
          <Icon name="refresh" size={16} />
          ลองใหม่
        </Button>
      }
      footnote={digest && <>รหัสอ้างอิง {digest}</>}
    >
      ระบบทำงานไม่สำเร็จ ลองใหม่อีกครั้ง หากยังไม่ได้ ให้แจ้งผู้ดูแลระบบ
    </StatusView>
  );
}
