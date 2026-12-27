/** Dates are plain YYYY-MM-DD strings, so time zones cannot shift them. */
export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/** The last date that can be chosen when deleting history, so that today can be included. */
export const tomorrow = () => new Date((dayNumber(today()) + 1) * 86400000).toISOString().slice(0, 10);
export const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && s >= '2000-01-01' && s <= '2100-12-31' && !Number.isNaN(Date.parse(s));
/** Days since 1970, for the time axis. */
export const dayNumber = (s: string) => Date.parse(s + 'T00:00:00Z') / 86400000;
export const formatDay = (day: number, o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' }) =>
  new Date(Math.round(day) * 86400000).toLocaleDateString('tr-TR', { ...o, timeZone: 'UTC' });
export const formatDate = (s: string, o?: Intl.DateTimeFormatOptions) => formatDay(dayNumber(s), o);
