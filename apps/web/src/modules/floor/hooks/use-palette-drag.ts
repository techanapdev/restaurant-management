"use client";
import { useEffect, useRef, useState } from "react";

/** Pixels before a press on the palette becomes a drag. */
const SLOP = 8;

/**
 * Drag something out of the palette with a mouse, finger or pen (HTML drag and drop does not
 * work on iPad). `onDrop` gets the screen point it was let go at; a plain click stays a click.
 */
export function usePaletteDrag<T>(onDrop: (item: T, clientX: number, clientY: number) => void) {
  const [drag, setDrag] = useState<{ item: T; x: number; y: number } | null>(null);
  const press = useRef<{ item: T; pointer: number; x: number; y: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const drop = useRef(onDrop);
  useEffect(() => { drop.current = onDrop; });

  useEffect(() => {
    function move(e: PointerEvent) {
      const p = press.current;
      if (!p || p.pointer !== e.pointerId) return;
      if (!p.moved && Math.hypot(e.clientX - p.x, e.clientY - p.y) < SLOP) return;
      p.moved = true;
      setDrag({ item: p.item, x: e.clientX, y: e.clientY });
    }
    function end(e: PointerEvent) {
      const p = press.current;
      if (!p || p.pointer !== e.pointerId) return;
      press.current = null;
      setDrag(null);
      if (p.moved && e.type === "pointerup") {
        suppressClick.current = true;
        setTimeout(() => { suppressClick.current = false; });
        drop.current(p.item, e.clientX, e.clientY);
      }
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end); // the browser took the gesture to scroll the palette
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
  }, []);

  /** Props for one palette tile; `onAdd` runs on a plain click or the keyboard. */
  const tile = (item: T, onAdd: () => void) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button === 0) press.current = { item, pointer: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    },
    onClick: () => { if (!suppressClick.current) onAdd(); },
  });
  return { drag, tile };
}
