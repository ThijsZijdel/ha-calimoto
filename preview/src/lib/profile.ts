import type { LatLon } from '../types';

/** Distance travelled at each point, in km. */
export function cumulativeKm(points: LatLon[]): number[] {
  const rad = Math.PI / 180;
  let km = 0;
  return points.map(([lat, lon], index) => {
    const previous = points[index - 1];
    if (previous) {
      const [fromLat, fromLon] = previous;
      const h =
        Math.sin(((lat - fromLat) * rad) / 2) ** 2 +
        Math.cos(fromLat * rad) * Math.cos(lat * rad) * Math.sin(((lon - fromLon) * rad) / 2) ** 2;
      km += 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
    }
    return km;
  });
}

/** Index of the last point at or before `km`. */
export function indexAtKm(distances: number[], km: number): number {
  let low = 0;
  let high = distances.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if ((distances[middle] ?? Infinity) <= km) low = middle;
    else high = middle - 1;
  }
  return low;
}

export interface Extent {
  min: number;
  max: number;
}

export function extentOf(values: number[]): Extent {
  let min = Infinity;
  let max = -Infinity;
  for (const value of values) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return { min, max };
}

/** Round axis ticks that cover the extent, about three intervals apart, and the range they span. */
export function axisTicks({ min, max }: Extent): { ticks: number[]; range: Extent } {
  const rough = (max - min || 1) / 3;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = magnitude * ([1, 2, 5, 10].find((factor) => factor * magnitude >= rough) ?? 10);
  const first = Math.floor(min / step);
  const last = Math.max(Math.ceil(max / step), first + 1);
  const ticks = Array.from({ length: last - first + 1 }, (_, index) => (first + index) * step);
  return { ticks, range: { min: first * step, max: last * step } };
}

const BUCKETS = 400;

/**
 * SVG path of `values` over distance in a 100 × 100 box. Long rides are reduced to the lowest and
 * highest value per slice, so short peaks stay visible.
 */
export function profilePath(distances: number[], values: number[], range: Extent): string {
  const total = distances.at(-1) || 1;
  const size = Math.max(1, Math.ceil(values.length / BUCKETS));
  // `distances` and `values` both have one entry per ride point.
  const samples = values.map((value, index) => ({ km: distances[index]!, value }));
  const commands: string[] = [];
  for (let start = 0; start < samples.length; start += size) {
    const slice = samples.slice(start, start + size);
    const low = slice.reduce((lowest, sample) => (sample.value < lowest.value ? sample : lowest));
    const high = slice.reduce((highest, sample) => (sample.value > highest.value ? sample : highest));
    for (const { km, value } of slice.filter((sample) => sample === low || sample === high)) {
      const x = (km / total) * 100;
      const y = 100 - ((value - range.min) / (range.max - range.min)) * 100;
      commands.push(`${x.toFixed(2)},${y.toFixed(2)}`);
    }
  }
  return `M${commands.join('L')}`;
}
