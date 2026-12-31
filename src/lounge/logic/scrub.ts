// Takes private things out of error messages before they're kept or shown in a report: titles, names, file
// paths, addresses, keys. When unsure it takes out too much rather than too little.
const MEDIA = 'mp4|mkv|avi|mov|wmv|webm|m4v|flv|ts|mpg|mpeg|jpg|jpeg|png|gif|webp|zip|cbz|vtt|srt|funscript';
// Addresses of Stash and Lounge themselves say where in the app it happened, so they stay.
const OURS = /^\/(plugin|scene|scenes|performer|performers|studio|studios|tag|tags|image|images|gallery|galleries|graphql|lounge|assets|settings|api|v1)(\/|$|[?#:])/;

export function scrub(input: unknown): string {
  let t = String(input ?? '');
  t = t.replace(/\b(bearer|apikey|api[ _-]?key|token|password|session)\b(["']?\s*[:= ]\s*["']?)[^\s"',;&)]+/gi, '$1$2<key>');
  t = t.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '<email>');
  t = t.replace(/\b(?:https?|wss?|rtmp|file):\/\/[^\s"'<>()]*/gi, url => {
    const m = url.match(/^\w+:\/\/[^/?#]*(\/[^?#]*)?(?:[?#].*?)?((?::\d+){0,2})$/);
    const path = m && m[1] ? m[1].replace(/(:\d+){1,2}$/, '') : '';
    const at = (url.match(/(:\d+){1,2}$/) || [''])[0];
    return '<address>' + (path && OURS.test(path) ? path + (/^\w+:\/\/[^/]*$/.test(url) ? '' : at) : '');
  });
  t = t.replace(/(^|[\s"'“‘(=:,[])(?:[A-Za-z]:\\|\\\\)[^\n"'”’]*/g, '$1<path>');
  // A path or file name with an extension we know may have spaces in it: take the lot.
  t = t.replace(new RegExp(`(^|[\\s"'“‘(=:,[])/[^\\n"'”’:]*\\.(?:${MEDIA})\\b`, 'gi'), '$1<path>');
  t = t.replace(new RegExp(`[^\\n"'“”‘’:(=]*[^\\s"'“”‘’:(=]\\.(?:${MEDIA})\\b`, 'gi'), ' <file>');
  t = t.replace(/(^|[\s"'“‘(=:,[])(\/[^\s"'”’):,]+)/g, (all, before, path) => (OURS.test(path) || path.length < 3 ? all : before + '<path>'));
  t = t.replace(/\b\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?\b/g, '<address>');
  t = t.replace(/\[[0-9a-f:]*:[0-9a-f:]+\](?::\d+)?/gi, '<address>');
  t = t.replace(/\b(?:[a-z0-9-]+\.)*[a-z0-9-]{3,}\.(?:lan|local|home|internal|arpa|localdomain|com|net|org|io|dev|app|xyz|me|cc|tv|ts\.net|uk|au|de|fr|nl|ca|us)\b(?::\d+)?/gi, '<address>');
  t = t.replace(/\b[a-z0-9_-]{28,}\b/gi, '<key>');
  // Quoted words are kept only when they look like code ('name', 'findScenes').
  t = t.replace(/"([^"\n]*)"|“([^”\n]*)”|(^|[\s(=:,[])'([^'\n]*)'/g, (all, a, b, before, c) => {
    const word = a ?? b ?? c ?? '';
    return /^(?:[a-z_$][\w$.-]*|<\w+>|)$/.test(word.trim()) ? all : (before || '') + '"<text>"';
  });
  return t.replace(/ {2,}/g, ' ').trim();
}

// /performers/123 → /performers/#: where, not who.
export const placeOf = (pathname: string) => pathname.replace(/\d+/g, '#');
