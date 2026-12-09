export interface MatchingMetrics {
  eligible: boolean;
  printerId: string;
  totalPaise: number | null;
  distanceKm: number | null;
  turnaroundDays: number | null;
  activeJobs: number;
  rating: number | null;
}

export type MatchingSort = 'recommended' | 'price' | 'distance' | 'turnaround';

export function rankPrinters<T extends MatchingMetrics>(rows: T[], sort: MatchingSort = 'recommended') {
  const eligible = rows.filter(row => row.eligible);
  const signals = [
    { score: (row: T) => row.totalPaise, weight: 0.35 },
    { score: (row: T) => row.distanceKm, weight: 0.25 },
    { score: (row: T) => row.turnaroundDays, weight: 0.2 },
    { score: (row: T) => row.activeJobs, weight: 0.1 },
    { score: (row: T) => row.rating == null ? null : -row.rating, weight: 0.1 },
  ].map(({ score, weight }) => {
    const measured = eligible.map(score).filter(value => value != null);
    return { score, weight, min: Math.min(...measured), max: Math.max(...measured) };
  });
  const scores = new Map(eligible.map(row => [row.printerId, signals.reduce((sum, signal) => {
    const value = signal.score(row);
    const position = value == null ? 0.5 : signal.min === signal.max ? 0 : (value - signal.min) / (signal.max - signal.min);
    return sum + signal.weight * position;
  }, 0)]));
  const balanced = (a: T, b: T) =>
    scores.get(a.printerId)! - scores.get(b.printerId)! || a.printerId.localeCompare(b.printerId);
  const selected = sort === 'price' ? 'totalPaise' : sort === 'distance' ? 'distanceKm' : sort === 'turnaround' ? 'turnaroundDays' : null;
  const recommendedId = [...eligible].sort(balanced)[0]?.printerId;
  const ranked = eligible.sort((a, b) =>
    (selected ? (a[selected] ?? Number.MAX_VALUE) - (b[selected] ?? Number.MAX_VALUE) : 0) || balanced(a, b));
  return [...ranked, ...rows.filter(row => !row.eligible)].map(row => ({
    ...row,
    recommended: row.printerId === recommendedId,
    distanceKm: row.distanceKm == null ? null : Math.round(row.distanceKm),
  }));
}
