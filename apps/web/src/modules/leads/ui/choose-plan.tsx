"use client";

import { cn } from "@/lib/cn";
import { CHOOSE_PLAN_EVENT } from "./lead-form";

/**
 * "ให้ทีมงานติดต่อกลับ" under a plan: scrolls to the contact form and picks the plan
 * there. Without JavaScript it is still a plain link to the form.
 */
export function ChoosePlan({ planKey, children }: { planKey: string; children: React.ReactNode }) {
  return (
    <a
      href="#contact"
      onClick={() => window.dispatchEvent(new CustomEvent(CHOOSE_PLAN_EVENT, { detail: planKey }))}
      className={cn("mt-2 flex h-9 w-full items-center justify-center rounded-lg text-sm font-medium text-brand-800 hover:bg-brand-50",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600")}
    >
      {children}
    </a>
  );
}
