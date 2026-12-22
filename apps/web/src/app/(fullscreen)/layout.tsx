/** Full-screen device apps (POS, kitchen display): no dashboard chrome. */
export default function FullscreenLayout({ children }: LayoutProps<"/">) {
  return <main className="min-h-dvh">{children}</main>;
}
