/**
 * Beschriftungs-Layout für den Lageplan.
 *
 * Grundsätze:
 * - Eine Flächenbeschriftung bleibt immer innerhalb ihrer eigenen Form (mit Innenabstand).
 * - Sie überdeckt keine Objekte, die im Plan darüber liegen (z. B. Gebäude auf einer Zone),
 *   und keine bereits gesetzte Beschriftung (Vorrang nach Reihenfolge der Anfragen).
 * - Passt der Text nicht, wird zuerst die Schrift verkleinert, dann gedreht (falls erlaubt),
 *   dann mit „…“ gekürzt. Passt auch das nicht, entfällt die Beschriftung (Tooltip bleibt).
 * Alle Maße in Weltkoordinaten (Schritt).
 */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LabelLine {
  text: string;
  bold?: boolean;
  /** relative Schriftgröße (1 = Grundgröße) */
  scale?: number;
  /** Zeile darf weggelassen werden, wenn kein Platz ist (nicht für die erste Zeile) */
  optional?: boolean;
}

export type Placement = 'center' | 'corners' | 'along' | 'point';

export interface LabelRequest {
  id: string;
  className: string;
  /** Fläche, in der die Beschriftung bleiben muss (bei 'point': das Symbol, neben dem sie steht) */
  owner: Box;
  lines: LabelLine[];
  placement: Placement;
  allowVertical?: boolean;
  /** Objekte, die über dem Eigentümer liegen und nicht überdeckt werden dürfen */
  avoid: Box[];
  opacity?: number;
}

export interface PlacedLine {
  text: string;
  bold: boolean;
  fontSize: number;
  /** Mittelpunkt-Versatz in y relativ zur Labelmitte (im ungedrehten Textsystem) */
  dy: number;
}

export interface PlacedLabel {
  id: string;
  className: string;
  cx: number;
  cy: number;
  vertical: boolean;
  lines: PlacedLine[];
  box: Box;
  opacity: number;
  /** Zeilen linksbündig (Ecken/Punkt) oder zentriert */
  align: 'start' | 'middle';
  /** x der linken Textkante im ungedrehten Textsystem (für align = start) */
  startX: number;
}

export type Measure = (text: string, fontSize: number, bold: boolean) => number;

export interface LayoutOptions {
  fontSize: number;
  minFontSize: number;
  /** Innenabstand zur Formkante */
  pad: number;
  measure: Measure;
}

const LINE_HEIGHT = 1.2;

/** Schätzung ohne Browser (Tests): mittlere Zeichenbreite */
export const estimateMeasure: Measure = (text, fontSize, bold) => text.length * fontSize * (bold ? 0.6 : 0.56);

