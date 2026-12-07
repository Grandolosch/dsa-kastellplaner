import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { useStore, isSelected, type SelectionItem, type SelectionKind } from '../state/store';
import type { Building, Point, Project, Rect, Zone } from '../domain/types';
import {
  footprintRect,
  gateCenter,
  gatehouseRect,
  gateInterval,
  niceLength,
  sideLength,
  snap,
  enclosureFrame,
} from '../geometry/geometry';
import {
  applyMove,
  getRect,
  handlePosition,
  objectBounds,
  HANDLES,
  RECT_KINDS,
  resizeRect,
  setRect,
  snapshotFor,
  type Handle,
  type MoveSnapshot,
} from './mapObjects';
import { formatNum } from './format';
import { categoryColor } from './colors';
import { MAP_MODES, MATERIAL_COLORS, paintBuildings } from './mapModes';
import { zoneAnnualIncomeD } from '../rules/income';
import { createCanvasMeasure, intersects, layoutLabels, type Box, type LabelRequest, type PlacedLabel } from './labels';

interface Camera {
  /** Weltkoordinate der linken oberen Bildschirmecke */
  x: number;
  y: number;
  /** Bildschirmpixel je Schritt (gleich für beide Achsen – keine Verzerrung) */
  scale: number;
}

type Drag =
  | { type: 'pan'; sx: number; sy: number; cam: Camera; moved: boolean }
  | { type: 'move'; start: Point; snaps: MoveSnapshot[]; anchor: Point; key: string; moved: boolean }
  | { type: 'resize'; kind: SelectionKind; id: string; handle: Handle; start: Rect; key: string }
  | { type: 'vertex'; kind: 'cwall' | 'sewer'; id: string; index: number; key: string }
  | { type: 'gate'; id: string; key: string };

const MIN_SCALE = 0.3;
const MAX_SCALE = 80;

