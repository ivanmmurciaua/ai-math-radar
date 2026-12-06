export const latestDate = (timeline: { date: string }[]) => timeline.map((t) => t.date).sort().at(-1);
