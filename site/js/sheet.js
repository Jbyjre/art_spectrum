// Draws the flat preview of a print. Shading shows height: darker is lower.
// The real thing is one solid color with raised lines.

import { CARD, CELL, HOLE, HOLES, SIDE, STAMP_ART, STAMP_TOP } from './designs.js';
import { bandDistance, drawing, outlines } from './pattern.js';

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (hex, to, t) => `rgb(${rgb(hex).map((v, i) => Math.round(v * (1 - t) + to[i] * t)).join()})`;
const shade = (hex, k) => (k < 1 ? mix(hex, [18, 22, 26], 1 - k) : mix(hex, [255, 255, 255], k - 1));
const HEIGHTS = [0.56, 0.72, 0.9, 1.12];

function toPath(rings) {
  const path = new Path2D();
  for (const ring of rings) {
    ring.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
    path.closePath();
  }
  return path;
}

const patterns = new Map();
function patternOf(shares) {
  const key = shares.map((r) => r.toFixed(4)).join();
  if (!patterns.has(key)) {
    if (patterns.size > 200) patterns.clear();
    patterns.set(key, drawing(shares).map(toPath));
  }
  return patterns.get(key);
}

// A pattern `size` wide with its middle at x, y.
export function drawPattern(ctx, shares, hex, x, y, size, turns = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 2, -size / 2);
  ctx.rotate((turns * Math.PI) / 2);
  ctx.fillStyle = shade(hex, HEIGHTS[0]);
  ctx.fillRect(-1, -1, 2, 2);
  patternOf(shares).forEach((path, i) => {
    ctx.fillStyle = shade(hex, HEIGHTS[i + 1]);
    ctx.fill(path, 'evenodd');
  });
  ctx.restore();
}

const distances = new Map();
function bandPath(band, wide) {
  const n = 91, size = SIDE / 8 - 1.2, key = `${band}:${wide.toFixed(2)}`;
  if (!distances.has(band)) distances.set(band, bandDistance(band, n, 1, size).map((d) => -d));
  if (!patterns.has(key)) patterns.set(key, toPath(outlines(distances.get(band), n, -wide / 2, 1)));
  return patterns.get(key);
}

