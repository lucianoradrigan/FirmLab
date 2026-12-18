import { type RefObject, useEffect, useState } from "react";

// Etapa 20.5: zoom and pan inside a drawing, never the page: the wheel (with the pointer as the
// centre), a drag, two fingers, and buttons. The view is an SVG viewBox.

export interface View {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** The view that shows the whole drawing in a frame of this aspect ratio. */
export function fitView(width: number, height: number, aspect: number): View {
  const pad = 12;
  const w0 = width + 2 * pad;
  const h0 = height + 2 * pad;
  return w0 / h0 > aspect ? { x: -pad, y: -pad - (w0 / aspect - h0) / 2, w: w0, h: w0 / aspect } : { x: -pad - (h0 * aspect - w0) / 2, y: -pad, w: h0 * aspect, h: h0 };
}

/** Zoom by `factor` (>1 closer) around a point given as a fraction of the frame (0..1). */
export function zoomView(v: View, factor: number, fx = 0.5, fy = 0.5, min = 60, max = 20000): View {
  const w = Math.min(max, Math.max(min, v.w / factor));
  const k = w / v.w;
  const h = v.h * k;
  return { x: v.x + (v.w - w) * fx, y: v.y + (v.h - h) * fy, w, h };
}

/** Etapa 26.3: the view that shows one box of the drawing (the drawing on its sheet). */
export function fitBox(box: View, aspect: number): View {
  const v = fitView(box.w, box.h, aspect);
  return { ...v, x: v.x + box.x, y: v.y + box.y };
}

/**
 * `start`: what to show first (and with fitStart), when not the whole drawing: a schematic's
 * drawing without the empty paper around it.
 */
export function usePanZoom(frame: RefObject<HTMLElement | null>, width: number, height: number, start?: View, opts?: { readonly ignore?: RefObject<((target: Element) => boolean) | null> }) {
  const [aspect, setAspect] = useState(1.6);
  const first = (a: number) => (start ? fitBox(start, a) : fitView(width, height, a));
  const [view, setView] = useState<View>(() => first(aspect));
  // A new drawing (another size) or a new frame shape: show it again from the start.
  const key = start ? `${start.x},${start.y},${start.w},${start.h}` : "";
  const [seen, setSeen] = useState({ width, height, aspect, key });
  if (seen.width !== width || seen.height !== height || seen.aspect !== aspect || seen.key !== key) {
    setSeen({ width, height, aspect, key });
    setView(first(aspect));
  }
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const measure = () => {
      if (el.clientHeight > 0) setAspect(Math.round((el.clientWidth / el.clientHeight) * 100) / 100);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [frame]);
  const ignore = opts?.ignore;
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      setView((v) => zoomView(v, Math.exp(-e.deltaY * 0.0015), (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height));
    };
    // Two fingers or a drag: the pointers down, and where each one was.
    const down = new Map<number, { x: number; y: number }>();
    const pointerdown = (e: PointerEvent) => {
      if ((e.target as Element).closest("button, a")) return;
      // Etapa 26.4: a drag that moves a block is not a pan.
      if (ignore?.current?.(e.target as Element)) return;
      down.set(e.pointerId, { x: e.clientX, y: e.clientY });
      el.setPointerCapture(e.pointerId);
    };
    const pointermove = (e: PointerEvent) => {
      const prev = down.get(e.pointerId);
      if (!prev) return;
      const r = el.getBoundingClientRect();
      if (down.size === 1) {
        setView((v) => ({ ...v, x: v.x - ((e.clientX - prev.x) * v.w) / r.width, y: v.y - ((e.clientY - prev.y) * v.h) / r.height }));
      } else if (down.size === 2) {
        const other = [...down.entries()].find(([id]) => id !== e.pointerId)?.[1];
        if (other) {
          const before = Math.hypot(prev.x - other.x, prev.y - other.y);
          const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
          if (before > 0) setView((v) => zoomView(v, after / before, ((e.clientX + other.x) / 2 - r.left) / r.width, ((e.clientY + other.y) / 2 - r.top) / r.height));
        }
      }
      down.set(e.pointerId, { x: e.clientX, y: e.clientY });
    };
    const up = (e: PointerEvent) => down.delete(e.pointerId);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("pointerdown", pointerdown);
    el.addEventListener("pointermove", pointermove);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    return () => {
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("pointerdown", pointerdown);
      el.removeEventListener("pointermove", pointermove);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
  }, [frame, ignore]);
  return {
    view,
    fit: () => setView(fitView(width, height, aspect)),
    fitStart: () => setView(first(aspect)),
    zoom: (factor: number) => setView((v) => zoomView(v, factor)),
    pan: (dx: number, dy: number) => setView((v) => ({ ...v, x: v.x + dx * v.w, y: v.y + dy * v.h })),
    focus: (box: { x: number; y: number; w: number; h: number }) =>
      setView((v) => {
        const w = Math.max(box.w * 3, 300);
        const h = w / (v.w / v.h);
        return { x: box.x + box.w / 2 - w / 2, y: box.y + box.h / 2 - h / 2, w, h };
      }),
  };
}
