import { Suspense } from "react";
import { Header } from "@/components/header";

export default function DashLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <Suspense fallback={<div className="h-12 border-b border-stone-200 bg-white" />}>
        <Header />
      </Suspense>
      <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
    </>
  );
}
