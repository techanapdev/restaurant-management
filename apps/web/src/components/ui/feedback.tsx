import { cn } from "@/lib/cn";
import { Icon, type IconName } from "./icon";

export const Skeleton = ({ className }: { className?: string }) => (
  <div aria-hidden className={cn("h-40 animate-pulse rounded-xl bg-stone-100", className)} />
);

export function EmptyState({ title, children, icon = "grid", action }: {
  title: string;
  children?: React.ReactNode;
  icon?: IconName;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <Icon name={icon} size={24} className="mb-3 text-stone-400" />
      <p className="font-medium text-stone-800">{title}</p>
      {children && <div className="mt-1 max-w-sm text-sm text-stone-600">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorNotice({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800">
      <Icon name="alert" size={18} className="mt-px text-red-600" />
      <span className="flex-1">{message}</span>
      {onRetry && (
        <button type="button" onClick={onRetry} className="font-medium underline underline-offset-2 hover:text-red-900">ลองใหม่</button>
      )}
    </div>
  );
}
