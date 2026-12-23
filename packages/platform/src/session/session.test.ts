import { describe, expect, it } from 'vitest';
import type { AccessScope } from '../rbac/index';
import {
  LONG_IDLE_SECONDS, SHIFT_SECONDS, formatSessionLife, parseSessionLife, sessionKindFor, sessionStep, startSession,
} from './index';

const scope = (role_key: string, branch_id: string | null = 'b1'): AccessScope =>
  ({ tenant_id: 't', tenant_name: 'T', branch_id, branch_name: null, role_key, via_grant_id: null, permissions: [] });
const NOW = 1_800_000_000;
const DAY = 86_400;

describe('sessionKindFor', () => {
  it.each(['owner', 'brand_manager', 'area_manager', 'branch_manager'])('%s stays signed in', (role) =>
    expect(sessionKindFor([scope(role)], { isSetupTeam: false })).toBe('long'));
  it.each(['cashier', 'waiter', 'kitchen'])('%s signs in each day', (role) =>
    expect(sessionKindFor([scope(role)], { isSetupTeam: false })).toBe('shift'));
  it('takes the highest role held', () =>
    expect(sessionKindFor([scope('cashier'), scope('branch_manager', 'b2')], { isSetupTeam: false })).toBe('long'));
  it('is long for the setup team and for someone with no shop yet', () => {
    expect(sessionKindFor([scope('cashier')], { isSetupTeam: true })).toBe('long');
    expect(sessionKindFor([], { isSetupTeam: false })).toBe('long');
  });
});

describe('sessionStep', () => {
  it('ends a shift at its fixed time, however much it was used', () => {
    const s = startSession('shift', NOW);
    expect(sessionStep(s, NOW + SHIFT_SECONDS - 1)).toEqual({ kind: 'keep' });
    expect(sessionStep(s, NOW + SHIFT_SECONDS)).toEqual({ kind: 'end' });
  });
  it('pushes a long session back once a day of use, and ends it after 30 idle days', () => {
    const s = startSession('long', NOW);
    expect(sessionStep(s, NOW + 60)).toEqual({ kind: 'keep' });
    expect(sessionStep(s, NOW + 2 * DAY)).toEqual({ kind: 'renew', life: { kind: 'long', expiresAt: NOW + 2 * DAY + LONG_IDLE_SECONDS } });
    expect(sessionStep(s, NOW + LONG_IDLE_SECONDS)).toEqual({ kind: 'end' });
  });
  it('starts counting for a session with no mark', () =>
    expect(sessionStep(null, NOW)).toEqual({ kind: 'renew', life: startSession('long', NOW) }));
});

it('reads back what it writes and nothing else', () => {
  const s = startSession('shift', NOW);
  expect(parseSessionLife(formatSessionLife(s))).toEqual(s);
  for (const bad of [undefined, '', 'long', 'forever.1', 'long.-5', 'long.1e9', 'shift.12;x']) expect(parseSessionLife(bad)).toBeNull();
});
