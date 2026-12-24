import type { AiChangeRoom } from "@rm/restaurant";

/** The room as it would be made: tables with their labels, seen from above. */
export function RoomPreview({ name, room }: { name: string; room: AiChangeRoom }) {
  return (
    <figure className="max-w-lg space-y-2">
      <svg viewBox={`0 0 ${room.width} ${room.height}`} role="img" aria-label={`ผัง ${name} ${room.tables.length} โต๊ะ`} className="w-full rounded-md border border-stone-300 bg-stone-50">
        {room.elements.map((e, i) => (
          <g key={i}>
            <rect x={e.x - e.w / 2} y={e.y - e.h / 2} width={e.w} height={e.h} className="fill-stone-200" />
            <text x={e.x} y={e.y} textAnchor="middle" dominantBaseline="central" fontSize={28} className="fill-stone-600">{e.label}</text>
          </g>
        ))}
        {room.tables.map((t) => (
          <g key={t.label}>
            <rect x={t.x - t.w / 2} y={t.y - t.h / 2} width={t.w} height={t.h} rx={t.shape === "round" ? t.w / 2 : 8} strokeWidth={3} className="fill-white stroke-stone-400" />
            <text x={t.x} y={t.y} textAnchor="middle" dominantBaseline="central" fontSize={28} className="fill-stone-900">{t.label}</text>
          </g>
        ))}
      </svg>
      <figcaption className="text-sm text-stone-600">กว้าง {room.width / 100} ม. ลึก {room.height / 100} ม. ย้ายโต๊ะได้ในหน้าผังร้านหลังอนุมัติ</figcaption>
    </figure>
  );
}
