const ENTITIES:Record<string, string> = {amp:'&', lt:'<', gt:'>', quot:'"', apos:"'", nbsp:' ', '#39':"'", '#039':"'", '#x27':"'", hellip:'…', mdash:'—', ndash:'–', rsquo:'’', lsquo:'‘', rdquo:'”', ldquo:'“'};

/**
 * Reader-facing plain text. Raw formatting marks (**, __, stray markdown,
 * HTML tags and entities such as &amp; or &#39;) never reach a notification.
 */
export function plainText(value:unknown, max = 160):string {
  if (typeof value !== 'string') return '';
  let text = value;
  for (let pass = 0; pass < 2; pass++) text = text.replace(/&(#\d{1,6}|#x[0-9a-f]{1,6}|[a-z]{2,8});/gi, (match, name:string) => {
    const known = ENTITIES[name.toLowerCase()];
    if (known) return known;
    const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : /^#/.test(name) ? parseInt(name.slice(1), 10) : NaN;
    return Number.isFinite(code) && code > 31 && code < 0x110000 ? String.fromCodePoint(code) : match;
  });
  text = text
    .replace(/<[^>]*>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|~~|`+)/g, '')
    .replace(/(^|\s)[*_](\S)/g, '$1$2').replace(/(\S)[*_](?=\s|$|[.,;:!?])/g, '$1')
    .replace(/^\s{0,3}(#{1,6}|>|[-*+]\s)\s*/gm, '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > max ? text.slice(0, max - 1).replace(/\s+\S*$/, '') + '…' : text;
}
