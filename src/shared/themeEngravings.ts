// Mist Isle's falloff keeps the inner lines crisp before easing out.
export function taper(position: number, start = 0.5, floor = 0.15): number {
  const outer = Math.max(0, (position - start) / (1 - start));
  return 1 - (1 - floor) * outer ** 2;
}
