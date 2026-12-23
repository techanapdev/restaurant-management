// How long a sign-in lasts on a device, by who signed in. Supabase refreshes the session
// token on its own; this decides when that stops and the person has to sign in again.

import { ROLES, type AccessScope, type RoleKey } from '../rbac/index';

/** `long`: owners, managers and the setup team. `shift`: cashiers, waiters, kitchen and every PIN sign-in. */
export type SessionKind = 'long' | 'shift';

export interface SessionLife {
  kind: SessionKind;
  /** Seconds since 1970. */
  expiresAt: number;
}

const HOUR = 3600;
const DAY = 24 * HOUR;

/** `long` counts from the last use, so someone who opens the app every week never signs in again. */
export const LONG_IDLE_SECONDS = 30 * DAY;
/** `shift` counts from the sign-in: longer than any opening day, but over by the next one. */
export const SHIFT_SECONDS = 16 * HOUR;

/** Long for branch managers and up, the setup team, and people with no shop yet (about to open one). */
export function sessionKindFor(access: readonly AccessScope[], ctx: { isSetupTeam: boolean }): SessionKind {
  if (ctx.isSetupTeam || access.length === 0) return 'long';
  const rank = Math.max(0, ...access.map((s) => ROLES[s.role_key as RoleKey]?.rank ?? 0));
  return rank >= ROLES.branch_manager.rank ? 'long' : 'shift';
}

export function startSession(kind: SessionKind, nowSeconds: number): SessionLife {
  return { kind, expiresAt: nowSeconds + (kind === 'long' ? LONG_IDLE_SECONDS : SHIFT_SECONDS) };
}

export const formatSessionLife = (s: SessionLife) => `${s.kind}.${s.expiresAt}`;

export function parseSessionLife(value: string | undefined): SessionLife | null {
  const m = /^(long|shift)\.(\d{1,12})$/.exec(value ?? '');
  return m ? { kind: m[1] as SessionKind, expiresAt: Number(m[2]) } : null;
}

export type SessionStep = { kind: 'keep' } | { kind: 'renew'; life: SessionLife } | { kind: 'end' };

/** What to do with a signed-in request: carry on, push a long session's end back (once a day), or sign out. */
export function sessionStep(life: SessionLife | null, nowSeconds: number): SessionStep {
  // Signed in before this rule existed, or through a link in an email: start counting now.
  if (!life) return { kind: 'renew', life: startSession('long', nowSeconds) };
  if (life.expiresAt <= nowSeconds) return { kind: 'end' };
  if (life.kind === 'long' && life.expiresAt - nowSeconds < LONG_IDLE_SECONDS - DAY) {
    return { kind: 'renew', life: startSession('long', nowSeconds) };
  }
  return { kind: 'keep' };
}
