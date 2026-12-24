import { Badge } from "@/components/ui";
import { date, time } from "@/lib/format";
import type { ShopImport } from "../schema";
import { Disclosure } from "./disclosure";
import { ImportResult } from "./import-result";
import { SOURCE } from "./labels";

/** Imports that are over. */
export function ImportHistory({ imports }: { imports: ShopImport[] }) {
  return (
    <ul className="divide-y divide-stone-100">
      {imports.map((i) => {
        const title = (
          <span className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-medium text-stone-900">{SOURCE[i.source].label}</span>
            <span className="text-sm text-stone-600">{date(i.createdAt)} {time(i.createdAt)} · {i.by}</span>
            <Badge tone={i.status === "done" ? "success" : "neutral"}>{i.status === "done" ? "นำเข้าแล้ว" : "ยกเลิก"}</Badge>
          </span>
        );
        return (
          <li key={i.id} className="py-1">
            {i.status === "done" ? <Disclosure summary={title}><div className="pb-3 pt-1"><ImportResult {...i} /></div></Disclosure> : <div className="pl-6">{title}</div>}
          </li>
        );
      })}
    </ul>
  );
}
