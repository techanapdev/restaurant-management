import { bounds, type PlanElement } from "@rm/restaurant";
import type { FloorAsset } from "../../schema";
import { ELEMENTS } from "./element-kinds";
import { fixtureIcon } from "./fixture-icons";

const LINE = "#9aa29d";
const SOFT = "#eef1ef";
const INK = "#5c635e";

const at = (b: { x: number; y: number; rotation: number }) => `translate(${b.x} ${b.y}) rotate(${b.rotation})`;

/** One thing on the plan, drawn so it can be told apart without reading: seen from above, 1 unit = 1 cm. */
export function FixtureArt({ element: e, asset }: { element: PlanElement; asset?: FloorAsset }) {
  if (e.kind === "label") {
    return <text x={e.x} y={e.y} textAnchor="middle" dominantBaseline="central" fontSize={Math.max(20, Math.min(44, e.h * 0.7))} fill={INK}>{e.label}</text>;
  }
  const icon = e.kind === "custom" ? fixtureIcon(asset?.icon) : fixtureIcon(ELEMENTS[e.kind].icon);
  const name = e.label ?? (e.kind === "custom" ? (asset?.name ?? null) : null);
  const picture = e.kind === "custom" && asset?.imageUrl;
  return (
    <>
      <g transform={at(e)}><Shape element={e} asset={asset} /></g>
      {!picture && (icon || name) && e.kind !== "zone" && e.kind !== "wall" && <Caption element={e} icon={icon} name={name} />}
    </>
  );
}

function Shape({ element: e, asset }: { element: PlanElement; asset?: FloorAsset }) {
  const { w, h } = e;
  const x = -w / 2, y = -h / 2;
  switch (e.kind) {
    case "zone":
      return <rect x={x} y={y} width={w} height={h} rx={10} fill={e.color ?? "#e0f2fe"} fillOpacity={0.22} stroke={e.color ?? "#e0f2fe"} strokeWidth={3} />;
    case "wall":
      return <rect x={x} y={y} width={w} height={h} rx={Math.min(4, h / 2)} fill="#757c77" />;
    case "window":
      // Drawn along its longer side, so one set in a side wall works without rotating it.
      if (h > w) return <g transform="rotate(90)"><Shape element={{ ...e, w: h, h: w }} asset={asset} /></g>;
      return (
        <>
          <rect x={x} y={y} width={w} height={h} fill="#ffffff" stroke={LINE} strokeWidth={2} />
          <line x1={x} x2={-x} y1={0} y2={0} stroke={LINE} strokeWidth={2} />
        </>
      );
    case "door": {
      if (h > w) return <g transform="rotate(90)"><Shape element={{ ...e, w: h, h: w }} asset={asset} /></g>;
      // The usual plan symbol: a gap in the wall, the open leaf and its swing.
      return (
        <>
          <rect x={x} y={y} width={w} height={h} fill="#ffffff" />
          <path d={`M${x} ${y} V${y - w * 0.8} A${w * 0.8} ${w * 0.8} 0 0 1 ${x + w * 0.8} ${y}`} fill="none" stroke={LINE} strokeWidth={2} strokeDasharray="6 5" />
          <line x1={x} x2={x} y1={y + h} y2={y - w * 0.8} stroke={INK} strokeWidth={5} strokeLinecap="round" />
        </>
      );
    }
    case "pillar":
      return <rect x={x} y={y} width={w} height={h} rx={4} fill="#9aa29d" />;
    case "stairs": {
      const steps = Math.max(2, Math.round(h / 28));
      return (
        <>
          <rect x={x} y={y} width={w} height={h} rx={4} fill={SOFT} />
          {Array.from({ length: steps - 1 }, (_, i) => (
            <line key={i} x1={x} x2={-x} y1={y + (h * (i + 1)) / steps} y2={y + (h * (i + 1)) / steps} stroke="#c2c7c3" strokeWidth={2} />
          ))}
          <path d={`M0 ${-y - 14} V${y + 18} m-12 12 l12 -12 l12 12`} fill="none" stroke={INK} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
        </>
      );
    }
    case "plant": {
      const r = Math.min(w, h) / 2;
      return (
        <g fill="#a9cbb4">
          {[0, 60, 120, 180, 240, 300].map((a) => (
            <ellipse key={a} cx={0} cy={-r * 0.55} rx={r * 0.3} ry={r * 0.45} transform={`rotate(${a})`} />
          ))}
          <circle r={r * 0.28} fill="#6fa583" />
        </g>
      );
    }
    case "sofa": {
      const back = Math.min(24, h * 0.3), arm = Math.min(20, w * 0.12);
      const seats = Math.max(1, Math.round((w - arm * 2) / 65));
      const each = (w - arm * 2) / seats;
      return (
        <>
          <rect x={x} y={y} width={w} height={h} rx={14} fill="#c2c7c3" />
          {Array.from({ length: seats }, (_, i) => (
            <rect key={i} x={x + arm + each * i + 2} y={y + back} width={each - 4} height={h - back - 6} rx={8} fill={SOFT} />
          ))}
        </>
      );
    }
    case "screen":
      return (
        <>
          <rect x={x} y={y} width={w} height={h} rx={3} fill="#383e3a" />
          <path d={`M${x + w * 0.1} ${-y + 6} L${x - w * 0.05} ${-y + 36} M${-x - w * 0.1} ${-y + 6} L${-x + w * 0.05} ${-y + 36}`} stroke="#c2c7c3" strokeWidth={3} strokeLinecap="round" />
        </>
      );
    case "custom": {
      if (asset?.imageUrl) return <image href={asset.imageUrl} x={x} y={y} width={w} height={h} preserveAspectRatio="xMidYMid meet" />;
      const fill = asset?.color ?? SOFT;
      return asset?.shape === "round"
        ? <ellipse rx={w / 2} ry={h / 2} fill={fill} />
        : <rect x={x} y={y} width={w} height={h} rx={10} fill={fill} />;
    }
    default:
      return <rect x={x} y={y} width={w} height={h} rx={10} fill={SOFT} />;
  }
}

