import { Suspense } from "react";
import { Header } from "@/components/header";

export default function DashLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <Suspense fallback={<div className="h-14 border-b border-stone-200 bg-white pointer-coarse:h-16" />}>
        <Header />
      </Suspense>
      <main>{children}</main>
    </>
  );
}
