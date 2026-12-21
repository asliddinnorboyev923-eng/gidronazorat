/** Kichik trend chizig'i (karta ichida), o'qsiz. */
export function Spark({ values, width = 120, height = 32, tone = "#257de0" }: { values: number[]; width?: number; height?: number; tone?: string }) {
  if (values.length < 2) return null;
  const lo = Math.min(...values), hi = Math.max(...values);
  const d = values.map((v, i) => `${i ? "L" : "M"}${((i / (values.length - 1)) * width).toFixed(1)},${(height - 2 - ((v - lo) / (hi - lo || 1)) * (height - 4)).toFixed(1)}`).join("");
  return <svg width={width} height={height} aria-hidden><path d={d} fill="none" stroke={tone} strokeWidth={1.5} /></svg>;
}
