"use client";
import { useTransition } from "react";
import { useSafeSignOut } from "@/hooks/use-safe-sign-out";
import { Button, Icon } from "./ui";

/** Hand the device to the next person: signs out, back to the PIN screen on a registered device. */
export function SwitchUser({ dark }: { dark?: boolean }) {
  const [pending, start] = useTransition();
  const signOut = useSafeSignOut();
  return (
    <Button size="sm" variant="ghost" disabled={pending} onClick={() => start(signOut)}
      className={dark ? "text-stone-200! hover:bg-stone-800!" : undefined}>
      <Icon name="users" size={16} />สลับผู้ใช้
    </Button>
  );
}