export function intersects(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function inside(inner: Box, outer: Box): boolean {
  const e = 1e-9;
  return inner.x >= outer.x - e && inner.y >= outer.y - e && inner.x + inner.w <= outer.x + outer.w + e && inner.y + inner.h <= outer.y + outer.h + e;
}

/** Kürzt Text mit „…“, bis er in maxW passt; null, wenn weniger als 3 Zeichen übrig blieben */
export function truncate(text: string, maxW: number, fontSize: number, bold: boolean, measure: Measure): string | null {
  if (measure(text, fontSize, bold) <= maxW) return text;
  for (let n = text.length - 1; n >= 3; n--) {
    const t = text.slice(0, n).trimEnd() + '…';
    if (measure(t, fontSize, bold) <= maxW) return t;
  }
  return null;
}

interface Fitted {
  lines: PlacedLine[];
  w: number;
  h: number;
}

/** Zeilen für verfügbare Breite/Höhe einpassen (ungedrehtes Textsystem) */
function fitLines(req: LabelRequest, fs: number, availW: number, availH: number, allowTruncate: boolean, measure: Measure): Fitted | null {
  const out: { text: string; bold: boolean; fontSize: number }[] = [];
  let h = 0;
  let w = 0;
  for (let i = 0; i < req.lines.length; i++) {
    const l = req.lines[i];
    const lfs = fs * (l.scale ?? 1);
    const bold = !!l.bold;
    const lh = lfs * LINE_HEIGHT;
    if (h + lh > availH) {
      if (i === 0) return null;
      break; // weitere Zeilen entfallen
    }
    let text: string | null = l.text;
    if (measure(text, lfs, bold) > availW) {
      if (i > 0 && l.optional) continue;
      text = allowTruncate ? truncate(text, availW, lfs, bold, measure) : null;
      if (text === null) {
        if (i === 0) return null;
        continue;
      }
    }
    out.push({ text, bold, fontSize: lfs });
    h += lh;
    w = Math.max(w, measure(text, lfs, bold));
  }
  if (out.length === 0) return null;
  let y = -h / 2;
  const lines = out.map((l) => {
    const lh = l.fontSize * LINE_HEIGHT;
    const dy = y + lh / 2;
    y += lh;
    return { ...l, dy };
  });
  return { lines, w, h };
}

/** Kandidaten-Mittelpunkte für ein Label der Größe (w,h) in der Fläche */
function candidates(req: LabelRequest, area: Box, w: number, h: number, pad: number): { cx: number; cy: number }[] {
  const o = req.owner;
  const cx = area.x + area.w / 2;
  const cy = area.y + area.h / 2;
  const left = area.x + w / 2;
  const right = area.x + area.w - w / 2;
  const top = area.y + h / 2;
  const bottom = area.y + area.h - h / 2;
  switch (req.placement) {
    case 'center':
      // Mitte bevorzugt; weicht bei Hindernissen (z. B. Markierungen) innerhalb der Form aus
      return [{ cx, cy }, { cx, cy: bottom }, { cx: right, cy }, { cx, cy: top }, { cx: left, cy }, { cx: right, cy: bottom }];
    case 'corners':
      return [
        { cx: left, cy: top },
        { cx: right, cy: top },
        { cx: left, cy: bottom },
        { cx: right, cy: bottom },
        { cx, cy: top },
        { cx, cy: bottom },
        { cx, cy },
        { cx: left, cy },
        { cx: right, cy },
      ];
    case 'along': {
      const horizontal = area.w >= area.h;
      const ts = [0.5, 0.3, 0.7, 0.15, 0.85];
      return ts.map((t) =>
        horizontal
          ? { cx: Math.min(right, Math.max(left, area.x + area.w * t)), cy }
          : { cx, cy: Math.min(bottom, Math.max(top, area.y + area.h * t)) },
      );
    }
    case 'point': {
      const ocx = o.x + o.w / 2;
      const ocy = o.y + o.h / 2;
      return [
        { cx: o.x + o.w + pad + w / 2, cy: ocy },
        { cx: o.x - pad - w / 2, cy: ocy },
        { cx: ocx, cy: o.y + o.h + pad + h / 2 },
        { cx: ocx, cy: o.y - pad - h / 2 },
      ];
    }
  }
}

function placeOne(req: LabelRequest, placed: Box[], opt: LayoutOptions): PlacedLabel | null {
  const { pad, measure } = opt;
  const blocked = (b: Box) => req.avoid.some((a) => intersects(a, b)) || placed.some((a) => intersects(a, b));
  const sizes: number[] = [];
  for (let fs = opt.fontSize; fs > opt.minFontSize + 1e-9; fs *= 0.88) sizes.push(fs);
  sizes.push(opt.minFontSize);

  const o = req.owner;
  const area: Box = req.placement === 'point' ? o : { x: o.x + pad, y: o.y + pad, w: o.w - 2 * pad, h: o.h - 2 * pad };
  if (area.w <= 0 || area.h <= 0) return null;
  // Ausrichtungen: horizontal; vertikal nur, wenn erlaubt und die Form hochkant ist
  const orientations: boolean[] = [false];
  if (req.allowVertical && o.h > o.w) orientations.push(true);

  const tryFit = (allowTruncate: boolean): PlacedLabel | null => {
    for (const vertical of orientations) {
      for (const fs of sizes) {
        if (allowTruncate && fs !== opt.minFontSize) continue;
        const availW = req.placement === 'point' ? Infinity : vertical ? area.h : area.w;
        const availH = req.placement === 'point' ? Infinity : vertical ? area.w : area.h;
        const fit = fitLines(req, fs, availW, availH, allowTruncate, measure);
        if (!fit) continue;
        const bw = vertical ? fit.h : fit.w;
        const bh = vertical ? fit.w : fit.h;
        for (const c of candidates(req, area, bw, bh, pad)) {
          const box = { x: c.cx - bw / 2, y: c.cy - bh / 2, w: bw, h: bh };
          if (req.placement !== 'point' && !inside(box, area)) continue;
          if (blocked(box)) continue;
          const align = req.placement === 'corners' || req.placement === 'point' ? 'start' : 'middle';
          return { id: req.id, className: req.className, cx: c.cx, cy: c.cy, vertical, lines: fit.lines, box, opacity: req.opacity ?? 1, align, startX: c.cx - fit.w / 2 };
        }
      }
    }
    return null;
  };
  return tryFit(false) ?? tryFit(true);
}

/** Setzt Beschriftungen in der gegebenen Reihenfolge (= Vorrang). */
export function layoutLabels(reqs: LabelRequest[], opt: LayoutOptions): PlacedLabel[] {
  const placedBoxes: Box[] = [];
  const out: PlacedLabel[] = [];
  for (const r of reqs) {
    if (r.lines.length === 0 || !r.lines[0].text) continue;
    const pl = placeOne(r, placedBoxes, opt);
    if (pl) {
      out.push(pl);
      placedBoxes.push(pl.box);
    }
  }
  return out;
}

/** Textbreite im Browser per Canvas messen (gecacht, bei 100 px gemessen und skaliert). */
export function createCanvasMeasure(fontFamily: string): Measure {
  const cache = new Map<string, number>();
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = document.createElement('canvas').getContext('2d');
  } catch {
    ctx = null;
  }
  if (!ctx) return estimateMeasure;
  const c = ctx;
  return (text, fontSize, bold) => {
    const key = `${bold ? 'b' : 'n'}|${text}`;
    let w100 = cache.get(key);
    if (w100 === undefined) {
      c.font = `${bold ? 600 : 400} 100px ${fontFamily}`;
      w100 = c.measureText(text).width;
      cache.set(key, w100);
    }
    return (w100 / 100) * fontSize;
  };
}
