/**
 * Two small charts drawn as plain SVG.
 *
 * A charting library would be several times the size of this whole app's
 * JavaScript, for two charts. These render server-shaped data directly and
 * scale to the container width.
 */

export interface Segment {
  name: string;
  value: number;
  color: string;
}

export const SERIES_COLORS = {
  pending: '#f59e0b',
  inProgress: '#0ea5e9',
  submitted: '#7c3aed',
  completed: '#22c55e',
  delayed: '#ef4444',
  created: '#0ea5e9',
};

/**
 * Horizontal stacked bars, one row per person. Horizontal because names read
 * far better on a narrow phone than rotated labels under vertical bars.
 */
export function StackedBarChart({
  rows,
  emptyMessage = 'No tasks in this period.',
}: {
  rows: { label: string; segments: Segment[] }[];
  emptyMessage?: string;
}) {
  const maxTotal = Math.max(
    1,
    ...rows.map((row) => row.segments.reduce((sum, segment) => sum + segment.value, 0))
  );

  if (rows.length === 0) {
    return <p className="text-small text-muted">{emptyMessage}</p>;
  }

  return (
    <div className="stack stack--tight">
      {rows.map((row) => {
        const total = row.segments.reduce((sum, segment) => sum + segment.value, 0);
        return (
          <div key={row.label}>
            <div className="row row--between" style={{ marginBottom: 3 }}>
              <span className="text-small text-bold">{row.label}</span>
              <span className="text-small text-muted">{total}</span>
            </div>
            <div
              style={{
                display: 'flex',
                height: 16,
                borderRadius: 8,
                overflow: 'hidden',
                background: 'var(--slate-100)',
              }}
              role="img"
              aria-label={`${row.label}: ${row.segments
                .filter((segment) => segment.value > 0)
                .map((segment) => `${segment.value} ${segment.name}`)
                .join(', ')}`}
            >
              {row.segments.map((segment) =>
                segment.value > 0 ? (
                  <div
                    key={segment.name}
                    title={`${segment.name}: ${segment.value}`}
                    style={{
                      width: `${(segment.value / maxTotal) * 100}%`,
                      background: segment.color,
                    }}
                  />
                ) : null
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function ChartLegend({ items }: { items: { name: string; color: string }[] }) {
  return (
    <div className="chart-legend">
      {items.map((item) => (
        <span key={item.name}>
          <span className="chart-legend__swatch" style={{ background: item.color }} />
          {item.name}
        </span>
      ))}
    </div>
  );
}

/** Created versus completed over time, as two lines on a shared scale. */
export function TrendChart({
  points,
}: {
  points: { date: string; created: number; completed: number }[];
}) {
  if (points.length < 2) {
    return <p className="text-small text-muted">Not enough history yet to draw a trend.</p>;
  }

  const width = 640;
  const height = 180;
  const padding = { top: 12, right: 10, bottom: 24, left: 28 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;

  const maxValue = Math.max(1, ...points.flatMap((point) => [point.created, point.completed]));
  const stepX = plotWidth / (points.length - 1);

  const x = (index: number) => padding.left + index * stepX;
  const y = (value: number) => padding.top + plotHeight - (value / maxValue) * plotHeight;

  const line = (key: 'created' | 'completed') =>
    points.map((point, index) => `${index === 0 ? 'M' : 'L'} ${x(index)} ${y(point[key])}`).join(' ');

  // At most five gridlines, and never a fractional task count.
  const tickCount = Math.min(4, maxValue);
  const ticks = Array.from({ length: tickCount + 1 }, (_, index) =>
    Math.round((maxValue / tickCount) * index)
  );

  const labelEvery = Math.max(1, Math.ceil(points.length / 6));

  return (
    <>
      <svg
        className="chart"
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        style={{ height: 180 }}
        role="img"
        aria-label="Tasks created and completed over time"
      >
        {ticks.map((tick) => (
          <g key={tick}>
            <line
              className="chart__grid-line"
              x1={padding.left}
              x2={width - padding.right}
              y1={y(tick)}
              y2={y(tick)}
            />
            <text className="chart__axis-text" x={4} y={y(tick) + 3.5}>
              {tick}
            </text>
          </g>
        ))}

        <path d={line('created')} fill="none" stroke={SERIES_COLORS.created} strokeWidth={2.5} />
        <path d={line('completed')} fill="none" stroke={SERIES_COLORS.completed} strokeWidth={2.5} />

        {points.map((point, index) =>
          index % labelEvery === 0 ? (
            <text
              key={point.date}
              className="chart__axis-text"
              x={x(index)}
              y={height - 6}
              textAnchor="middle"
            >
              {point.date.slice(8, 10)}/{point.date.slice(5, 7)}
            </text>
          ) : null
        )}
      </svg>

      <ChartLegend
        items={[
          { name: 'Created', color: SERIES_COLORS.created },
          { name: 'Completed', color: SERIES_COLORS.completed },
        ]}
      />
    </>
  );
}
