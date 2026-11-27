// Reine Geometrie-Helfer (keine Abhängigkeiten, kein DOM)
export const D2R = Math.PI / 180;
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const snap = (v, g) => Math.round(v / g) * g;

export function rotate(x, y, deg) {
  const a = deg * D2R, c = Math.cos(a), s = Math.sin(a);
  return [x * c - y * s, x * s + y * c];
}

/** Lotfußpunkt von p auf Strecke a-b: {t (0..1), q (Punkt), d (Abstand)} */
export function projectOnSegment(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  const q = [a[0] + t * dx, a[1] + t * dy];
  return { t, q, d: Math.hypot(p[0] - q[0], p[1] - q[1]) };
}

const ccw = (a, b, c) => (c[1] - a[1]) * (b[0] - a[0]) - (b[1] - a[1]) * (c[0] - a[0]);

export function segmentsIntersect(a, b, c, d) {
  const d1 = ccw(a, b, c), d2 = ccw(a, b, d), d3 = ccw(c, d, a), d4 = ccw(c, d, b);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

export function segmentDistance(a, b, c, d) {
  if (segmentsIntersect(a, b, c, d)) return 0;
  return Math.min(
    projectOnSegment(a, c, d).d, projectOnSegment(b, c, d).d,
    projectOnSegment(c, a, b).d, projectOnSegment(d, a, b).d);
}
