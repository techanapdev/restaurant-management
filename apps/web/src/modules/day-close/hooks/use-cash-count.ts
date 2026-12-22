"use client";
import { useState } from "react";
import { BANKNOTES, type Banknote, type Satang, baht, countToJson, countTotal } from "@rm/restaurant";

export type CountMode = "total" | "notes";

export interface CashCountState {
  mode: CountMode;
  total: string;
  notes: Partial<Record<Banknote, string>>;
  coins: string;
}

const EMPTY: CashCountState = { mode: "notes", total: "", notes: {}, coins: "" };

/** Parse a typed baht amount; null when blank or not a valid non-negative number. */
export function parseBaht(s: string): Satang | null {
  const t = s.replace(/,/g, "").trim();
  if (t === "" || !/^\d+(\.\d{0,2})?$/.test(t)) return null;
  return baht(Number(t));
}

const NONE = { counted: null, denominations: null } as const;

/** Counted total (satang) and stored denominations for what was typed; null while invalid or blank. */
export function deriveCount(state: CashCountState): { counted: Satang | null; denominations: Record<string, number> | null } {
  if (state.mode === "total") return { counted: parseBaht(state.total), denominations: null };
  const notes: Partial<Record<Banknote, number>> = {};
  let any = false;
  for (const n of BANKNOTES) {
    const raw = state.notes[n]?.trim() ?? "";
    if (raw === "") continue;
    if (!/^\d{1,5}$/.test(raw)) return NONE;
    notes[n] = Number(raw);
    any = true;
  }
  const coinsBlank = state.coins.trim() === "";
  const coins = coinsBlank ? 0 : parseBaht(state.coins);
  if (coins === null || (!any && coinsBlank)) return NONE;
  const count = { notes, coins };
  return { counted: countTotal(count), denominations: countToJson(count) };
}

/**
 * The cash count being typed: either one total or notes by denomination plus
 * coins. `counted` is null until something valid is entered.
 */
export function useCashCount() {
  const [state, setState] = useState<CashCountState>(EMPTY);
  return { state, setState, reset: () => setState(EMPTY), ...deriveCount(state) };
}
