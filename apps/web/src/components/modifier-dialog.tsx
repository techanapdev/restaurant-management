"use client";
import { useState } from "react";
import {
  checkModifierChoice, chosenModifiers, formatTHB, groupRule, modifiersPrice, toggleModifier,
  type ChosenModifier, type ModifierGroup, type Satang,
} from "@rm/restaurant";
import { Button, Dialog } from "@/components/ui";
import { cn } from "@/lib/cn";

/**
 * Choose an item's options (sweetness, toppings…) before adding it. Shared by
 * the POS and customer QR ordering; the database checks the same rules.
 * Mount it with a `key` per item so each opening starts empty.
 */
export function ModifierDialog({ open, itemName, basePrice, groups, onConfirm, onClose, size = "md" }: {
  open: boolean;
  itemName: string;
  basePrice: Satang;
  groups: ModifierGroup[];
  onConfirm: (mods: ChosenModifier[]) => void;
  onClose: () => void;
  /** "lg" for touch screens used by customers. */
  size?: "md" | "lg";
}) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [tried, setTried] = useState(false);
  const errors = checkModifierChoice(groups, chosen);
  const valid = Object.keys(errors).length === 0;
  const total = basePrice + modifiersPrice(chosenModifiers(groups, chosen));

  return (
    <Dialog open={open} title={itemName} onClose={onClose}>
      <div className="max-h-[60vh] space-y-5 overflow-y-auto">
        {groups.map((g) => {
          const single = g.maxSelect === 1;
          return (
            <fieldset key={g.id}>
              <legend className="flex w-full items-baseline justify-between gap-2">
                <span className="font-medium">{g.name}</span>
                <span className={cn("text-xs", tried && errors[g.id] ? "font-medium text-red-700" : "text-stone-500")}>{groupRule(g)}</span>
              </legend>
              <div className="mt-2 grid gap-2">
                {g.options.map((o) => {
                  const on = chosen.includes(o.id);
                  return (
                    <label key={o.id}
                      className={cn("flex cursor-pointer items-center gap-3 rounded-lg px-3 ring-1",
                        size === "lg" ? "h-14" : "h-11",
                        on ? "bg-brand-50 ring-brand-600" : "ring-stone-200 hover:bg-stone-50")}>
                      <input type={single ? "radio" : "checkbox"} name={g.id} checked={on}
                        onChange={() => setChosen((c) => toggleModifier(g, c, o.id))}
                        onClick={(e) => {
                          // A second tap on a chosen radio clears it (optional single-choice groups).
                          if (single && on) { e.preventDefault(); setChosen((c) => toggleModifier(g, c, o.id)); }
                        }}
                        className="size-5 accent-brand-700" />
                      <span className="flex-1">{o.name}</span>
                      {o.price > 0 && <span className="text-sm tabular-nums text-stone-600">+{formatTHB(o.price)}</span>}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          );
        })}
      </div>
      <div className="mt-5 space-y-2">
        {tried && !valid && <p role="alert" className="text-sm text-red-700">{Object.values(errors)[0]}</p>}
        <Button size={size === "lg" ? "lg" : "md"} className="w-full" onClick={() => {
          setTried(true);
          if (valid) onConfirm(chosenModifiers(groups, chosen));
        }}>
          เพิ่มลงรายการ · {formatTHB(total)}
        </Button>
      </div>
    </Dialog>
  );
}
