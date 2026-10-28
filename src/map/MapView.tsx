import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Minus, Plus, Scan } from "lucide-react";
import type { World } from "../core/world/types.ts";
import { drawMap, FieldRaster, KillaIndex, readPalette, toScreen, toWorld, type Overlay, type Palette, type View } from "./renderer.ts";
import { useT } from "../lib/params.ts";

interface Props {
  world: World;
  statusOfFarm: Uint8Array;
  overlay: Overlay;
  onPick: (farm: number | null) => void;
  /** Bump `key` to centre the map on this farm, zoomed in far enough to see its plots. */
  focus?: { farm: number; key: number } | null;
  /** Bump `key` to centre on a point at a scale (pixels per metre). */
  focusAt?: { x: number; y: number; scale: number; key: number } | null;
  /** Gets first look at a click, in world metres; return true to stop the farm pick. */
  onClickWorld?: (x: number, y: number, metresPerPixel: number) => boolean;
  /** Re-rendered whenever the view moves, with a projector from world metres to map pixels. */
  children?: (project: (x: number, y: number) => [number, number], view: View) => ReactNode;
}

const MIN_SCALE = 0.012;
const MAX_SCALE = 1.2;

export function MapView({ world, statusOfFarm, overlay, onPick, focus, focusAt, onClickWorld, children }: Props) {
  const t = useT();
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View | null>(null);
  const palette = useRef<Palette | null>(null);
  const raster = useRef<FieldRaster | null>(null);
  const index = useMemo(() => new KillaIndex(world), [world]);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  const fit = useCallback(
    (w: number, h: number): View => {
      // Leave a margin round the sheet for the graticule figures.
      const scale = Math.min((w - Math.min(150, w * 0.1)) / world.width, (h - Math.min(72, h * 0.1)) / world.height);
      return { cx: world.width / 2, cy: world.height / 2, scale, w, h };
    },
    [world],
  );

  useLayoutEffect(() => {
    const el = wrap.current!;
    const ro = new ResizeObserver(([e]) => {
      const w = Math.round(e!.contentRect.width);
      const h = Math.round(e!.contentRect.height);
      setSize({ w, h });
      setView((v) => (v ? { ...v, w, h } : fit(w, h)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fit]);

  useEffect(() => {
    palette.current = readPalette(document.documentElement);
    raster.current = new FieldRaster(world, palette.current);
  }, [world]);

  useEffect(() => {
    raster.current?.update(statusOfFarm);
  }, [statusOfFarm, world]);

  useEffect(() => {
    const c = canvas.current;
    if (!c || !view || !palette.current || !raster.current || !size.w) return;
    const dpr = window.devicePixelRatio || 1;
    if (c.width !== size.w * dpr || c.height !== size.h * dpr) {
      c.width = size.w * dpr;
      c.height = size.h * dpr;
    }
    const id = requestAnimationFrame(() => {
      const ctx = c.getContext("2d")!;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawMap(ctx, view, world, raster.current!, index, statusOfFarm, palette.current!, overlay);
    });
    return () => cancelAnimationFrame(id);
  }, [view, size, world, index, statusOfFarm, overlay]);

  const ready = view !== null;
  useEffect(() => {
    if (!ready || !focus || !world.farms[focus.farm]) return;
    const f = world.farms[focus.farm]!;
    let x = 0;
    let y = 0;
    for (const k of f.killas) {
      x += world.killa.cx[k]!;
      y += world.killa.cy[k]!;
    }
    x /= f.killas.length;
    y /= f.killas.length;
    // Leave room on the right of the farm for its notebook card.
    setView((v) => {
      if (!v) return v;
      const scale = Math.max(v.scale, 0.3);
      return { ...v, scale, cx: x + 180 / scale, cy: y };
    });
  }, [ready, focus, world]);

  useEffect(() => {
    if (!ready || !focusAt) return;
    setView((v) => (v ? { ...v, scale: focusAt.scale, cx: focusAt.x, cy: focusAt.y } : v));
  }, [ready, focusAt]);

  const zoomAt = (sx: number, sy: number, factor: number) =>
    setView((v) => {
      if (!v) return v;
      const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, v.scale * factor));
      const [wx, wy] = toWorld(v, sx, sy);
      return { ...v, scale, cx: wx - (sx - v.w / 2) / scale, cy: wy + (sy - v.h / 2) / scale };
    });

  useEffect(() => {
    const el = canvas.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const onPointerDown = (e: React.PointerEvent) => {
    drag.current = { x: e.clientX, y: e.clientY, moved: false };
    (e.target as Element).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    d.moved = true;
    d.x = e.clientX;
    d.y = e.clientY;
    setView((v) => (v ? { ...v, cx: v.cx - dx / v.scale, cy: v.cy + dy / v.scale } : v));
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.moved || !view) return;
    const r = canvas.current!.getBoundingClientRect();
    const [wx, wy] = toWorld(view, e.clientX - r.left, e.clientY - r.top);
    if (onClickWorld?.(wx, wy, 1 / view.scale)) return;
    const k = index.pick(wx, wy);
    onPick(k >= 0 ? world.killa.farm[k]! : null);
  };

  const scaleBar = view ? niceLength(view.scale) : null;

  return (
    <div className="map" ref={wrap}>
      <canvas
        ref={canvas}
        className="map-canvas"
        style={{ width: size.w, height: size.h }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        aria-label="Survey map of the demo window"
        role="img"
      />
      {view && children?.((x, y) => toScreen(view, x, y), view)}
      <div className="map-controls" role="group">
        <button className="key key--icon" aria-label={t("map.zoomIn")} title={t("map.zoomIn")} onClick={() => zoomAt(size.w / 2, size.h / 2, 1.6)}>
          <Plus size={18} aria-hidden />
        </button>
        <button className="key key--icon" aria-label={t("map.zoomOut")} title={t("map.zoomOut")} onClick={() => zoomAt(size.w / 2, size.h / 2, 1 / 1.6)}>
          <Minus size={18} aria-hidden />
        </button>
        <button className="key key--icon" aria-label={t("map.fit")} title={t("map.fit")} onClick={() => setView(fit(size.w, size.h))}>
          <Scan size={18} aria-hidden />
        </button>
      </div>
      {scaleBar && (
        <div className="scalebar" aria-hidden>
          <span className="scalebar-bar" style={{ width: scaleBar.px }} />
          <span className="num">{scaleBar.label}</span>
        </div>
      )}
    </div>
  );
}

function niceLength(scale: number) {
  const target = 120 / scale;
  const steps = [100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000];
  const m = steps.reduce((best, s) => (Math.abs(s - target) < Math.abs(best - target) ? s : best), steps[0]!);
  return { px: m * scale, label: m >= 1000 ? `${m / 1000} km` : `${m} m` };
}
