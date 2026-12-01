import katex from 'katex';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** Plain text with $…$ → HTML with KaTeX rendered at build time (no JS shipped to the browser). */
export function mathText(s: string): string {
  return s.split(/(\$[^$]+\$)/g).map((part) => {
    if (part.length > 2 && part.startsWith('$') && part.endsWith('$')) {
      try { return katex.renderToString(part.slice(1, -1), { throwOnError: false }); } catch { return esc(part); }
    }
    return esc(part);
  }).join('');
}
