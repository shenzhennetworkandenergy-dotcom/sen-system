export function orbitPosition(index: number, count: number, turn: number) {
  const ringCount = Math.max(1, Math.ceil(count / 11));
  const ring = index % ringCount;
  const angle = Math.PI * 2 * (Math.floor(index / ringCount) / Math.ceil(count / ringCount) + turn + ring * 0.06) + 1.42;
  const depth = Math.sin(angle);
  const horizontal = Math.cos(angle);
  const near = (depth + 1) / 2;
  const behind = depth < 0;
  const verticalRadius = behind ? 24 : 33;
  return {
    left: 50 + horizontal * Math.max(10, 41 - ring * 7),
    top: 50 + depth * Math.max(8, verticalRadius - ring * 4) - horizontal * 8,
    scale: 0.76 + near * 0.43,
    z: behind ? Math.round(2 + near * 8) : Math.round(12 + near * 12),
  };
}
