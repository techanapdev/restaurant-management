"use client";

import { Button, Icon } from "@/components/ui";
import { StatusView } from "@/components/status-view";
import { useReportError } from "@/modules/observability/hooks/use-report-error";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useReportError(error);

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
