"use client";
import { useMemberRequests } from "./hooks/use-member-requests";
import { MemberRequestMenu } from "./ui/member-request-menu";

/** Container: wires a member's data-request actions (member.manage) to the row menu. */
export function MemberRequests({ customerId, name }: { customerId: string; name: string }) {
  const { busy, exportData, erase } = useMemberRequests({ id: customerId, name });
  return <MemberRequestMenu name={name} busy={busy} onExport={() => void exportData()} onErase={() => void erase()} />;
}
