import { Suspense } from "react";
import type { Metadata } from "next";
import { PageHeader, Skeleton } from "@/components/ui";
import { HelpCenter } from "@/modules/help/ui/help-center";

export const metadata: Metadata = { title: "ศูนย์ช่วยเหลือ" };

export default function HelpPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <PageHeader title="ศูนย์ช่วยเหลือ" description="ระบบทำอะไรได้บ้าง และทำอย่างไรทีละขั้น" />
      <Suspense fallback={<Skeleton className="h-96" />}>
        <HelpCenter />
      </Suspense>
    </div>
  );
}