/** Icon and name, upright whatever the rotation, arranged to fit the space the thing takes. */
function Caption({ element: e, icon, name }: { element: PlanElement; icon: string | null; name: string | null }) {
  const b = bounds(e);
  const w = b.maxX - b.minX, h = b.maxY - b.minY;
  const thin = Math.min(w, h) < 45;
  const chars = name ? [...name].length : 0;
  const font = Math.max(16, Math.min(26, h * 0.3, (w * 1.6) / Math.max(4, chars)));
  const stacked = h >= 95;
  const size = Math.max(22, Math.min(stacked ? 54 : 34, Math.min(w, h) * 0.5));
  const glyph = (cx: number, cy: number) => (
    <path d={icon!} transform={`translate(${cx - size / 2} ${cy - size / 2}) scale(${size / 24})`}
      fill="none" stroke={INK} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
  );
  const text = (x: number, y: number, anchor: "middle" | "start" = "middle") => (
    <text x={x} y={y} textAnchor={anchor} dominantBaseline="central" fontSize={thin ? 22 : font} fill={INK}>{name}</text>
  );
  // Too thin to write inside (a TV, a door): the name goes just below.
  if (thin) return name ? text(e.x, b.maxY + 24) : icon ? glyph(e.x, e.y) : null;
  if (!icon) return text(e.x, e.y);
  if (!name) return glyph(e.x, e.y);
  if (stacked) return <>{glyph(e.x, e.y - font * 0.75)}{text(e.x, e.y + size / 2 + 2)}</>;
  const textW = chars * font * 0.5;
  // Too small for both: the icon inside, the name just below.
  if (w < size + textW + 24) return <>{glyph(e.x, e.y)}{text(e.x, b.maxY + 20)}</>;
  const left = e.x - (size + 8 + textW) / 2;
  return <>{glyph(left + size / 2, e.y)}{text(left + size + 8, e.y, "start")}</>;
}
