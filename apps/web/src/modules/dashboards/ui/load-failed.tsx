"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { ErrorNotice } from "@/components/ui";

/** A section whose data could not be read: says which, and reloads the server data on retry. */
export function LoadFailed({ what }: { what: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <ErrorNotice
      message={pending ? `กำลังโหลด${what}ใหม่…` : `โหลด${what}ไม่สำเร็จ ลองใหม่อีกครั้ง หากยังไม่ได้ ให้แจ้งทีมพัฒนา`}
      onRetry={pending ? undefined : () => start(() => router.refresh())}
    />
  );
}
