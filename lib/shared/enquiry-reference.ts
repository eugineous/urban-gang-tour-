// Generated school/booking IDs can contain 48 characters after B-.
// Contact enquiries use the first 40 hexadecimal characters of a digest.
export function isEnquiryReference(value: unknown): value is string {
  return typeof value === 'string' && /^(?:B-[A-Z0-9-]{4,48}|C-[a-f0-9]{40})$/i.test(value);
}

export function enquiryLookup(value: string) {
  const ref = value.trim();
  if (!isEnquiryReference(ref)) return '';
  return ref[0].toUpperCase() === 'C' ? 'C-' + ref.slice(2).toLowerCase() : ref.toUpperCase();
}
