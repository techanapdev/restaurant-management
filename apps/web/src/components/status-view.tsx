import { Icon, LinkButton, type IconName } from "@/components/ui";

/** Full-width message for not-found and error pages: icon, title, short text, actions. */
export function StatusView({ icon, title, children, actions, footnote }: {
  icon: IconName;
  title: string;
  children?: React.ReactNode;
  actions?: React.ReactNode;
  footnote?: React.ReactNode;
}) {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center px-6 py-16 text-center">
      <span className="mb-4 grid size-12 place-items-center rounded-full bg-stone-100 text-stone-500">
        <Icon name={icon} size={24} />
      </span>
      <h1 className="text-lg font-semibold text-stone-900">{title}</h1>
      {children && <p className="mt-1.5 text-sm text-stone-500">{children}</p>}
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
        {actions}
        <LinkButton href="/" variant={actions ? "secondary" : "primary"}>กลับหน้าหลัก</LinkButton>
      </div>
      {footnote && <p className="mt-6 text-xs text-stone-400">{footnote}</p>}
    </div>
  );
}

export function NotFoundView() {
  return (
    <StatusView icon="search" title="ไม่พบหน้านี้">
      หน้านี้อาจถูกย้ายหรือไม่มีอยู่ หรือคุณไม่มีสิทธิ์เปิดหน้านี้
    </StatusView>
  );
}
