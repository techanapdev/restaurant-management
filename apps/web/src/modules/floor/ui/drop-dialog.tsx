import type { FloorCommand } from "@rm/restaurant";
import { Button, Dialog } from "@/components/ui";

export interface DropOption {
  command: FloorCommand;
  title: string;
  detail: string;
}

/** One table was dropped on another: say what that will do, and let staff choose or back out. */
export function DropDialog({ from, to, options, busy, onChoose, onClose }: {
  from: string;
  to: string;
  options: DropOption[];
  busy: boolean;
  onChoose: (command: FloorCommand) => void;
  onClose: () => void;
}) {
  return (
    <Dialog open size="sm" title={`${from} → ${to}`} onClose={onClose}>
      <div className="grid gap-2">
        {options.map((o, i) => (
          <Button key={o.command.kind} variant={i === 0 ? "primary" : "secondary"} disabled={busy} onClick={() => onChoose(o.command)}
            className="h-auto w-full flex-col items-start gap-0.5 whitespace-normal py-3 text-left pointer-coarse:h-auto">
            <span>{o.title}</span>
            <span className="text-sm font-normal opacity-80">{o.detail}</span>
          </Button>
        ))}
        <Button variant="ghost" onClick={onClose}>ยกเลิก</Button>
      </div>
    </Dialog>
  );
}
