# Vanta — brand mark & favicon set

## The mark

A geometric **V** cut from a chamfered orange tile. The 45° cut on the top-right
corner is the signature: it reads as a stage-gated card, and it gives Vanta a
silhouette that stays distinguishable in a crowded tab strip where every other
favicon is a plain rounded square.

The tile (rather than a bare letterform) is deliberate — it holds its own on both
light and dark browser chrome, which a floating orange "V" would not.

| Token | Hex | Use |
|---|---|---|
| Vanta Orange | `#FF6A13` | Tile, primary accent, `theme-color` |
| Ember | `#E24E00` | Hover / pressed states |
| Ink | `#141414` | Wordmark on light backgrounds |
| Paper | `#FFFFFF` | Mark counter, wordmark on dark |

## Install (Vite / React — same setup as TriumAssess)

1. Copy everything **except** the `.md` and `-preview.png` files into `public/`.
2. Paste into `<head>` in `index.html`:

```html
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/vanta-icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="mask-icon" href="/vanta-mask-icon.svg" color="#FF6A13">
<link rel="manifest" href="/site.webmanifest">
<meta name="theme-color" content="#FF6A13">
```

3. Hard-refresh (`Ctrl+Shift+R`). Browsers cache favicons aggressively — if the old
   icon persists, open `/favicon.ico` directly once to force a re-fetch.

Order matters: `favicon.ico` first is the fallback for older browsers, the SVG is
what modern browsers actually use (and it stays sharp on any display).

## Files

**Favicon / app**
- `favicon.ico` — 16 / 32 / 48 in one file
- `vanta-icon.svg` — the modern favicon, scales to any size
- `favicon-16x16.png`, `favicon-32x32.png`, `favicon-48x48.png`
- `apple-touch-icon.png` — 180px, full-bleed (iOS applies its own corner mask)
- `android-chrome-192x192.png`, `android-chrome-512x512.png`
- `vanta-mask-icon.svg` — Safari pinned-tab silhouette
- `site.webmanifest`

**Logo**
- `vanta-logo-horizontal.svg` — primary lockup, light backgrounds
- `vanta-logo-on-dark.svg` — primary lockup, dark backgrounds
- `vanta-icon-plain.svg` — icon without the corner chamfer
- `vanta-icon-inverse.svg` — orange V on white tile
- `vanta-icon-square.svg` — full-bleed, for app tiles and social avatars
- `vanta-mark-only.svg` — the V alone, no tile

All logo files are vector, so they scale to billboard size without loss. The
wordmark is drawn as paths, not live text — no font needs to be installed anywhere.

## Usage rules

- Keep clear space around the lockup equal to the height of the V.
- Minimum lockup width: 120px. Below that, use the icon alone.
- Don't recolour the tile, stretch the lockup, or add effects to the mark.
- On photography or busy backgrounds, use `vanta-icon-square.svg`.

---

One naming flag worth repeating: **Vanta** is also an established security-compliance
company. If this platform is ever going to be shown outside Trium, that collision is
worth settling before the mark gets embedded everywhere. The geometry here works
unchanged for **Vertex** or **Vector**; for **Foundry** or **Forge** the wordmark
would need redrawing but the tile and palette carry over.
