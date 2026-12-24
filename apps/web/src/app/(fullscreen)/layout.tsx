import { AppRuntime } from "@/modules/app-shell/app-runtime";

/** Full-screen device apps (POS, kitchen display): no dashboard chrome. */
export default function FullscreenLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <main className="min-h-dvh">{children}</main>
      <AppRuntime />
    </>
  );
}
