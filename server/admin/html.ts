import { APP_NAME } from '../../src/app';

/** Markup that is safe to send. Only `html` makes it. */
export class Markup {
  constructor(readonly text: string) {}
}

type Part = string | number | Markup | null | false | readonly Part[];

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

function write(part: Part): string {
  if (part === null || part === false) return '';
  if (part instanceof Markup) return part.text;
  if (typeof part === 'object') return part.map(write).join('');
  return String(part).replace(/[&<>"']/g, (sign) => ESCAPES[sign]!);
}

/** Every inserted value is escaped, unless it is markup itself. Attributes need quotes. */
export function html(texts: TemplateStringsArray, ...parts: Part[]): Markup {
  return new Markup(texts.map((text, i) => text + (i < parts.length ? write(parts[i]!) : '')).join(''));
}

export const STYLE = `
:root { color-scheme: light dark; --line: light-dark(#d5dbe3, #3a4350); --soft: light-dark(#f3f6fa, #1d232c); --main: #1668b8; }
* { box-sizing: border-box; }
body { max-width: 56rem; margin: 0 auto; padding: 1rem 1.25rem 4rem; font: 1rem/1.5 system-ui, sans-serif; }
header { display: flex; flex-wrap: wrap; gap: .25rem 1.25rem; align-items: baseline; margin-bottom: 1rem; }
header strong { font-size: 1.25rem; margin-right: auto; }
section { border: 1px solid var(--line); border-radius: .75rem; padding: 1rem 1.25rem; margin: 1rem 0; }
h1 { font-size: 1.4rem; margin: 0 0 .5rem; } h2 { font-size: 1.15rem; margin: 0 0 .5rem; }
fieldset { border: 0; padding: 0; margin: 0 0 1rem; } legend { font-weight: 600; padding: 0; }
label { display: block; padding: .15rem 0; } small { display: block; opacity: .75; }
.row { display: flex; flex-wrap: wrap; gap: .75rem; align-items: end; margin: .75rem 0; }
input[type=text], input[type=search], input[type=password] { font: inherit; padding: .4rem .6rem; border: 1px solid var(--line); border-radius: .4rem; }
button { font: inherit; padding: .4rem .9rem; border: 1px solid var(--line); border-radius: .4rem; background: var(--soft); color: inherit; cursor: pointer; }
button.main { background: var(--main); border-color: var(--main); color: #fff; } button.danger { border-color: #c0392b; }
fieldset.preset { border-top: 1px solid var(--line); padding-top: .75rem; }
.ticks { display: grid; grid-template-columns: repeat(auto-fill, minmax(11rem, 1fr)); }
table { width: 100%; border-collapse: collapse; } th, td { text-align: left; padding: .4rem .5rem; border-bottom: 1px solid var(--line); }
.done, .problem, .code { border-radius: .5rem; padding: .6rem .9rem; margin: 1rem 0; }
.done { background: light-dark(#dff3e3, #1d3a26); } .problem { background: light-dark(#fbe0dd, #4a211d); } .code { background: light-dark(#fff3cd, #453a13); }
.code code { font-size: 1.25rem; }
`;

/** Nothing but the style and forms to this address. There are no scripts. */
export const POLICY =
  "default-src 'none'; style-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

export function page(title: string, ...content: Markup[]): string {
  return html`<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title} – ${APP_NAME}</title>
<link rel="stylesheet" href="/manage/style.css"></head>
<body>
<header><strong>${APP_NAME}</strong><a href="/manage/">Settings and accounts</a><a href="/admin/">Lists and log</a><a href="/monitor/">Rooms</a></header>
${content}
</body></html>`.text;
}
