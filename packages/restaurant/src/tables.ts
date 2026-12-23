/** Time facts about a seated table, for floor tiles and buffet timers. */
export interface SessionClock {
  /** Minutes since the party was seated. */
  seatedMinutes: number;
  /** Minutes left on a buffet; negative when over; null when not time-limited. */
  remainingMinutes: number | null;
  state: 'ok' | 'ending' | 'overdue';
}

/** A buffet counts as "ending" in its last 15 minutes. */
export const ENDING_SOON_MINUTES = 15;

export function sessionClock(openedAt: string | Date, dueAt: string | Date | null, now: Date = new Date()): SessionClock {
  const seatedMinutes = Math.max(0, Math.floor((now.getTime() - new Date(openedAt).getTime()) / 60_000));
  if (!dueAt) return { seatedMinutes, remainingMinutes: null, state: 'ok' };
  const remainingMinutes = Math.ceil((new Date(dueAt).getTime() - now.getTime()) / 60_000);
  const state = remainingMinutes < 0 ? 'overdue' : remainingMinutes <= ENDING_SOON_MINUTES ? 'ending' : 'ok';
  return { seatedMinutes, remainingMinutes, state };
}

/** Group floor tables by zone in first-seen order (the server already sorts zoneless tables last). */
export function groupByZone<T extends { zone: string | null }>(tables: readonly T[], noZoneLabel = 'อื่น ๆ') {
  const zones = new Map<string, T[]>();
  for (const t of tables) {
    const key = t.zone ?? noZoneLabel;
    zones.set(key, [...(zones.get(key) ?? []), t]);
  }
  return [...zones.entries()].map(([zone, items]) => ({ zone, tables: items }));
}

/**
 * What the floor screen is doing. Taps on tables mean different things per
 * mode, decided by `floorTap` so the screen itself holds no rules.
 */
export type FloorMode =
  | { kind: 'idle'; selectedSessionId: string | null }
  | { kind: 'seat'; tableIds: string[] }
  | { kind: 'add'; sessionId: string }
  | { kind: 'merge'; targetId: string }
  /** Waiting for the free table that replaces `fromTableId`. */
  | { kind: 'move'; sessionId: string; fromTableId: string };

export type FloorCommand =
  | { kind: 'addTable'; sessionId: string; tableId: string }
  | { kind: 'merge'; targetId: string; sourceId: string }
  | { kind: 'moveTable'; sessionId: string; fromTableId: string; toTableId: string };

export interface TappedTable {
  id: string;
  /** Open session at the table, or null when free. */
  sessionId: string | null;
}

export const IDLE: FloorMode = { kind: 'idle', selectedSessionId: null };

/** Next mode after tapping a table, plus a command to send to the server, if any. */
export function floorTap(mode: FloorMode, table: TappedTable): { mode: FloorMode; command: FloorCommand | null } {
  const stay = { mode, command: null };
  switch (mode.kind) {
    case 'idle':
      if (!table.sessionId) return { mode: { kind: 'seat', tableIds: [table.id] }, command: null };
      return {
        mode: { kind: 'idle', selectedSessionId: mode.selectedSessionId === table.sessionId ? null : table.sessionId },
        command: null,
      };
    case 'seat': {
      if (table.sessionId) return stay;
      const tableIds = mode.tableIds.includes(table.id)
        ? mode.tableIds.filter((id) => id !== table.id)
        : [...mode.tableIds, table.id];
      return { mode: tableIds.length ? { kind: 'seat', tableIds } : IDLE, command: null };
    }
    case 'add':
      if (table.sessionId) return stay;
      return {
        mode: { kind: 'idle', selectedSessionId: mode.sessionId },
        command: { kind: 'addTable', sessionId: mode.sessionId, tableId: table.id },
      };
    case 'move':
      if (table.sessionId) return stay;
      return {
        mode: { kind: 'idle', selectedSessionId: mode.sessionId },
        command: { kind: 'moveTable', sessionId: mode.sessionId, fromTableId: mode.fromTableId, toTableId: table.id },
      };
    case 'merge':
      if (!table.sessionId || table.sessionId === mode.targetId) return stay;
      return {
        mode: { kind: 'idle', selectedSessionId: mode.targetId },
        command: { kind: 'merge', targetId: mode.targetId, sourceId: table.sessionId },
      };
  }
}

/** What dropping one table on another can mean; the first choice is the likeliest. */
export type DropChoice =
  | { kind: 'command'; command: FloorCommand }
  /** Two free tables: seat a new party at both. */
  | { kind: 'seat'; tableIds: string[] };

/**
 * Drag a table onto another on the live floor. A party goes to a free table (move, or keep both);
 * a free table goes to a party (add); two parties become one (merge into where it was dropped).
 */
export function floorDrop(from: TappedTable, to: TappedTable): DropChoice[] {
  const cmd = (command: FloorCommand): DropChoice => ({ kind: 'command', command });
  if (from.id === to.id) return [];
  if (from.sessionId && to.sessionId) {
    return from.sessionId === to.sessionId ? [] : [cmd({ kind: 'merge', targetId: to.sessionId, sourceId: from.sessionId })];
  }
  if (from.sessionId) {
    return [
      cmd({ kind: 'moveTable', sessionId: from.sessionId, fromTableId: from.id, toTableId: to.id }),
      cmd({ kind: 'addTable', sessionId: from.sessionId, tableId: to.id }),
    ];
  }
  if (to.sessionId) return [cmd({ kind: 'addTable', sessionId: to.sessionId, tableId: from.id })];
  return [{ kind: 'seat', tableIds: [from.id, to.id] }];
}
