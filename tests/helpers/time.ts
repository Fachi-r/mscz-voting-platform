// Time helpers. Never fake timers for DB tests: Postgres now() is independent of Node's clock.
// Windows use generous margins (>= 1 hour) so JS/DB clock skew can never flip a test.
// For EXACT boundary tests, pin now() inside a transaction instead (see cast-ballot.test.ts).
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export const fromNow = (ms: number) => new Date(Date.now() + ms);

export const openWindow = () => ({ startsAt: fromNow(-HOUR), endsAt: fromNow(HOUR) });
export const upcomingWindow = () => ({ startsAt: fromNow(HOUR), endsAt: fromNow(2 * HOUR) });
export const endedWindow = () => ({ startsAt: fromNow(-2 * HOUR), endsAt: fromNow(-HOUR) });
