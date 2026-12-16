import { useMemo, type KeyboardEvent, type PointerEvent } from 'react';
import { formatElapsed, formatNumber, MISSING } from '../lib/format';
import { axisTicks, cumulativeKm, extentOf, indexAtKm, profilePath } from '../lib/profile';
import type { RidePoints } from '../types';

interface RideProfileProps {
  ride: RidePoints;
  /** Index of the inspected point, or null when nothing is inspected. */
  cursor: number | null;
  onCursorChange: (index: number | null) => void;
}

const KMH_PER_MPS = 3.6;

export function RideProfile({ ride, cursor, onCursorChange }: RideProfileProps) {
  const distances = useMemo(() => cumulativeKm(ride.points), [ride]);
  const speeds = useMemo(() => ride.speeds?.map((speed) => speed * KMH_PER_MPS) ?? null, [ride]);
  const total = distances.at(-1) ?? 0;
  const lastIndex = distances.length - 1;
  const position = cursor === null ? null : ((distances[cursor] ?? 0) / (total || 1)) * 100;

  const inspect = (event: PointerEvent<HTMLElement>) => {
    const plot = event.target instanceof Element && event.target.closest('.chart-plot');
    if (!plot) return;
    const box = plot.getBoundingClientRect();
    const share = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    onCursorChange(indexAtKm(distances, share * total));
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') return onCursorChange(null);
    const km = distances[cursor ?? 0] ?? 0;
    const at = (target: number) => indexAtKm(distances, Math.min(total, Math.max(0, target)));
    const forward = Math.min(lastIndex, Math.max((cursor ?? 0) + 1, at(km + total / 100)));
    const targets: Record<string, number> = {
      ArrowRight: forward,
      ArrowUp: forward,
      ArrowLeft: at(km - total / 100),
      ArrowDown: at(km - total / 100),
      PageUp: at(km + total / 10),
      PageDown: at(km - total / 10),
      Home: 0,
      End: lastIndex,
    };
    const next = targets[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onCursorChange(next);
  };

  const elevation = cursor === null ? undefined : ride.altitudes?.[cursor];
  const speed = cursor === null ? undefined : speeds?.[cursor];
  const summary =
    cursor === null
      ? 'Start of the ride'
      : [
          `${formatNumber(distances[cursor], 1)} km`,
          ride.times && `${formatElapsed(ride.times[cursor])} elapsed`,
          ride.altitudes && `${formatNumber(elevation)} m`,
          speeds && `${formatNumber(speed)} km/h`,
        ]
          .filter(Boolean)
          .join(', ');

  return (
    <section className="card profile" aria-label="Elevation and speed along the ride">
      <p>
        {cursor === null ? (
          <span className="muted">Point at a chart to find that spot on the map</span>
        ) : (
          <>
            <strong>{formatNumber(distances[cursor], 1)} km</strong>{' '}
            <span className="muted">of {formatNumber(total, 1)}, {formatElapsed(ride.times?.[cursor])} elapsed</span>
          </>
        )}
      </p>
      <div
        className="profile-charts"
        role="slider"
        tabIndex={0}
        aria-label="Position along the ride"
        aria-valuemin={0}
        aria-valuemax={Math.round(total * 10) / 10}
        aria-valuenow={cursor === null ? 0 : Math.round((distances[cursor] ?? 0) * 10) / 10}
        aria-valuetext={summary}
        onKeyDown={onKeyDown}
        onPointerDown={inspect}
        onPointerMove={inspect}
        onPointerLeave={(event) => event.pointerType === 'mouse' && onCursorChange(null)}
      >
        <Chart label="Elevation" unit="m" distances={distances} values={ride.altitudes} current={elevation} position={position} />
        <Chart label="Speed" unit="km/h" distances={distances} values={speeds} current={speed} position={position} fromZero />
      </div>
    </section>
  );
}

interface ChartProps {
  label: string;
  unit: string;
  distances: number[];
  values: number[] | null;
  current: number | undefined;
  position: number | null;
  fromZero?: boolean;
}

function Chart({ label, unit, distances, values, current, position, fromZero = false }: ChartProps) {
  const plot = useMemo(() => {
    if (!values) return null;
    const extent = extentOf(values);
    const { ticks, range } = axisTicks(fromZero ? { ...extent, min: 0 } : extent);
    return { extent, range, ticks, path: profilePath(distances, values, range) };
  }, [distances, values, fromZero]);

  if (!plot) return <p className="muted">{label}: not stored for this ride</p>;

  const toTop = (value: number) => 100 - ((value - plot.range.min) / (plot.range.max - plot.range.min)) * 100;
  return (
    <figure className="chart">
      <figcaption>
        {label}{' '}
        <strong>
          {position === null
            ? `${formatNumber(plot.extent.min)} to ${formatNumber(plot.extent.max)}`
            : current === undefined ? MISSING : formatNumber(current)}{' '}
          {unit}
        </strong>
      </figcaption>
      <div className="chart-plot">
        {plot.ticks.map((tick, index) => (
          <span key={tick} className="chart-tick" style={{ top: `${toTop(tick)}%` }}>
            {(index === 0 || index === plot.ticks.length - 1) && <span>{formatNumber(tick)}</span>}
          </span>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path className="chart-area" d={`${plot.path}L100,100L0,100Z`} />
          <path className="chart-line" d={plot.path} vectorEffect="non-scaling-stroke" />
        </svg>
        {position !== null && (
          <>
            <span className="chart-cursor" style={{ left: `${position}%` }} />
            {current !== undefined && (
              <span className="chart-dot" style={{ left: `${position}%`, top: `${toTop(current)}%` }} />
            )}
          </>
        )}
      </div>
    </figure>
  );
}
