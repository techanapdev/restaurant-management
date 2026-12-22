"use client";
import { ConfirmProvider } from "./ui/confirm";
import { ToastProvider } from "./ui/toast";

/** App-wide client providers: toasts and the shared confirmation dialog. */
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <ConfirmProvider>{children}</ConfirmProvider>
    </ToastProvider>
  );
}