export function MapView({ svgRef }: { svgRef: React.MutableRefObject<SVGSVGElement | null> }) {
  const { project: p, derived, selection, select, update, focusRequest, anchor, setAnchor } = useStore();
  const [flash, setFlash] = useState<{ r: Rect; n: number } | null>(null);
  const focusedNow = useRef(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [cam, setCam] = useState<Camera>({ x: -10, y: -10, scale: 4 });
  const [cursor, setCursor] = useState<Point | null>(null);
  // Messwerkzeug: Klicks setzen Messpunkte (Polylinie), Esc/„Neu“ setzt zurück
  const [measuring, setMeasuring] = useState(false);
  const [measurePts, setMeasurePts] = useState<Point[]>([]);
  const [measureFree, setMeasureFree] = useState(false);
  const drag = useRef<Drag | null>(null);
  const fitted = useRef(false);
  const s = p.settings;
  const mapMode = s.mapMode ?? 'nutzung';
  const painted = useMemo(() => paintBuildings(p, mapMode), [p, mapMode]);
  // Legende: bei „Nutzung“ eingeklappt (Farben stehen schon im Katalog), sonst offen; Klick überschreibt
  const [legendPref, setLegendPref] = useState<{ mode: string; open: boolean } | null>(null);
  const legendOpen = legendPref && legendPref.mode === mapMode ? legendPref.open : mapMode !== 'nutzung';
  const setLegendOpen = (open: boolean) => setLegendPref({ mode: mapMode, open });

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSize({ w: Math.max(100, r.width), h: Math.max(100, r.height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fit = useCallback(
    (rect: Rect = { x: 0, y: 0, width: p.site.width, depth: p.site.depth }) => {
      const pad = 12;
      const scale = Math.min(size.w / (rect.width + 2 * pad), size.h / (rect.depth + 2 * pad));
      setCam({
        scale,
        x: rect.x + rect.width / 2 - size.w / scale / 2,
        y: rect.y + rect.depth / 2 - size.h / scale / 2,
      });
    },
    [p.site.width, p.site.depth, size.w, size.h],
  );

  useEffect(() => {
    if (!fitted.current && size.w > 100) {
      fit();
      fitted.current = true;
    }
  }, [fit, size.w]);

  // Weltkoordinaten aus Bildschirmposition (über die SVG-Transformationsmatrix)
  const toWorld = useCallback(
    (clientX: number, clientY: number): Point => {
      const svg = svgRef.current;
      if (!svg) return { x: 0, y: 0 };
      const pt = svg.createSVGPoint();
      pt.x = clientX;
      pt.y = clientY;
      const m = svg.getScreenCTM();
      if (!m) return { x: 0, y: 0 };
      const w = pt.matrixTransform(m.inverse());
      return { x: w.x, y: w.y };
    },
    [svgRef],
  );

  const zoomAt = useCallback(
    (factor: number, clientX?: number, clientY?: number) => {
      setCam((c) => {
        const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, c.scale * factor));
        const rect = wrapRef.current?.getBoundingClientRect();
        const px = clientX !== undefined && rect ? clientX - rect.left : size.w / 2;
        const py = clientY !== undefined && rect ? clientY - rect.top : size.h / 2;
        const wx = c.x + px / c.scale;
        const wy = c.y + py / c.scale;
        return { scale, x: wx - px / scale, y: wy - py / scale };
      });
    },
    [size.w, size.h],
  );

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  const sn = (v: number) => snap(v, s.grid, s.snap);
  /** Messpunkt: auf das Raster gefangen, außer Fangen ist aus oder Alt gedrückt (dann 0,1 Schritt) */
  const measurePoint = (w: Point, free: boolean): Point => {
    const g = free || !s.snap ? 0.1 : s.grid;
    return { x: Math.round(snap(w.x, g, true) * 10) / 10, y: Math.round(snap(w.y, g, true) * 10) / 10 };
  };

  useEffect(() => {
    if (!measuring) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT')) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        setMeasurePts((pts) => {
          if (pts.length === 0) setMeasuring(false);
          return [];
        });
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        setMeasurePts((pts) => pts.slice(0, -1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [measuring]);

  const onPointerMove = (e: RPointerEvent) => {
    const w = toWorld(e.clientX, e.clientY);
    setCursor(w);
    const d = drag.current;
    if (!d) return;
    if (d.type === 'pan') {
      const dx = (e.clientX - d.sx) / d.cam.scale;
      const dy = (e.clientY - d.sy) / d.cam.scale;
      if (Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) > 3) d.moved = true;
      setCam({ ...d.cam, x: d.cam.x - dx, y: d.cam.y - dy });
      return;
    }
    if (d.type === 'move') {
      const rawDx = w.x - d.start.x;
      const rawDy = w.y - d.start.y;
      if (!d.moved && Math.hypot(rawDx, rawDy) * cam.scale < 3) return;
      d.moved = true;
      const dx = sn(d.anchor.x + rawDx) - d.anchor.x;
      const dy = sn(d.anchor.y + rawDy) - d.anchor.y;
      update((draft) => {
        for (const snap0 of d.snaps) applyMove(draft, snap0, dx, dy);
      }, d.key);
      return;
    }
    if (d.type === 'resize') {
      const r = resizeRect(d.start, d.handle, sn(w.x), sn(w.y), 1);
      update((draft) => setRect(draft, d.kind, d.id, r), d.key);
      return;
    }
    if (d.type === 'vertex') {
      update((draft) => {
        const list = d.kind === 'cwall' ? draft.infrastructure.courtyardWalls : draft.infrastructure.sewerSegments;
        const l = list.find((x) => x.id === d.id);
        if (l && l.points[d.index]) l.points[d.index] = { x: sn(w.x), y: sn(w.y) };
      }, d.key);
      return;
    }
    if (d.type === 'gate') {
      update((draft) => {
        const g = draft.infrastructure.gates.find((x) => x.id === d.id);
        if (!g) return;
        const fr = enclosureFrame(draft);
        const len = sideLength(fr, g.side);
        const along = g.side === 'north' || g.side === 'south' ? w.x - fr.x : w.y - fr.y;
        g.offset = Math.min(len - g.width / 2, Math.max(g.width / 2, snap(along, s.snap ? 1 : 0.5, true)));
      }, d.key);
    }
  };

  const endDrag = (e: RPointerEvent) => {
    const d = drag.current;
    drag.current = null;
    (e.target as Element).releasePointerCapture?.(e.pointerId);
    if (d?.type === 'pan' && !d.moved) select(null);
  };

  const startPan = (e: RPointerEvent) => {
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    drag.current = { type: 'pan', sx: e.clientX, sy: e.clientY, cam, moved: false };
  };

  const startObject = (e: RPointerEvent, kind: SelectionKind, id: string) => {
    e.stopPropagation();
    if (e.button === 1) return startPan(e);
    let nextSel: SelectionItem[];
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      nextSel = isSelected(selection, kind, id)
        ? selection.filter((x) => !(x.kind === kind && x.id === id))
        : [...selection, { kind, id }];
    } else nextSel = isSelected(selection, kind, id) ? selection : [{ kind, id }];
    // Große Flächen (Zonen/Straßen) erst nach Auswahl verschiebbar – sonst Kamera schwenken
    if ((kind === 'zone' || kind === 'road') && !isSelected(selection, kind, id) && !e.shiftKey) {
      select(nextSel);
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
      drag.current = { type: 'pan', sx: e.clientX, sy: e.clientY, cam, moved: true };
      return;
    }
    select(nextSel);
    const snaps = nextSel.map((x) => snapshotFor(p, x.kind, x.id)).filter((x): x is MoveSnapshot => !!x);
    if (snaps.length === 0) return;
    const first = snaps[0];
    const anchor = first.type === 'pos' ? { x: first.x, y: first.y } : first.points[0] ?? { x: 0, y: 0 };
    svgRef.current?.setPointerCapture?.(e.pointerId);
    drag.current = {
      type: 'move',
      start: toWorld(e.clientX, e.clientY),
      snaps,
      anchor,
      key: `drag:move:${Date.now()}`,
      moved: false,
    };
  };

  const startResize = (e: RPointerEvent, kind: SelectionKind, id: string, handle: Handle) => {
    e.stopPropagation();
    const r = getRect(p, kind, id);
    if (!r) return;
    svgRef.current?.setPointerCapture?.(e.pointerId);
    drag.current = { type: 'resize', kind, id, handle, start: r, key: `drag:resize:${Date.now()}` };
  };

  const startVertex = (e: RPointerEvent, kind: 'cwall' | 'sewer', id: string, index: number) => {
    e.stopPropagation();
    svgRef.current?.setPointerCapture?.(e.pointerId);
    drag.current = { type: 'vertex', kind, id, index, key: `drag:vertex:${Date.now()}` };
  };

  const startGate = (e: RPointerEvent, id: string) => {
    e.stopPropagation();
    select({ kind: 'gate', id });
    svgRef.current?.setPointerCapture?.(e.pointerId);
    drag.current = { type: 'gate', id, key: `drag:gate:${Date.now()}` };
  };

  // Sprung zu einem Objekt (aus Tabellen, Prüfprotokoll, Katalog): zentrieren, passend zoomen, kurz hervorheben
  useEffect(() => {
    if (!focusRequest) return;
    const r = objectBounds(p, focusRequest.kind, focusRequest.id);
    if (!r) return;
    // Objekt soll etwa ein Drittel der Ansicht füllen; nicht weiter heraus als nötig
    const target = Math.min(size.w / Math.max(r.width * 3, 30), size.h / Math.max(r.depth * 3, 30));
    const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.min(target, 14)));
    setCam({ scale, x: r.x + r.width / 2 - size.w / scale / 2, y: r.y + r.depth / 2 - size.h / scale / 2 });
    setFlash({ r, n: focusRequest.n });
    focusedNow.current = true; // das Zentrier-Effekt der Auswahl soll diesen Sprung nicht überschreiben
    const t = window.setTimeout(() => setFlash((f) => (f && f.n === focusRequest.n ? null : f)), 1800);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest]);

  // Zentrieren auf ausgewähltes Objekt bei Auswahl aus der Tabelle (wenn außerhalb der Ansicht)
  useEffect(() => {
    if (focusedNow.current) {
      focusedNow.current = false;
      return;
    }
    if (selection.length !== 1) return;
    const r = getRect(p, selection[0].kind, selection[0].id);
    if (!r) return;
    const vw = size.w / cam.scale;
    const vh = size.h / cam.scale;
    const visible = r.x >= cam.x && r.y >= cam.y && r.x + r.width <= cam.x + vw && r.y + r.depth <= cam.y + vh;
    if (!visible) setCam((c) => ({ ...c, x: r.x + r.width / 2 - vw / 2, y: r.y + r.depth / 2 - vh / 2 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection]);

  const vbW = size.w / cam.scale;
  const vbH = size.h / cam.scale;
  const px = 1 / cam.scale; // ein Bildschirmpixel in Schritt
  const fontSize = 11 * px;
  const issueIds = new Set(derived.issues.filter((i) => i.level !== 'hinweis').map((i) => i.refId));
  const phase = s.phaseFilter;
  const dim = (ph: string | undefined) => (phase && ph !== phase ? 0.2 : 1);
  // Objekte ohne eigene Phase gehören zur ersten Bauphase
  const firstPhaseName = p.phases[0]?.name;

  const scaleLen = niceLength(110 / cam.scale);
  const scaleBarPx = scaleLen * cam.scale;

  const enclosed = p.infrastructure.enclosure.type !== 'Keine';
  const singleSel = selection.length === 1 ? selection[0] : null;
  const selRect = singleSel && RECT_KINDS.includes(singleSel.kind) ? getRect(p, singleSel.kind, singleSel.id) : null;

  const labels = useMapLabels(p, selection, px, fontSize, s.showLabels && s.showReserves, s.showLabels, cam.scale > 3);

  const grid = s.grid;
  const majorGrid = grid === 1 ? 10 : grid === 5 ? 50 : 100;
  const showMinor = grid * cam.scale >= 4;

  return (
    <div className={`map-wrap ${measuring ? 'measuring' : ''}`} ref={wrapRef} data-testid="map">
      <svg
        ref={svgRef}
        className="map-svg"
        viewBox={`${cam.x} ${cam.y} ${vbW} ${vbH}`}
        preserveAspectRatio="xMidYMid meet"
        width={size.w}
        height={size.h}
        onPointerDown={(e) => (e.button === 0 || e.button === 1 ? startPan(e) : undefined)}
        onPointerDownCapture={(e) => {
          if (measuring && e.button === 0) {
            // Im Messmodus wird nichts ausgewählt oder verschoben
            e.stopPropagation();
            e.preventDefault();
            const pt = measurePoint(toWorld(e.clientX, e.clientY), e.altKey);
            setMeasurePts((pts) => [...pts, pt]);
            return;
          }
          if (measuring && e.button === 2) return;
          // Letzten Klick merken: dort werden neue Elemente eingefügt (auf Raster gefangen)
          if (e.button !== 0) return;
          const w = toWorld(e.clientX, e.clientY);
          setAnchor({ x: snap(w.x, s.grid, s.snap), y: snap(w.y, s.grid, s.snap) });
        }}
        onPointerMove={(e) => {
          if (measuring) setMeasureFree(e.altKey);
          onPointerMove(e);
        }}
        onContextMenu={(e) => {
          if (!measuring) return;
          e.preventDefault();
          setMeasurePts((pts) => pts.slice(0, -1));
        }}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={() => setCursor(null)}
        role="application"
        aria-label="Lageplan, maßstäblich in Schritt"
        data-scale={cam.scale}
      >
        <defs>
          <pattern id="grid-minor" width={grid} height={grid} patternUnits="userSpaceOnUse">
            <path d={`M ${grid} 0 L 0 0 0 ${grid}`} fill="none" stroke="var(--grid)" strokeWidth={px * 0.6} />
          </pattern>
          <pattern id="grid-major" width={majorGrid} height={majorGrid} patternUnits="userSpaceOnUse">
            <path d={`M ${majorGrid} 0 L 0 0 0 ${majorGrid}`} fill="none" stroke="var(--grid-major)" strokeWidth={px} />
          </pattern>
          <pattern id="cobble" width={2} height={2} patternUnits="userSpaceOnUse">
            <rect width={2} height={2} fill="var(--road-paved)" />
            <path d="M0 1 H2 M1 0 V1 M0 1 V2" stroke="var(--paving-line)" strokeWidth={0.12} fill="none" />
          </pattern>
          <pattern id="hatch" width={4} height={4} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="4" stroke="var(--reserve)" strokeWidth={0.6} />
          </pattern>
        </defs>

        <rect x={cam.x} y={cam.y} width={vbW} height={vbH} fill="var(--map-bg)" />

        {/* Reserven (außerhalb/unter dem Grundstück) */}
        {s.showReserves &&
          p.zones.filter((z) => z.kind === 'reserve').map((z) => (
            <g key={z.id} onPointerDown={(e) => startObject(e, 'zone', z.id)} className="obj">
              <rect
                x={z.x}
                y={z.y}
                width={z.width}
                height={z.depth}
                fill={z.kind === 'reserve' ? (z.purchased ? 'var(--reserve-bought)' : 'url(#hatch)') : 'var(--zone)'}
                stroke={isSelected(selection, 'zone', z.id) ? 'var(--sel)' : 'var(--reserve-line)'}
                strokeDasharray={z.kind === 'reserve' && !z.purchased ? `${6 * px} ${4 * px}` : undefined}
                strokeWidth={isSelected(selection, 'zone', z.id) ? 2.5 * px : px}
              />
              <title>{zoneTitle(z)}</title>
            </g>
          ))}

        {/* Grundstück */}
        <rect x={0} y={0} width={p.site.width} height={p.site.depth} fill="var(--site)" />
        {s.showGrid && (
          <g pointerEvents="none">
            {showMinor && <rect x={0} y={0} width={Math.max(p.site.width, 0)} height={Math.max(p.site.depth, 0)} fill="url(#grid-minor)" />}
            <rect x={0} y={0} width={p.site.width} height={p.site.depth} fill="url(#grid-major)" />
          </g>
        )}

        {/* Planungszonen (über dem Raster) */}
        {s.showReserves &&
          p.zones.filter((z) => z.kind !== 'reserve').map((z) => (
            <g key={z.id} onPointerDown={(e) => startObject(e, 'zone', z.id)} className="obj">
              <rect
                x={z.x}
                y={z.y}
                width={z.width}
                height={z.depth}
                fill={z.kind === 'reserve' ? (z.purchased ? 'var(--reserve-bought)' : 'url(#hatch)') : 'var(--zone)'}
                stroke={isSelected(selection, 'zone', z.id) ? 'var(--sel)' : 'var(--reserve-line)'}
                strokeDasharray={z.kind === 'reserve' && !z.purchased ? `${6 * px} ${4 * px}` : undefined}
                strokeWidth={isSelected(selection, 'zone', z.id) ? 2.5 * px : px}
              />
              <title>{zoneTitle(z)}</title>
            </g>
          ))}

        {/* Parzellen */}
        {p.parcels.map((pa) => (
          <g key={pa.id} opacity={dim(pa.phase)} onPointerDown={(e) => startObject(e, 'parcel', pa.id)} className="obj">
            <rect
              x={pa.x}
              y={pa.y}
              width={pa.width}
              height={pa.depth}
              fill={pa.purchased ? 'var(--parcel-bought)' : 'var(--parcel)'}
              stroke={isSelected(selection, 'parcel', pa.id) ? 'var(--sel)' : 'var(--parcel-line)'}
              strokeDasharray={`${3 * px} ${2 * px}`}
              strokeWidth={isSelected(selection, 'parcel', pa.id) ? 2.5 * px : px}
            />
            <title>{pa.name}</title>
          </g>
        ))}

        {/* Straßen */}
        {p.roads.map((r) => (
          <g key={r.id} opacity={dim(r.phase || firstPhaseName)} onPointerDown={(e) => startObject(e, 'road', r.id)} className="obj">
            <rect
              x={r.x}
              y={r.y}
              width={r.width}
              height={r.depth}
              fill={r.surface === 'gepflastert' ? 'url(#cobble)' : r.surface === 'eigener' ? 'var(--road-custom)' : 'var(--road)'}
              opacity={r.surface && r.surface !== 'unbefestigt' && r.status === 'abgewählt' ? 0.5 : 1}
              stroke={isSelected(selection, 'road', r.id) ? 'var(--sel)' : r.surface && r.surface !== 'unbefestigt' ? 'var(--paving-line)' : 'none'}
              strokeWidth={2.5 * px}
            />
            <title>{`${r.name} – ${r.surface === 'gepflastert' ? 'gepflastert' : r.surface === 'eigener' ? r.surfaceLabel?.trim() || 'eigener Belag' : 'unbefestigt'}`}</title>
          </g>
        ))}

        {/* Pflaster */}
        {p.infrastructure.paving.map((pv) => (
          <g key={pv.id} opacity={dim(pv.phase) * (pv.status === 'abgewählt' ? 0.4 : 1)} onPointerDown={(e) => startObject(e, 'paving', pv.id)} className="obj">
            <rect
              x={pv.x}
              y={pv.y}
              width={pv.width}
              height={pv.depth}
              fill="var(--paving)"
              stroke={isSelected(selection, 'paving', pv.id) ? 'var(--sel)' : 'var(--paving-line)'}
              strokeWidth={isSelected(selection, 'paving', pv.id) ? 2.5 * px : px}
            />
          </g>
        ))}

        {/* Umfriedung mit echten Toröffnungen */}
        <g opacity={dim(p.infrastructure.enclosure.phase || firstPhaseName)}>
          <Enclosure p={p} px={px} />
        </g>

        {/* Motten unter Gebäuden */}
        {p.buildings.filter((b) => b.motte).map((b) => {
          const r = footprintRect(b);
          const m = 2 + Math.min(6, b.motte!.height);
          return (
            <ellipse key={`motte-${b.id}`} cx={r.x + r.width / 2} cy={r.y + r.depth / 2} rx={r.width / 2 + m} ry={r.depth / 2 + m} fill="var(--motte)" stroke="var(--line)" strokeWidth={px} strokeDasharray={`${3 * px} ${2 * px}`} opacity={dim(b.phase)} pointerEvents="none">
              <title>{`Motte ${b.motte!.height} Schritt`}</title>
            </ellipse>
          );
        })}

        {/* Gebäude */}
        {p.buildings.map((b) => (
          <BuildingShape
            key={b.id}
            b={b}
            px={px}
            fontSize={fontSize}
            selected={isSelected(selection, 'building', b.id)}
            warn={issueIds.has(b.id)}
            opacity={dim(b.phase)}
            fill={painted.paint.get(b.id)?.fill}
            band={painted.paint.get(b.id)?.band}
            onPointerDown={(e) => startObject(e, 'building', b.id)}
          />
        ))}

        {/* Tore & Torhäuser */}
        {p.infrastructure.gates.map((g) => {
          const c = gateCenter(enclosureFrame(p), g);
          const gh = gatehouseRect(enclosureFrame(p), g);
          const sel = isSelected(selection, 'gate', g.id);
          const horiz = g.side === 'north' || g.side === 'south';
          return (
            <g key={g.id} opacity={(enclosed ? 1 : 0.45) * dim(g.phase)} onPointerDown={(e) => startGate(e, g.id)} className="obj gate">
              {g.gatehouse && g.gatehouse.floors > 0 && (
                <rect x={gh.x} y={gh.y} width={gh.width} height={gh.depth} fill={mapMode === 'bauweise' ? MATERIAL_COLORS[({ Holz: 'Bohlenbau', Fachwerk: 'Fachwerk', Lehm: 'Lehmbau', Stein: 'Steinbau' } as const)[g.gatehouse.material]] : 'var(--gatehouse)'} stroke={sel ? 'var(--sel)' : 'var(--line)'} strokeWidth={(sel ? 2.5 : 1) * px} />
              )}
              <line
                x1={horiz ? c.x - g.width / 2 : c.x}
                y1={horiz ? c.y : c.y - g.width / 2}
                x2={horiz ? c.x + g.width / 2 : c.x}
                y2={horiz ? c.y : c.y + g.width / 2}
                stroke={sel ? 'var(--sel)' : 'var(--gate)'}
                strokeWidth={4 * px}
                strokeDasharray={`${2 * px} ${2 * px}`}
              />
              <circle cx={c.x} cy={c.y} r={Math.max(1.2, 6 * px)} fill="transparent" />
            </g>
          );
        })}

        {/* Hofmauern & Kanäle */}
        {[...p.infrastructure.courtyardWalls.map((l) => ({ l, kind: 'cwall' as const })), ...p.infrastructure.sewerSegments.map((l) => ({ l, kind: 'sewer' as const }))].map(({ l, kind }) => {
          const sel = isSelected(selection, kind, l.id);
          const pts = l.points.map((pt) => `${pt.x},${pt.y}`).join(' ');
          return (
            <g key={l.id} opacity={dim(l.phase) * (l.status === 'abgewählt' ? 0.4 : 1)} className="obj">
              <polyline points={pts} fill="none" stroke="transparent" strokeWidth={Math.max(1.5, 10 * px)} onPointerDown={(e) => startObject(e, kind, l.id)} />
              <polyline
                points={pts}
                fill="none"
                pointerEvents="none"
                stroke={sel ? 'var(--sel)' : kind === 'cwall' ? 'var(--cwall)' : (l as { kind?: string }).kind === 'Geheimgang' ? 'var(--secret)' : 'var(--sewer)'}
                strokeWidth={kind === 'cwall' ? Math.max(0.5, 3 * px) : 2 * px}
                strokeDasharray={kind === 'sewer' ? ((l as { kind?: string }).kind === 'Geheimgang' ? `${2 * px} ${3 * px}` : `${5 * px} ${3 * px}`) : undefined}
              />
              {sel &&
                l.points.map((pt, i) => (
                  <rect
                    key={i}
                    x={pt.x - 4 * px}
                    y={pt.y - 4 * px}
                    width={8 * px}
                    height={8 * px}
                    className="handle"
                    strokeWidth={px}
                    onPointerDown={(e) => startVertex(e, kind, l.id, i)}
                  />
                ))}
            </g>
          );
        })}

        {/* Brunnen */}
        {p.infrastructure.wells.map((w) => {
          const sel = isSelected(selection, 'well', w.id);
          return (
            <g key={w.id} opacity={dim(w.phase) * (w.status === 'abgewählt' ? 0.4 : 1)} onPointerDown={(e) => startObject(e, 'well', w.id)} className="obj">
              <circle cx={w.x} cy={w.y} r={1.2} fill="var(--well)" stroke={sel ? 'var(--sel)' : 'var(--line)'} strokeWidth={(sel ? 2.5 : 1) * px} />
              <circle cx={w.x} cy={w.y} r={0.5} fill="var(--well-inner)" pointerEvents="none" />
              <title>{w.name}</title>
            </g>
          );
        })}

        {/* Türmchen (1,5 × 1,5 Schritt) */}
        {p.infrastructure.turrets.map((t) => {
          const sel = isSelected(selection, 'turret', t.id);
          return (
            <g key={t.id} opacity={dim(t.phase) * (t.status === 'abgewählt' ? 0.4 : 1)} onPointerDown={(e) => startObject(e, 'turret', t.id)} className="obj turret" data-testid={`turret-${t.id}`}>
              <rect x={t.x - 0.75} y={t.y - 0.75} width={1.5} height={1.5} fill={`var(--turret-${t.material === 'Stein' ? 'stone' : 'wood'})`} stroke={sel ? 'var(--sel)' : 'var(--line)'} strokeWidth={(sel ? 2.5 : 1) * px} />
              <rect x={t.x - 1.5} y={t.y - 1.5} width={3} height={3} fill="transparent" />
              <title>{`${t.name} (${t.material})`}</title>
            </g>
          );
        })}

        {/* Beschriftungen: eigene oberste Ebene, kollisionsfrei gesetzt (siehe labels.ts) */}
        {s.showLabels && (
          <g className="labels" pointerEvents="none" data-testid="map-labels">
            {labels.map((l) => (
              <text
                key={l.id}
                className={`map-label ${l.className}`}
                data-label-for={l.id}
                textAnchor={l.align}
                strokeWidth={3 * px}
                opacity={l.opacity}
                transform={l.angle ? `rotate(${l.angle} ${l.cx} ${l.cy})` : undefined}
              >
                {l.lines.map((ln, i) => (
                  <tspan key={i} x={l.align === 'start' ? l.startX : l.cx} y={l.cy + ln.dy + ln.fontSize * 0.35} fontSize={ln.fontSize} fontWeight={ln.bold ? 600 : 400}>
                    {ln.text}
                  </tspan>
                ))}
              </text>
            ))}
          </g>
        )}

        {/* Einfügepunkt für neue Elemente */}
        {anchor && (
          <g className="anchor-mark" pointerEvents="none" data-testid="anchor-mark">
            <title>Hier werden neue Elemente eingefügt</title>
            <circle cx={anchor.x} cy={anchor.y} r={6 * px} strokeWidth={1.5 * px} />
            <line x1={anchor.x - 10 * px} y1={anchor.y} x2={anchor.x + 10 * px} y2={anchor.y} strokeWidth={1.5 * px} />
            <line x1={anchor.x} y1={anchor.y - 10 * px} x2={anchor.x} y2={anchor.y + 10 * px} strokeWidth={1.5 * px} />
          </g>
        )}

        {/* Messlinie */}
        {measuring && measurePts.length > 0 && (() => {
          const live = cursor ? measurePoint(cursor, measureFree) : null;
          const pts = live ? [...measurePts, live] : measurePts;
          return (
            <g className="measure" pointerEvents="none" data-testid="measure-line">
              <polyline points={pts.map((q) => `${q.x},${q.y}`).join(' ')} fill="none" strokeWidth={2 * px} strokeDasharray={`${6 * px} ${3 * px}`} />
              {pts.slice(1).map((q, i) => {
                const a = pts[i];
                const len = Math.hypot(q.x - a.x, q.y - a.y);
                if (len * cam.scale < 30) return null;
                return (
                  <text key={i} x={(a.x + q.x) / 2} y={(a.y + q.y) / 2 - 4 * px} fontSize={11 * px} textAnchor="middle" className="measure-text">
                    {formatNum(Math.round(len * 10) / 10)}
                  </text>
                );
              })}
              {measurePts.map((q, i) => <circle key={i} cx={q.x} cy={q.y} r={3.5 * px} strokeWidth={1.5 * px} />)}
            </g>
          );
        })()}

        {/* Hervorhebung nach einem Sprung */}
        {flash && (
          <rect
            key={flash.n}
            className="focus-flash"
            x={flash.r.x - 6 * px}
            y={flash.r.y - 6 * px}
            width={flash.r.width + 12 * px}
            height={flash.r.depth + 12 * px}
            rx={4 * px}
            strokeWidth={3 * px}
            pointerEvents="none"
            data-testid="focus-flash"
          />
        )}

        {/* Bemaßung & Griffe der Auswahl */}
        {selRect && singleSel && (
          <g>
            {s.showDimensions && <Dimensions r={selRect} px={px} fontSize={fontSize} />}
            {HANDLES.map((h) => {
              const hp = handlePosition(selRect, h);
              return (
                <rect
                  key={h}
                  x={hp.x - 4 * px}
                  y={hp.y - 4 * px}
                  width={8 * px}
                  height={8 * px}
                  className={`handle handle-${h}`}
                  strokeWidth={px}
                  data-testid={`handle-${h}`}
                  onPointerDown={(e) => startResize(e, singleSel.kind, singleSel.id, h)}
                />
              );
            })}
          </g>
        )}
      </svg>

      {/* Bildschirm-Overlays (kein Teil der Weltgeometrie) */}
      <div className="map-overlay top-right">
        <div className="north" title="Norden (Plan oben)">
          <svg viewBox="0 0 24 36" width="24" height="36" aria-label="Nordpfeil">
            <polygon points="12,2 20,26 12,20 4,26" fill="currentColor" />
            <text x="12" y="35" textAnchor="middle" fontSize="9" fill="currentColor">N</text>
          </svg>
        </div>
      </div>
      <div className="map-overlay bottom-right">
        <div className="map-legend" data-testid="map-legend">
          <div className="legend-head">
            <label title={MAP_MODES.find((m) => m.value === mapMode)?.hint}>
              Kartenmodus{' '}
              <select
                data-testid="map-mode"
                value={mapMode}
                onChange={(e) => update((d) => void (d.settings.mapMode = e.target.value === 'nutzung' ? undefined : (e.target.value as typeof mapMode)))}
              >
                {MAP_MODES.map((m) => (
                  <option key={m.value} value={m.value} title={m.hint}>{m.label}</option>
                ))}
              </select>
            </label>
            <button className="link" onClick={() => setLegendOpen(!legendOpen)} aria-expanded={legendOpen} title={legendOpen ? 'Legende einklappen' : 'Legende anzeigen'}>
              {legendOpen ? '▾' : '▸'}
            </button>
          </div>
          {legendOpen && (
            <ul className="legend-list">
              {painted.legend.map((e) => (
                <li key={e.key} data-testid={`legend-${e.key}`}>
                  <span className="swatch" style={{ background: e.color }} />
                  <span>{e.label}</span>
                  <span className="muted">{e.count}</span>
                </li>
              ))}
              {painted.legend.length === 0 && <li className="muted">keine Gebäude</li>}
              {mapMode === 'bauweise' && [...painted.paint.values()].some((x) => x.band) && <li className="muted small legend-note">Streifen oben = abweichendes Obergeschoss</li>}
            </ul>
          )}
        </div>
      </div>
      <div className="map-overlay bottom-left">
        <div className="scalebar" data-testid="scalebar">
          <div className="scalebar-bar" style={{ width: scaleBarPx }} />
          <span>{formatNum(scaleLen)} Schritt</span>
        </div>
        <div className="cursor-pos">
          {cursor ? `X ${formatNum(Math.round(cursor.x * 10) / 10)} · Y ${formatNum(Math.round(cursor.y * 10) / 10)} Schritt` : ' '}
          {' · '}1 Schritt = {formatNum(Math.round(cam.scale * 10) / 10)} px
        </div>
      </div>
      {measuring && (() => {
        const live = cursor && measurePts.length > 0 ? measurePoint(cursor, measureFree) : null;
        const segs = measurePts.slice(1).map((q, i) => Math.hypot(q.x - measurePts[i].x, q.y - measurePts[i].y));
        const total = segs.reduce((a, b) => a + b, 0);
        const last = measurePts[measurePts.length - 1];
        const liveLen = live && last ? Math.hypot(live.x - last.x, live.y - last.y) : 0;
        const f = (v: number) => formatNum(Math.round(v * 10) / 10);
        return (
          <div className="map-overlay measure-panel" data-testid="measure-panel">
            <strong>Messen</strong>
            {measurePts.length === 0 ? (
              <span className="muted">Startpunkt in den Plan klicken</span>
            ) : (
              <>
                <span>Gesamt: <b data-testid="measure-total">{f(total)} Schritt</b>{segs.length > 1 ? ` (${segs.length} Abschnitte)` : ''}</span>
                {live && last && (
                  <span className="muted">bis Zeiger: {f(total + liveLen)} Schritt · Abschnitt {f(liveLen)} (ΔX {f(Math.abs(live.x - last.x))}, ΔY {f(Math.abs(live.y - last.y))})</span>
                )}
              </>
            )}
            <span className="btn-row">
              <button onClick={() => setMeasurePts([])} disabled={measurePts.length === 0}>Neu</button>
              <button onClick={() => setMeasurePts((pts) => pts.slice(0, -1))} disabled={measurePts.length === 0}>↶ Punkt</button>
              <button onClick={() => { setMeasuring(false); setMeasurePts([]); }}>Beenden</button>
            </span>
          </div>
        );
      })()}
      <div className="map-overlay top-left zoom-buttons">
        <button onClick={() => zoomAt(1.25)} title="Vergrößern (+)" aria-label="Vergrößern">+</button>
        <button onClick={() => zoomAt(0.8)} title="Verkleinern (−)" aria-label="Verkleinern">−</button>
        <button onClick={() => fit()} title="Kastell einpassen" aria-label="Einpassen">⤢</button>
        <button
          className={measuring ? 'active' : ''}
          aria-pressed={measuring}
          onClick={() => { setMeasuring((m) => !m); setMeasurePts([]); }}
          title="Entfernungen messen (Klick setzt Punkte; Esc = neu, Rechtsklick/Rücktaste = letzten Punkt entfernen, Alt = ohne Raster)"
          aria-label="Messen"
          data-testid="measure-toggle"
        >
          📏
        </button>
        <button
          onClick={() => {
            const ys = [p.site.depth, ...p.zones.map((z) => z.y + z.depth), ...p.parcels.map((x) => x.y + x.depth)];
            fit({ x: 0, y: 0, width: p.site.width, depth: Math.max(...ys) });
          }}
          title="Alles inkl. Reserven einpassen"
          aria-label="Alles einpassen"
        >
          ⛶
        </button>
      </div>
    </div>
  );
}

function Enclosure({ p, px }: { p: Project; px: number }) {
  const enc = p.infrastructure.enclosure;
  const fr = enclosureFrame(p);
  const w = fr.width;
  const d = fr.depth;
  if (enc.type === 'Keine') {
    return <rect x={0} y={0} width={p.site.width} height={p.site.depth} fill="none" stroke="var(--boundary)" strokeWidth={px} strokeDasharray={`${4 * px} ${3 * px}`} pointerEvents="none" />;
  }
  const massive = enc.type === 'Wehrmauer' || enc.type === 'Wehrmauer massiv';
  const thickness = massive ? Math.max(1, 1 + enc.additionalThickness) : enc.type === 'Holzwall' ? 2 : Math.max(0.6, 3 * px);
  const segs: [Point, Point][] = [];
  const sides: { side: 'north' | 'south' | 'west' | 'east'; from: Point; dir: Point }[] = [
    { side: 'north', from: { x: fr.x, y: fr.y }, dir: { x: 1, y: 0 } },
    { side: 'south', from: { x: fr.x, y: fr.y + d }, dir: { x: 1, y: 0 } },
    { side: 'west', from: { x: fr.x, y: fr.y }, dir: { x: 0, y: 1 } },
    { side: 'east', from: { x: fr.x + w, y: fr.y }, dir: { x: 0, y: 1 } },
  ];
  for (const sd of sides) {
    const len = sd.side === 'north' || sd.side === 'south' ? w : d;
    const gaps = p.infrastructure.gates
      .filter((g) => g.side === sd.side)
      .map((g) => gateInterval(enclosureFrame(p), g))
      .sort((a, b) => a[0] - b[0]);
    let cur = 0;
    for (const [s0, e0] of gaps) {
      if (s0 > cur) segs.push([pointAlong(sd.from, sd.dir, cur), pointAlong(sd.from, sd.dir, s0)]);
      cur = Math.max(cur, e0);
    }
    if (cur < len) segs.push([pointAlong(sd.from, sd.dir, cur), pointAlong(sd.from, sd.dir, len)]);
  }
  const ew = enc.earthwork?.enabled && enc.earthwork.height > 0 ? enc.earthwork : null;
  const off = ew ? thickness / 2 + ew.height / 2 + 0.5 : 0;
  return (
    <g pointerEvents="none">
      {ew && (
        <rect
          data-testid="earthwork-ring"
          x={fr.x - off}
          y={fr.y - off}
          width={w + 2 * off}
          height={d + 2 * off}
          fill="none"
          stroke={ew.waterLinkLength > 0 ? 'var(--moat)' : 'var(--ditch)'}
          strokeWidth={ew.height}
        >
          <title>{`Erdwall und Graben, ${ew.height} Schritt${ew.waterLinkLength > 0 ? ' (Wassergraben)' : ''}`}</title>
        </rect>
      )}
      {segs.map(([a, b], i) => (
        <line
          key={i}
          x1={a.x}
          y1={a.y}
          x2={b.x}
          y2={b.y}
          stroke={massive ? (enc.type === 'Wehrmauer massiv' ? 'var(--wall-massive)' : 'var(--wall)') : 'var(--palisade)'}
          strokeWidth={thickness}
          strokeLinecap="square"
          strokeDasharray={enc.type === 'Palisade' ? `${0.6} ${0.25}` : undefined}
        />
      ))}
    </g>
  );
}

function pointAlong(from: Point, dir: Point, t: number): Point {
  return { x: from.x + dir.x * t, y: from.y + dir.y * t };
}

function BuildingShape({
  b,
  px,
  fontSize,
  selected,
  warn,
  opacity,
  fill,
  band,
  onPointerDown,
}: {
  fill?: string;
  band?: string;
  b: Building;
  px: number;
  fontSize: number;
  selected: boolean;
  warn: boolean;
  opacity: number;
  onPointerDown: (e: RPointerEvent) => void;
}) {
  const r = footprintRect(b);
  const deselected = b.status === 'abgewählt';
  const existing = b.status === 'bestehend';
  const color = fill ?? categoryColor(b.category);
  // Eingangsseite als Markierung: unrotiert Süden; Rotation dreht im Uhrzeigersinn
  const doorSide = ({ 0: 's', 90: 'w', 180: 'n', 270: 'e' } as const)[b.rotation];
  const door = {
    s: { x: r.x + r.width / 2, y: r.y + r.depth },
    n: { x: r.x + r.width / 2, y: r.y },
    w: { x: r.x, y: r.y + r.depth / 2 },
    e: { x: r.x + r.width, y: r.y + r.depth / 2 },
  }[doorSide];
  return (
    <g
      opacity={opacity * (deselected ? 0.5 : 1)}
      onPointerDown={onPointerDown}
      className="obj building"
      data-testid={`building-${b.id}`}
      data-building-name={b.name}
    >
      <title>{`${b.name} – ${formatNum(r.width)} × ${formatNum(r.depth)} Schritt (${b.status})${b.rental && b.rental.mode !== 'keine' ? ' – zur Vermietung' : ''}`}</title>
      <rect
        x={r.x}
        y={r.y}
        width={r.width}
        height={r.depth}
        fill={deselected ? 'none' : color}
        fillOpacity={existing ? 1 : 0.75}
        stroke={selected ? 'var(--sel)' : warn ? 'var(--warn)' : 'var(--line)'}
        strokeWidth={(selected ? 2.5 : warn ? 2 : 1) * px}
        strokeDasharray={deselected ? `${4 * px} ${3 * px}` : b.parentId ? `${2 * px} ${1.5 * px}` : undefined}
      />
      {band && !deselected && (
        <rect x={r.x} y={r.y} width={r.width} height={Math.min(r.depth / 3, Math.max(r.depth / 5, 4 * px))} fill={band} stroke="var(--line)" strokeWidth={px * 0.6} pointerEvents="none" data-testid={`band-${b.id}`} />
      )}
      {existing && (
        <rect x={r.x + 3 * px} y={r.y + 3 * px} width={Math.max(0, r.width - 6 * px)} height={Math.max(0, r.depth - 6 * px)} fill="none" stroke="var(--line)" strokeWidth={px} pointerEvents="none" />
      )}
      {b.floors.length > 1 && (
        <text x={r.x + r.width - 2 * px} y={r.y + fontSize} fontSize={fontSize * 0.8} textAnchor="end" className="floor-badge" pointerEvents="none">
          {b.floors.length} G
        </text>
      )}
      <circle cx={door.x} cy={door.y} r={2.5 * px} fill="var(--line)" pointerEvents="none" />
      {b.rental && b.rental.mode !== 'keine' && (
        <g pointerEvents="none" className="rent-badge">
          <circle cx={r.x + 7 * px} cy={r.y + 7 * px} r={5 * px} fill="var(--rent)" stroke="var(--line)" strokeWidth={px} />
          <text x={r.x + 7 * px} y={r.y + 7 * px + 2.6 * px} fontSize={7 * px} textAnchor="middle" fontWeight={700}>M</text>
        </g>
      )}
    </g>
  );
}

function Dimensions({ r, px, fontSize }: { r: Rect; px: number; fontSize: number }) {
  const off = 14 * px;
  return (
    <g className="dims map-label-halo" pointerEvents="none" strokeWidth={3 * px}>
      <line x1={r.x} y1={r.y - off} x2={r.x + r.width} y2={r.y - off} strokeWidth={px} />
      <line x1={r.x} y1={r.y - off - 4 * px} x2={r.x} y2={r.y - off + 4 * px} strokeWidth={px} />
      <line x1={r.x + r.width} y1={r.y - off - 4 * px} x2={r.x + r.width} y2={r.y - off + 4 * px} strokeWidth={px} />
      <text x={r.x + r.width / 2} y={r.y - off - 3 * px} fontSize={fontSize} textAnchor="middle">
        {formatNum(r.width)} Schritt
      </text>
      <line x1={r.x - off} y1={r.y} x2={r.x - off} y2={r.y + r.depth} strokeWidth={px} />
      <line x1={r.x - off - 4 * px} y1={r.y} x2={r.x - off + 4 * px} y2={r.y} strokeWidth={px} />
      <line x1={r.x - off - 4 * px} y1={r.y + r.depth} x2={r.x - off + 4 * px} y2={r.y + r.depth} strokeWidth={px} />
      <text
        x={r.x - off - 3 * px}
        y={r.y + r.depth / 2}
        fontSize={fontSize}
        textAnchor="middle"
        transform={`rotate(-90 ${r.x - off - 3 * px} ${r.y + r.depth / 2})`}
      >
        {formatNum(r.depth)} Schritt
      </text>
      <text x={r.x + r.width + 4 * px} y={r.y + r.depth + fontSize} fontSize={fontSize * 0.9}>
        {formatNum(r.width * r.depth)} Rechtschritt
      </text>
    </g>
  );
}

function zoneTitle(z: Zone): string {
  const inc = zoneAnnualIncomeD(z);
  const parts = [z.name];
  if (z.kind === 'reserve') parts.push(z.purchased ? 'Reserve, erworben' : 'Reserve, nicht erworben');
  if (inc > 0) parts.push(`Ertrag ${formatNum(Math.round(inc * 100) / 100)} D/Jahr`);
  return parts.join(' – ');
}

const toBox = (r: Rect): Box => ({ x: r.x, y: r.y, w: r.width, h: r.depth });

let sharedMeasure: ReturnType<typeof createCanvasMeasure> | null = null;
function measureFn() {
  if (!sharedMeasure) {
    const family = typeof document !== 'undefined' ? getComputedStyle(document.body).fontFamily || 'sans-serif' : 'sans-serif';
    sharedMeasure = createCanvasMeasure(family);
  }
  return sharedMeasure;
}

/**
 * Alle Planbeschriftungen berechnen. Jede Beschriftung bleibt in ihrer Form und meidet Objekte,
 * die im Plan darüber gezeichnet werden (Zeichenreihenfolge = z), sowie bereits gesetzte Beschriftungen.
 */
function useMapLabels(
  p: Project,
  selection: SelectionItem[],
  px: number,
  fontSize: number,
  showZones: boolean,
  show: boolean,
  showWells: boolean,
): PlacedLabel[] {
  const phase = p.settings.phaseFilter;
  return useMemo(() => {
    if (!show) return [];
    // Formen in Zeichenreihenfolge (z wie im SVG oben)
    type Shape = { id: string; z: number; box: Box };
    const shapes: Shape[] = [];
    if (showZones) {
      p.zones.forEach((z, i) => shapes.push({ id: z.id, z: (z.kind === 'reserve' ? 0 : 1) + i * 1e-4, box: toBox(z) }));
    }
    p.parcels.forEach((pa, i) => shapes.push({ id: pa.id, z: 2 + i * 1e-4, box: toBox(pa) }));
    p.roads.forEach((r, i) => shapes.push({ id: r.id, z: 3 + i * 1e-4, box: toBox(r) }));
    const badgeH = fontSize * 1.05;
    p.buildings.forEach((b, i) => {
      const r = footprintRect(b);
      shapes.push({ id: b.id, z: 5 + i * 1e-4, box: toBox(r) });
      if (b.rental && b.rental.mode !== 'keine') {
        shapes.push({ id: `${b.id}:badge-rent`, z: 5 + i * 1e-4 + 5e-5, box: { x: r.x, y: r.y, w: 13 * px, h: 13 * px } });
      }
      if (b.floors.length > 1) {
        const bw = fontSize * 0.8 * 2 + 4 * px;
        shapes.push({ id: `${b.id}:badge`, z: 5 + i * 1e-4 + 5e-5, box: { x: r.x + r.width - 2 * px - bw, y: r.y, w: bw, h: badgeH } });
      }
    });
    if (p.infrastructure.enclosure.type !== 'Keine') {
      for (const g of p.infrastructure.gates) {
        if (g.gatehouse && g.gatehouse.floors > 0) shapes.push({ id: g.id, z: 6, box: toBox(gatehouseRect(enclosureFrame(p), g)) });
      }
    }
    p.infrastructure.wells.forEach((w) => shapes.push({ id: w.id, z: 7, box: { x: w.x - 1.2, y: w.y - 1.2, w: 2.4, h: 2.4 } }));
    p.infrastructure.turrets.forEach((t) => shapes.push({ id: t.id, z: 7, box: { x: t.x - 0.75, y: t.y - 0.75, w: 1.5, h: 1.5 } }));

    const above = (id: string, z: number, owner: Box) =>
      shapes.filter((sh) => sh.z > z && sh.id !== id && intersects(sh.box, owner)).map((sh) => sh.box);
    const zOf = (id: string) => shapes.find((sh) => sh.id === id)?.z ?? 0;
    const dimOf = (ph: string | undefined) => (phase && ph !== phase ? 0.35 : 1);

    const reqs: LabelRequest[] = [];
    for (const b of p.buildings) {
      const owner = toBox(footprintRect(b));
      const z = zOf(b.id);
      const avoid = shapes.filter((sh) => (sh.z > z || sh.id.startsWith(`${b.id}:badge`)) && sh.id !== b.id && intersects(sh.box, owner)).map((sh) => sh.box);
      reqs.push({
        id: b.id,
        className: 'building-label',
        owner,
        lines: [{ text: b.name, bold: true, wrap: true }],
        placement: 'center',
        allowVertical: true,
        allowDiagonal: true,
        avoid,
        opacity: dimOf(b.phase) * (b.status === 'abgewählt' ? 0.5 : 1),
      });
    }
    for (const r of p.roads) {
      const owner = toBox(r);
      reqs.push({ id: r.id, className: 'road-label', owner, lines: [{ text: r.name, scale: 0.9 }], placement: 'along', allowVertical: true, avoid: above(r.id, zOf(r.id), owner), opacity: dimOf(r.phase || p.phases[0]?.name) });
    }
    if (showWells) {
      for (const w of p.infrastructure.wells) {
        const owner = { x: w.x - 1.2, y: w.y - 1.2, w: 2.4, h: 2.4 };
        const avoid = shapes.filter((sh) => sh.z >= 5 && sh.id !== w.id).map((sh) => sh.box);
        reqs.push({ id: w.id, className: 'well-label', owner, lines: [{ text: w.kind === 'Zisterne' ? 'Zisterne' : 'Brunnen', scale: 0.85 }], placement: 'point', avoid, opacity: dimOf(w.phase) });
      }
      for (const t of p.infrastructure.turrets) {
        const owner = { x: t.x - 0.75, y: t.y - 0.75, w: 1.5, h: 1.5 };
        const avoid = shapes.filter((sh) => sh.z >= 5 && sh.id !== t.id).map((sh) => sh.box);
        reqs.push({ id: t.id, className: 'well-label', owner, lines: [{ text: t.name, scale: 0.85 }], placement: 'point', avoid, opacity: dimOf(t.phase) });
      }
    }
    if (showZones) {
      const zones = [...p.zones.filter((z) => z.kind !== 'reserve'), ...p.zones.filter((z) => z.kind === 'reserve')];
      for (const z of zones) {
        const owner = toBox(z);
        const inc = zoneAnnualIncomeD(z);
        const lines: LabelRequest['lines'] = [{ text: z.name, bold: true }];
        // nicht erworben zeigt bereits die Schraffur; nur „erworben“ ausdrücklich nennen
        if (z.kind === 'reserve' && z.purchased) lines.push({ text: 'Reserve · erworben', scale: 0.85, optional: true });
        if (inc > 0) lines.push({ text: `Ertrag ${formatNum(Math.round(inc * 100) / 100)} D/Jahr`, scale: 0.85, optional: true });
        reqs.push({ id: z.id, className: 'zone-label', owner, lines, placement: 'corners', avoid: above(z.id, zOf(z.id), owner) });
      }
    }
    for (const pa of p.parcels) {
      const owner = toBox(pa);
      reqs.push({ id: pa.id, className: 'parcel-label', owner, lines: [{ text: pa.name, scale: 0.9 }], placement: 'corners', avoid: above(pa.id, zOf(pa.id), owner), opacity: dimOf(pa.phase) });
    }
    // Ausgewählte Objekte zuerst (Vorrang)
    const selIds = new Set(selection.map((x) => x.id));
    reqs.sort((a, b) => Number(selIds.has(b.id)) - Number(selIds.has(a.id)));
    return layoutLabels(reqs, { fontSize, minFontSize: fontSize * 0.78, pad: 3 * px, measure: measureFn() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p, selection, px, fontSize, showZones, show, showWells, phase]);
}
