"use client";
import { useState, useTransition } from "react";
import { useSafeSignOut } from "@/hooks/use-safe-sign-out";
import { InstallDialog } from "@/modules/app-shell/install-dialog";
import { useInstall } from "@/modules/app-shell/hooks/use-install";
import { Avatar, DropdownMenu, Icon } from "./ui";

/** Avatar button with profile, notifications, help and sign-out. */
export function AccountMenu({ name, email, avatarUrl }: { name: string; email: string; avatarUrl: string | null }) {
  const [pending, start] = useTransition();
  const signOut = useSafeSignOut();
  const { installed, install } = useInstall();
  const [guide, setGuide] = useState(false);
  return (
    <>
      <DropdownMenu
        label="บัญชีของฉัน"
        triggerClassName="flex h-9 items-center gap-2 rounded-full py-0.5 pl-0.5 pr-2 hover:bg-stone-100 aria-expanded:bg-stone-100 pointer-coarse:h-11"
        trigger={
          <>
            <Avatar src={avatarUrl} name={name} size="sm" decorative />
            <span className="hidden max-w-40 truncate text-sm text-stone-700 md:inline">{name}</span>
            <Icon name="chevron-down" size={16} className="hidden text-stone-400 md:block" />
          </>
        }
        items={[
          { kind: "label", label: email },
          { kind: "link", label: "โปรไฟล์ของฉัน", href: "/me", icon: "user" },
          { kind: "link", label: "การแจ้งเตือน", href: "/notifications", icon: "bell" },
          { kind: "link", label: "ศูนย์ช่วยเหลือ", href: "/help", icon: "info" },
          ...(installed ? [] : [{ label: "ติดตั้งแอป", icon: "plus" as const, onSelect: () => void install().then((asked) => { if (!asked) setGuide(true); }) }]),
          { kind: "separator" },
          { label: pending ? "กำลังออกจากระบบ…" : "ออกจากระบบ", icon: "logout", tone: "danger", disabled: pending, onSelect: () => start(() => signOut()) },
        ]}
      />
      {guide && <InstallDialog onClose={() => setGuide(false)} />}
    </>
  );
}
