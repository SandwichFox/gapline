// Custom designs: a stylesheet laid over one of the built-in designs, from the server's designs
// folder or uploaded in a browser. They change how the app looks and nothing else: a design that
// loads anything (an @import, a url() other than data:, an image-set() or src()) is refused, so
// a stylesheet can't call out to another server or report what is on the page.

/** The built-in designs a custom one can build on. */
export const CUSTOM_DESIGN_BASES = ['f1', 'broadcast', 'studio'] as const;
export type CustomDesignBase = (typeof CUSTOM_DESIGN_BASES)[number];

/** Largest stylesheet accepted, in bytes (as UTF-8). */
export const MAX_DESIGN_BYTES = 256 * 1024;

/** What a design says about itself in its first comment: `@name`, `@author`, `@description`, `@base`. */
export interface CustomDesignMeta {
  name?: string;
  author?: string;
  description?: string;
  version?: string;
  /** The built-in design it is laid over; F1 unless it names another. */
  base: CustomDesignBase;
}

export type CustomDesignError = 'empty' | 'tooLarge' | 'import' | 'url' | 'imageSet' | 'src' | 'script';

export type CustomDesignCheck =
  { ok: true; meta: CustomDesignMeta } | { ok: false; error: CustomDesignError; meta: CustomDesignMeta };

const utf8Bytes = (s: string) => new TextEncoder().encode(s).length;

/** The text with CSS comments taken out (a comment can't hide a token from the browser either). */
const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, ' ');

/**
 * Escapes written out (`\75 rl(` is `url(` to a browser), lines continued with a backslash joined,
 * and all in lower case: what the browser reads, so the checks can't be got round with spelling.
 */
function normalise(css: string): string {
  return css
    .replace(/\\\r?\n/g, '')
    .replace(/\\([0-9a-fA-F]{1,6})[ \t\n\r\f]?/g, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff)
        ? String.fromCodePoint(code)
        : '�';
    })
    .replace(/\\([^0-9a-fA-F\r\n])/g, '$1')
    .toLowerCase();
}

/** Each url( …, with what follows it, so data: ones can be told from the rest. */
function urlsOtherThanData(text: string): boolean {
  const re = /url\(\s*(['"]?)\s*([^'")\s]*)/g;
  for (let m = re.exec(text); m; m = re.exec(text)) if (!m[2]!.startsWith('data:')) return true;
  return false;
}

/** Reads the `@key value` lines of a design's first comment. */
export function customDesignMeta(css: string): CustomDesignMeta {
  const meta: CustomDesignMeta = { base: 'f1' };
  const head = /^\s*\/\*([\s\S]*?)\*\//.exec(css)?.[1];
  if (!head) return meta;
  for (const line of head.split(/\r?\n/)) {
    const m = /^\s*\*?\s*@(name|author|description|version|base)\s+(.+?)\s*$/i.exec(line);
    if (!m) continue;
    const key = m[1]!.toLowerCase() as keyof CustomDesignMeta;
    const value = m[2]!.slice(0, 200);
    if (key === 'base') {
      const base = value.toLowerCase();
      if ((CUSTOM_DESIGN_BASES as readonly string[]).includes(base)) meta.base = base as CustomDesignBase;
    } else meta[key] = value;
  }
  return meta;
}

/** Whether a stylesheet may be used as a design, and what it says about itself. */
export function checkCustomDesign(css: string): CustomDesignCheck {
  const meta = customDesignMeta(css);
  const fail = (error: CustomDesignError): CustomDesignCheck => ({ ok: false, error, meta });
  if (!css.trim()) return fail('empty');
  if (utf8Bytes(css) > MAX_DESIGN_BYTES) return fail('tooLarge');
  const text = normalise(stripComments(css));
  if (/@import/.test(text)) return fail('import');
  if (urlsOtherThanData(text)) return fail('url');
  if (/image-set\(/.test(text)) return fail('imageSet');
  if (/(?:^|[^a-z0-9_-])src\(/.test(text)) return fail('src');
  // Old ways of running code from a stylesheet; no browser the app supports has them, none belongs here.
  if (/expression\(|javascript:|-moz-binding|behavior\s*:/.test(text)) return fail('script');
  return { ok: true, meta };
}

/** A design's id from its file name: letters, digits, `-` and `_`, as the server lists them. */
export const CUSTOM_DESIGN_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/;
