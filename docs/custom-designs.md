# Custom designs

A custom design is a stylesheet laid over one of Gapline's built-in designs (F1, Broadcast or Studio). It
changes how the dashboard looks, and nothing else: it can't load anything from elsewhere or run
code. Pick one in **Settings → Appearance → Custom designs**, from the server's designs folder or
uploaded in your browser.

> **Unofficial.** Custom designs are not made or checked by Gapline. A design can change how
> every page looks, and it can hide or imitate parts of the app. Choosing one asks you once to
> confirm that you use it at your own risk, and Settings marks the design in use as unofficial.
> Gapline is provided without warranty (see the [licence](../LICENSE)).

## Turning a design off

- **Settings → Appearance:** **Turn off** next to the design in use, or pick F1, Broadcast or Studio.
- **When a design hides the way back:** open Gapline with `?design=f1` at the end of its address
  (for example `https://dash.example.com/?design=f1`). That switches to the F1 design without a
  custom one; `?design=broadcast` switches to Broadcast.

## Installing designs on a server

Put `.css` files into the server's designs folder, `DATA_DIR/designs` by default (`./data/designs`
from source, the data volume's `designs` folder in Docker); set `DESIGNS_DIR` to use another
folder. Every browser opening the dashboard then lists them under **On this server**. The file name
is the design's id: letters, digits, `-` and `_` (`midnight.css`). The server reads the folder
when it is asked, so new and changed files show without a restart.

A design that breaks the rules below is listed with the reason and can't be chosen.

## Uploading a design in a browser

**Upload a design (.css)** keeps the stylesheet in that browser's storage, under **In this
browser**. Up to 12 designs are kept per browser; uploading one with the same name replaces it.

## Writing a design

A design is plain CSS, up to 256 KB. Its first comment can describe it:

```css
/*
 * @name Midnight
 * @author Your name
 * @description Darker panels with a teal accent
 * @base broadcast
 */
:root[data-custom-design] {
  --surface-1: #0f1419;
  --surface-2: #161d24;
}
:root[data-custom-design] .panel-title {
  letter-spacing: 0.08em;
}
```

- `@base` is the built-in design it is laid over: `f1` (the default), `broadcast` or `studio`.
- `@name`, `@author` and `@description` show in Settings.
- The design's stylesheet comes after the app's, so a rule as specific as the app's wins. Begin
  selectors with `:root[data-custom-design]` to be sure.
- The colour themes, the accent colour and the other appearance options still apply. The accent
  and the corner radius are set on the page itself; override them with `!important`
  (`--accent: #2dd4bf !important`).
- Useful hooks: `data-theme` (`dark`, `light`) and `data-design` (`broadcast` or `studio`, absent for F1) on
  `<html>`; the colour variables (`--page`, `--surface-1` to `--surface-3`, `--ink-1` to `--ink-3`,
  `--border`, `--accent`); `.panel-head` and `.panel-title` on every dashboard panel;
  `data-testid` attributes on most parts. Class names and structure can change between versions,
  so check a design after updating Gapline.

### What a design can't do

These are refused, however they are written (in upper case, with CSS escapes or split by
comments):

- `@import`
- `url()` with anything but a `data:` address. Embed pictures and fonts as `data:` URLs instead.
- `image-set()` and `src()`, which load from elsewhere too
- `expression()`, `javascript:`, `-moz-binding` and `behavior`

The rules keep a design from sending anything about the page to another server. The check is
strict: a `url(` inside a string is refused too.
