import { describe, expect, it } from 'vitest';
import { checkCustomDesign, customDesignMeta, MAX_DESIGN_BYTES } from './custom';

const header = `/*
 * @name Midnight
 * @author Someone
 * @description Darker panels
 * @base broadcast
 */
`;

describe('custom designs', () => {
  it('reads what a design says about itself', () => {
    expect(customDesignMeta(`${header}.panel { color: red }`)).toEqual({
      name: 'Midnight',
      author: 'Someone',
      description: 'Darker panels',
      base: 'broadcast',
    });
    // Without a header, or with a base it doesn't know, it is laid over the F1 design.
    expect(customDesignMeta('.panel { color: red }')).toEqual({ base: 'f1' });
    expect(customDesignMeta('/* @base glass */').base).toBe('f1');
    expect(customDesignMeta('/* @base Studio */').base).toBe('studio');
  });

  it('accepts a stylesheet that only styles', () => {
    const css = `${header}:root { --accent: #00ff88 !important; }
      .panel-title::before { content: "\\201C"; }
      .logo { background: url(data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=); }
      @font-face { font-family: X; src: url("data:font/woff2;base64,AAAA"); }`;
    expect(checkCustomDesign(css)).toMatchObject({ ok: true, meta: { name: 'Midnight' } });
  });

  it('refuses anything that loads from elsewhere', () => {
    const refused = (css: string) => {
      const r = checkCustomDesign(css);
      return r.ok ? undefined : r.error;
    };
    expect(refused('@import "https://example.com/x.css";')).toBe('import');
    expect(refused('@IMPORT url(x.css);')).toBe('import');
    expect(refused('a { background: url(https://example.com/t.png) }')).toBe('url');
    expect(refused('a { background: url( "//example.com/t.png" ) }')).toBe('url');
    expect(refused('a { background: url(/api/status) }')).toBe('url');
    expect(refused('a { background: image-set("t.png" 1x) }')).toBe('imageSet');
    expect(refused('a { background: -webkit-image-set("t.png" 1x) }')).toBe('imageSet');
    expect(refused('@font-face { src: src("x.woff2") }')).toBe('src');
    expect(refused('a { width: expression(alert(1)) }')).toBe('script');
    // However it is spelled to the browser: escapes, comments, continued lines.
    expect(refused('a { background: \\75 rl(https://example.com/t.png) }')).toBe('url');
    expect(refused('a { background: u\\rl(https://example.com/t.png) }')).toBe('url');
    expect(refused('@\\69mport "x.css";')).toBe('import');
    expect(refused('a { background: url(/* data: */https://example.com/t.png) }')).toBe('url');
    expect(refused('a { background: url(htt\\\nps://example.com) }')).toBe('url');
  });

  it('refuses empty and oversized stylesheets', () => {
    expect(checkCustomDesign('  \n')).toMatchObject({ ok: false, error: 'empty' });
    expect(checkCustomDesign(`a{}${' '.repeat(MAX_DESIGN_BYTES)}`)).toMatchObject({
      ok: false,
      error: 'tooLarge',
    });
  });
});