function words(ctx, text, x, y, size, color, align = 'left', longest) {
  ctx.fillStyle = color;
  ctx.font = `750 ${size * 1.42}px Archivo, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x, y, longest);
}

// Every design as { size, spots: [{ tile, x, y, w, h }], draw(ctx) } in millimeters.
export function layout(design, tiles, base, title, loose) {
  const rows = Math.max(...tiles.map((t) => t.row)) + 1, spots = [];
  const ink = (hex) => shade(hex, 0.86);

  if (design === 'cards') {
    const list = [...new Set(tiles.map((t) => t.spot))], across = Math.min(4, list.length), space = 5;
    const size = [across * (CARD.w + space) - space, Math.ceil(list.length / across) * (CARD.h + space) - space];
    for (const t of tiles) {
      const i = list.indexOf(t.spot), x = (i % across) * (CARD.w + space), y = Math.floor(i / across) * (CARD.h + space);
      spots.push({ tile: t, x: x + (CARD.w - CARD.art) / 2, y: y + CARD.top + (t.side === 'art' ? 0 : CARD.art + CARD.gap), w: CARD.art, h: CARD.art, card: [x, y] });
    }
    return { size, spots, draw(ctx) {
      for (const s of spots) {
        const [x, y] = s.card, { spool, spot } = s.tile;
        if (s.tile.side === 'art') {
          ctx.fillStyle = base.hex;
          ctx.beginPath();
          ctx.roundRect(x, y, CARD.w, CARD.h, 2);
          ctx.arc(x + CARD.w - 6.5, y + CARD.h - 6.8, 2.2, 0, 7);
          ctx.fill('evenodd');
          words(ctx, spool.name, x + 4, y + CARD.h - 9.6, 4.2, ink(spool.hex), 'left', CARD.art);
          words(ctx, [title, `no. ${spot}`].filter(Boolean).join(', '), x + 4, y + CARD.h - 3.8, 2.9, ink(spool.hex), 'left', CARD.art - 8);
        }
        drawPattern(ctx, s.tile.shares, spool.hex, s.x + s.w / 2, s.y + s.h / 2, s.w, s.tile.turns);
      }
    } };
  }

  if (design === 'numbers') {
    const cell = SIDE / 8, half = (cell - 1.2) / 2, list = [...new Set(tiles.map((t) => t.spot))];
    for (const t of tiles) {
      const y = list.indexOf(t.spot) * cell;
      t.reading.forEach((share, band) => spots.push({ tile: t, band, share, x: band * cell, y, w: cell, h: cell }));
    }
    return { size: [SIDE, list.length * cell], spots, draw(ctx) {
      ctx.fillStyle = base.hex;
      ctx.fillRect(0, 0, SIDE, list.length * cell);
      for (const { tile, band, share, x, y } of spots) {
        ctx.save();
        ctx.translate(x + cell / 2, y + cell / 2);
        ctx.scale(half, -half);
        const s = tile.side === 'art' ? 1 : -1, d = 0.045;
        const corner = new Path2D();
        corner.moveTo(-s, s); corner.lineTo(-s, -s + s * d); corner.lineTo(s - s * d, s); corner.closePath();
        ctx.clip(corner);
        ctx.fillStyle = shade(tile.spool.hex, HEIGHTS[0]);
        ctx.fillRect(-1, -1, 2, 2);
        if (share >= 0.004) {
          ctx.fillStyle = shade(tile.spool.hex, HEIGHTS[1 + Math.min(2, Math.floor(share / 0.12))]);
          ctx.fill(bandPath(band, Math.max(0.8, Math.min(2.2, 6.8 * share + 0.44))), 'evenodd');
        }
        ctx.restore();
      }
    } };
  }

  const space = design === 'stamps' && loose ? 4 : 0, step = CELL + space;
  const size = [4 * step - space, rows * step - space];
  for (const t of tiles) spots.push({ tile: t, x: t.col * step, y: t.row * step, w: CELL, h: CELL });
  if (design === 'panel') {
    return { size, spots, draw(ctx) {
      ctx.fillStyle = base.hex;
      ctx.fillRect(0, 0, ...size);
      for (const { tile, x, y } of spots) drawPattern(ctx, tile.shares, tile.spool.hex, x + CELL / 2, y + CELL / 2, CELL - 1.6, tile.turns);
    } };
  }
  return { size, spots, draw(ctx) {
    const pitch = CELL / HOLES, holes = new Path2D();
    const hole = (x, y) => { holes.moveTo(x + HOLE / 2, y); holes.arc(x, y, HOLE / 2, 0, 7); };
    for (const { tile, x, y } of spots) {
      const left = x + (CELL - STAMP_ART) / 2, color = ink(tile.spool.hex);
      ctx.fillStyle = base.hex;
      ctx.fillRect(x, y, CELL, CELL);
      drawPattern(ctx, tile.shares, tile.spool.hex, x + CELL / 2, y + STAMP_TOP + STAMP_ART / 2, STAMP_ART, tile.turns);
      if (title) words(ctx, title.toUpperCase(), left, y + CELL - 2.9, 3, color, 'left', STAMP_ART - 6);
      words(ctx, String(tile.spot), left + STAMP_ART, y + CELL - 2.2, 4.6, color, 'right');
      for (let i = 0; i <= HOLES; i++) { hole(x + i * pitch, y); hole(x + i * pitch, y + CELL); hole(x, y + i * pitch); hole(x + CELL, y + i * pitch); }
    }
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = '#000';
    ctx.fill(holes);
    ctx.globalCompositeOperation = 'source-over';
  } };
}

// Fit a layout to the space it has. Returns millimeters per screen pixel for clicks.
export function render(canvas, plan, room, selected) {
  const [w, h] = plan.size, scale = Math.max(0.2, Math.min(room.width / w, room.height / h));
  const ratio = Math.min(3, window.devicePixelRatio || 1);
  canvas.width = Math.round(w * scale * ratio);
  canvas.height = Math.round(h * scale * ratio);
  canvas.style.width = `${w * scale}px`;
  canvas.style.height = `${h * scale}px`;
  const ctx = canvas.getContext('2d');
  ctx.scale(scale * ratio, scale * ratio);
  plan.draw(ctx);
  if (selected) {
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2.5 / scale;
    const seen = new Set();
    for (const s of plan.spots.filter((p) => p.tile.spot === selected)) {
      const key = `${s.x},${s.y}`;
      if (!seen.has(key) && s.band === undefined) ctx.strokeRect(s.x + 1, s.y + 1, s.w - 2, s.h - 2);
      seen.add(key);
    }
  }
  return 1 / scale;
}

