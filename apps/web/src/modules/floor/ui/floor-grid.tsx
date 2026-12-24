import { groupByZone } from "@rm/restaurant";
import { EmptyState } from "@/components/ui";
import type { FloorSession, FloorTable } from "../schema";
import { TableTile } from "./table-tile";

export interface FloorGridProps {
  tables: FloorTable[];
  sessions: Map<string, FloorSession>;
  now: Date;
  isSelected: (table: FloorTable) => boolean;
  isDisabled: (table: FloorTable) => boolean;
  onTap: (table: FloorTable) => void;
  /** Free tables booked soon: table id → "HH:MM". */
  bookedAt?: ReadonlyMap<string, string>;
  /** First QR orders waiting for staff: session id → how many. */
  waitingOrders?: ReadonlyMap<string, number>;
}

export function FloorGrid({ tables, sessions, now, isSelected, isDisabled, onTap, bookedAt, waitingOrders }: FloorGridProps) {
  if (tables.length === 0) return <EmptyState title="ยังไม่มีโต๊ะในสาขานี้" />;
  return (
    <div className="space-y-6">
      {groupByZone(tables).map(({ zone, tables: zoneTables }) => (
        <section key={zone} aria-label={`โซน ${zone}`}>
          <h2 className="mb-2 text-sm font-medium text-stone-500">{zone}</h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {zoneTables.map((t) => (
              <li key={t.id}>
                <TableTile
                  table={t}
                  session={t.sessionId ? sessions.get(t.sessionId) : undefined}
                  now={now}
                  selected={isSelected(t)}
                  disabled={isDisabled(t)}
                  onTap={onTap}
                  bookedAt={bookedAt?.get(t.id)}
                  waitingOrders={t.sessionId ? waitingOrders?.get(t.sessionId) : undefined}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
