/**
 * The calendar year in Nairobi (EAT, UTC+3). Document and invoice serials are
 * numbered by this year so a document issued between 00:00 and 03:00 EAT on
 * 1 January gets the new year's number, whatever time zone the server runs in
 * (the Worker runs in UTC).
 */
export function nairobiYear(at: Date = new Date()): number {
  return Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi', year: 'numeric' }).format(at));
}
