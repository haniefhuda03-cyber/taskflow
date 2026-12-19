export function clock(now: Date, zone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
    timeZone: zone,
  }).formatToParts(now);
  const value = (key: string) => parts.find((p) => p.type === key)!.value;
  return {
    day: [value('year'), value('month'), value('day')].join('-'),
    hour: Number(value('hour')),
  };
}
export function dueWindow(due: Date | null, now: Date, sprint = false) {
  const hours = due ? (due.getTime() - now.getTime()) / 3600000 : 0;
  return hours <= 0 || hours > 24
    ? null
    : hours <= 1 && !sprint
      ? '1 hour'
      : '24 hours';
}
