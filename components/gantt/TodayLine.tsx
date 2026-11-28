import * as React from 'react';

type TodayLineProps = {
  x: number;
  dayWidth: number;
  height: number;
  label?: string;
  className?: string;
};

function TodayLine({
  x,
  dayWidth,
  height,
  label = 'Hari ini',
  className,
}: TodayLineProps): React.ReactElement {
  const lineX = x + dayWidth / 2;

  return (
    <g
      data-slot="gantt-today-line"
      data-testid="gantt-today-line"
      className={className}
      pointerEvents="none"
    >
      <rect
        data-slot="gantt-today-highlight"
        x={x}
        y={0}
        width={dayWidth}
        height={height}
        fill="var(--gantt-today-bg)"
      />
      <line
        data-slot="gantt-today-marker"
        x1={lineX}
        x2={lineX}
        y1={0}
        y2={height}
        stroke="var(--gantt-today-line)"
        strokeWidth={1.5}
        strokeDasharray="4 3"
        vectorEffect="non-scaling-stroke"
      />
      {/* Pil label di atas garis (snippet pemilik). Lebar diperkirakan dari jumlah huruf 11 px. */}
      <rect
        data-slot="gantt-today-pill"
        x={lineX - (label.length * 6 + 12) / 2}
        y={3}
        width={label.length * 6 + 12}
        height={16}
        rx={8}
        fill="var(--gantt-today-line)"
      />
      <text
        data-slot="gantt-today-label"
        x={lineX}
        y={14.5}
        fill="#FFFFFF"
        fontFamily="var(--font-sans)"
        fontSize={10.5}
        fontWeight={600}
        textAnchor="middle"
      >
        {label}
      </text>
    </g>
  );
}

export { TodayLine };
export type { TodayLineProps };
