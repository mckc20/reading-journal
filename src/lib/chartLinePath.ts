interface LinePoint {
  x: number;
  y: number;
}

export function curvedLineSegment(from: LinePoint, to: LinePoint): string {
  const handle = (to.x - from.x) / 3;
  return `C ${from.x + handle},${from.y} ${to.x - handle},${to.y} ${to.x},${to.y}`;
}

export function curvedLinePath(points: readonly LinePoint[]): string {
  const first = points[0];
  if (!first) return "";
  if (points.length === 1) return `M ${first.x - 2},${first.y} H ${first.x + 2}`;

  return `M ${first.x},${first.y} ${points.slice(1).map((point, index) => curvedLineSegment(points[index], point)).join(" ")}`;
}
