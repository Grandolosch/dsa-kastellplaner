import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { useStore, isSelected, type SelectionItem, type SelectionKind } from '../state/store';
import type { Building, Point, Project, Rect } from '../domain/types';
import {
  footprintRect,
  gateCenter,
  gatehouseRect,
  gateInterval,
  niceLength,
  sideLength,
  snap,
} from '../geometry/geometry';
import {
  applyMove,
  getRect,
  handlePosition,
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
import { zoneAnnualIncomeD } from '../rules/income';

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
  const { project: p, derived, selection, select, update } = useStore();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [cam, setCam] = useState<Camera>({ x: -10, y: -10, scale: 4 });
  const [cursor, setCursor] = useState<Point | null>(null);
  const drag = useRef<Drag | null>(null);
  const fitted = useRef(false);
  const s = p.settings;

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
        const len = sideLength(draft.site, g.side);
        const along = g.side === 'north' || g.side === 'south' ? w.x : w.y;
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

  // Zentrieren auf ausgewähltes Objekt bei Auswahl aus der Tabelle (wenn außerhalb der Ansicht)
  useEffect(() => {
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

  const scaleLen = niceLength(110 / cam.scale);
  const scaleBarPx = scaleLen * cam.scale;

  const enclosed = p.infrastructure.enclosure.type !== 'Keine';
  const singleSel = selection.length === 1 ? selection[0] : null;
  const selRect = singleSel && RECT_KINDS.includes(singleSel.kind) ? getRect(p, singleSel.kind, singleSel.id) : null;

  const grid = s.grid;
  const majorGrid = grid === 1 ? 10 : grid === 5 ? 50 : 100;
  const showMinor = grid * cam.scale >= 4;

  return (
    <div className="map-wrap" ref={wrapRef} data-testid="map">
      <svg
        ref={svgRef}
        className="map-svg"
        viewBox={`${cam.x} ${cam.y} ${vbW} ${vbH}`}
        preserveAspectRatio="xMidYMid meet"
        width={size.w}
        height={size.h}
        onPointerDown={(e) => (e.button === 0 || e.button === 1 ? startPan(e) : undefined)}
        onPointerMove={onPointerMove}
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
              {s.showLabels && (
                <text x={z.x + 1} y={z.y + 1 + fontSize} fontSize={fontSize} className="zone-label">
                  {z.name}
                  {z.kind === 'reserve' ? (z.purchased ? ' – erworben' : ' – nicht erworben, nicht bebaut') : ''}
                  {zoneAnnualIncomeD(z) > 0 ? ` · Ertrag ${formatNum(Math.round(zoneAnnualIncomeD(z) * 100) / 100)} D/Jahr` : ''}
                </text>
              )}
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
              {s.showLabels && (
                <text x={z.x + 1} y={z.y + 1 + fontSize} fontSize={fontSize} className="zone-label">
                  {z.name}
                  {z.kind === 'reserve' ? (z.purchased ? ' – erworben' : ' – nicht erworben, nicht bebaut') : ''}
                  {zoneAnnualIncomeD(z) > 0 ? ` · Ertrag ${formatNum(Math.round(zoneAnnualIncomeD(z) * 100) / 100)} D/Jahr` : ''}
                </text>
              )}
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
            {s.showLabels && pa.width / px > pa.name.length * 5.5 && (
              <text x={pa.x + 0.5} y={pa.y + pa.depth - 0.5} fontSize={fontSize * 0.9} className="parcel-label">
                {pa.name}
              </text>
            )}
          </g>
        ))}

        {/* Straßen */}
        {p.roads.map((r) => (
          <g key={r.id} onPointerDown={(e) => startObject(e, 'road', r.id)} className="obj">
            <rect
              x={r.x}
              y={r.y}
              width={r.width}
              height={r.depth}
              fill="var(--road)"
              stroke={isSelected(selection, 'road', r.id) ? 'var(--sel)' : 'none'}
              strokeWidth={2.5 * px}
            />
            {s.showLabels && r.width * cam.scale > 30 && r.depth * cam.scale > 8 && (
              <text
                x={r.x + r.width / 2}
                y={r.y + r.depth / 2}
                fontSize={fontSize * 0.9}
                className="road-label"
                textAnchor="middle"
                dominantBaseline="central"
                transform={r.depth > r.width ? `rotate(-90 ${r.x + r.width / 2} ${r.y + r.depth / 2})` : undefined}
              >
                {r.name}
              </text>
            )}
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
        <Enclosure p={p} px={px} />

        {/* Gebäude */}
        {p.buildings.map((b) => (
          <BuildingShape
            key={b.id}
            b={b}
            px={px}
            fontSize={fontSize}
            selected={isSelected(selection, 'building', b.id)}
            warn={issueIds.has(b.id)}
            showLabel={s.showLabels}
            opacity={dim(b.phase)}
            onPointerDown={(e) => startObject(e, 'building', b.id)}
          />
        ))}

        {/* Tore & Torhäuser */}
        {p.infrastructure.gates.map((g) => {
          const c = gateCenter(p.site, g);
          const gh = gatehouseRect(p.site, g);
          const sel = isSelected(selection, 'gate', g.id);
          const horiz = g.side === 'north' || g.side === 'south';
          return (
            <g key={g.id} opacity={(enclosed ? 1 : 0.45) * dim(g.phase)} onPointerDown={(e) => startGate(e, g.id)} className="obj gate">
              {g.gatehouse && g.gatehouse.floors > 0 && (
                <rect x={gh.x} y={gh.y} width={gh.width} height={gh.depth} fill="var(--gatehouse)" stroke={sel ? 'var(--sel)' : 'var(--line)'} strokeWidth={(sel ? 2.5 : 1) * px} />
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
                stroke={sel ? 'var(--sel)' : kind === 'cwall' ? 'var(--cwall)' : 'var(--sewer)'}
                strokeWidth={kind === 'cwall' ? Math.max(0.5, 3 * px) : 2 * px}
                strokeDasharray={kind === 'sewer' ? `${5 * px} ${3 * px}` : undefined}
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
              {s.showLabels && cam.scale > 3 && (
                <text x={w.x + 1.6} y={w.y + fontSize * 0.35} fontSize={fontSize * 0.85} className="well-label">
                  {w.kind === 'Zisterne' ? 'Zisterne' : 'Brunnen'}
                </text>
              )}
            </g>
          );
        })}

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
      <div className="map-overlay top-left zoom-buttons">
        <button onClick={() => zoomAt(1.25)} title="Vergrößern (+)" aria-label="Vergrößern">+</button>
        <button onClick={() => zoomAt(0.8)} title="Verkleinern (−)" aria-label="Verkleinern">−</button>
        <button onClick={() => fit()} title="Kastell einpassen" aria-label="Einpassen">⤢</button>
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
  const w = p.site.width;
  const d = p.site.depth;
  if (enc.type === 'Keine') {
    return <rect x={0} y={0} width={w} height={d} fill="none" stroke="var(--boundary)" strokeWidth={px} strokeDasharray={`${4 * px} ${3 * px}`} pointerEvents="none" />;
  }
  const thickness = enc.type === 'Wehrmauer' ? Math.max(1, 1 + enc.additionalThickness) : Math.max(0.6, 3 * px);
  const segs: [Point, Point][] = [];
  const sides: { side: 'north' | 'south' | 'west' | 'east'; from: Point; dir: Point }[] = [
    { side: 'north', from: { x: 0, y: 0 }, dir: { x: 1, y: 0 } },
    { side: 'south', from: { x: 0, y: d }, dir: { x: 1, y: 0 } },
    { side: 'west', from: { x: 0, y: 0 }, dir: { x: 0, y: 1 } },
    { side: 'east', from: { x: w, y: 0 }, dir: { x: 0, y: 1 } },
  ];
  for (const sd of sides) {
    const len = sd.side === 'north' || sd.side === 'south' ? w : d;
    const gaps = p.infrastructure.gates
      .filter((g) => g.side === sd.side)
      .map((g) => gateInterval(p.site, g))
      .sort((a, b) => a[0] - b[0]);
    let cur = 0;
    for (const [s0, e0] of gaps) {
      if (s0 > cur) segs.push([pointAlong(sd.from, sd.dir, cur), pointAlong(sd.from, sd.dir, s0)]);
      cur = Math.max(cur, e0);
    }
    if (cur < len) segs.push([pointAlong(sd.from, sd.dir, cur), pointAlong(sd.from, sd.dir, len)]);
  }
  return (
    <g pointerEvents="none">
      {segs.map(([a, b], i) => (
        <line
          key={i}
          x1={a.x}
          y1={a.y}
          x2={b.x}
          y2={b.y}
          stroke={enc.type === 'Wehrmauer' ? 'var(--wall)' : 'var(--palisade)'}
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
  showLabel,
  opacity,
  onPointerDown,
}: {
  b: Building;
  px: number;
  fontSize: number;
  selected: boolean;
  warn: boolean;
  showLabel: boolean;
  opacity: number;
  onPointerDown: (e: RPointerEvent) => void;
}) {
  const r = footprintRect(b);
  const deselected = b.status === 'abgewählt';
  const existing = b.status === 'bestehend';
  const color = categoryColor(b.category);
  // Eingangsseite als Markierung: unrotiert Süden; Rotation dreht im Uhrzeigersinn
  const doorSide = ({ 0: 's', 90: 'w', 180: 'n', 270: 'e' } as const)[b.rotation];
  const door = {
    s: { x: r.x + r.width / 2, y: r.y + r.depth },
    n: { x: r.x + r.width / 2, y: r.y },
    w: { x: r.x, y: r.y + r.depth / 2 },
    e: { x: r.x + r.width, y: r.y + r.depth / 2 },
  }[doorSide];
  const label = b.name;
  const fits = r.width / px > label.length * 5.5 || r.depth / px > 60;
  const vertical = r.depth > r.width * 1.4 && r.width / px < label.length * 5.5;
  return (
    <g
      opacity={opacity * (deselected ? 0.5 : 1)}
      onPointerDown={onPointerDown}
      className="obj building"
      data-testid={`building-${b.id}`}
      data-building-name={b.name}
    >
      <title>{`${b.name} – ${formatNum(r.width)} × ${formatNum(r.depth)} Schritt (${b.status})`}</title>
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
      {existing && (
        <rect x={r.x + 3 * px} y={r.y + 3 * px} width={Math.max(0, r.width - 6 * px)} height={Math.max(0, r.depth - 6 * px)} fill="none" stroke="var(--line)" strokeWidth={px} pointerEvents="none" />
      )}
      {b.floors.length > 1 && (
        <text x={r.x + r.width - 2 * px} y={r.y + fontSize} fontSize={fontSize * 0.8} textAnchor="end" className="floor-badge" pointerEvents="none">
          {b.floors.length} G
        </text>
      )}
      <circle cx={door.x} cy={door.y} r={2.5 * px} fill="var(--line)" pointerEvents="none" />
      {showLabel && (fits || vertical) && (
        <text
          x={r.x + r.width / 2}
          y={r.y + r.depth / 2}
          fontSize={fontSize}
          textAnchor="middle"
          dominantBaseline="central"
          className="building-label"
          pointerEvents="none"
          transform={vertical ? `rotate(-90 ${r.x + r.width / 2} ${r.y + r.depth / 2})` : undefined}
        >
          {label}
        </text>
      )}
    </g>
  );
}

function Dimensions({ r, px, fontSize }: { r: Rect; px: number; fontSize: number }) {
  const off = 14 * px;
  return (
    <g className="dims" pointerEvents="none">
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
