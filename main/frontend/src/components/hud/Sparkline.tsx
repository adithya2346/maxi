import { cn } from "@/lib/utils";

/**
 * Compact trend trace. Colour comes from the parent's text colour so the mix
 * (amber for warm signals, cyan for cool ones) is set wherever it is used.
 */
export function Sparkline({
  values,
  className,
  height = 26,
}: {
  values: number[];
  className?: string;
  height?: number;
}) {
  const width = 100;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const span = Math.max(max - min, 1);

  const points = values.map((value, index) => {
    const x = (index / Math.max(values.length - 1, 1)) * width;
    const y = height - 2 - ((value - min) / span) * (height - 5);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const last = points.at(-1) ?? "0,0";
  const area = `0,${height} ${points.join(" ")} ${width},${height}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className={cn("h-6 w-full text-signal-cool", className)}
      aria-hidden="true"
    >
      <polygon points={area} fill="currentColor" opacity="0.1" />
      <polyline
        points={points.join(" ")}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle cx={last.split(",")[0] ?? "0"} cy={last.split(",")[1] ?? "0"} r="1.6" fill="currentColor" />
    </svg>
  );
}
