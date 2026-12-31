# DESIGN.md — MC 3D Studio

Design system specification for the **MC 3D Viewer** web application (Minecraft 26.4.1 Asset Renderer).

## 1. Visual Direction
Inspired by precision 3D authoring tools (Blockbench, Spline, Blender) paired with Linear's dark-mode clarity:
- **Subject-first canvas**: The 3D viewport occupies maximum vertical and horizontal space with minimal top chrome.
- **Floating frosted studio dock**: Scene and camera controls float over the bottom of the viewport as a translucent glass pill bar instead of crowding the header.
- **Restrained Minecraft heritage**: Crisp pixelated asset previews paired with refined **Emerald** (`#34d399`) and **Enchant Violet** (`#a78bfa`) accents.

## 2. Color Tokens

| Token | Value | Usage |
|---|---|---|
| `--bg-canvas` | `#090b0f` | Viewport base |
| `--bg-panel` | `#0e1117` | Sidebar & Inspector rails |
| `--bg-surface` | `#161b24` | Cards, inputs, inactive buttons |
| `--bg-surface-hover` | `#1e2532` | Interactive hover states |
| `--border` | `rgba(255, 255, 255, 0.08)` | Default hairline dividers |
| `--border-strong` | `rgba(255, 255, 255, 0.16)` | Focus & hover borders |
| `--text-primary` | `#f1f5f9` | Titles, primary labels |
| `--text-secondary` | `#94a3b8` | Metadata, inactive tabs |
| `--text-muted` | `#64748b` | Hints, counters |
| `--accent` | `#34d399` | Active selection, primary actions |
| `--accent-glow` | `rgba(52, 211, 153, 0.16)` | Active pill backgrounds |
| `--enchant` | `#a78bfa` | Active Enchant Glint toggle |
| `--enchant-glow` | `rgba(167, 139, 250, 0.18)` | Active Enchant button fill |

## 3. Typography
- **Display & Headings**: `Space Grotesk` (weights 600–700, `-0.02em` tracking)
- **UI Body**: `Inter` (weights 400–600, `13px` base)
- **Technical / Data**: `JetBrains Mono` (model IDs, stats with `tabular-nums`, JSON view)

## 4. Layout Grid
- Desktop (`>1060px`): `280px` left Asset Rail · `1fr` 3D Stage · `300px` right Inspector Rail
- Compact (`≤1060px`): Inspector collapses cleanly via toggle button without squeezing the 3D stage.
- **Top Header (`56px`)**: Left = Asset Title + ID badge; Right = Export Action Group (`Duration`, `PNG`, `GIF`, `MP4 60fps`, `Inspector`).
- **Bottom Floating Dock**: Centered frosted pill (`backdrop-filter: blur(14px)`) grouping:
  1. Mode toggles (`Item Drop`, `Enchant`, `Auto Rotate`)
  2. Display toggles (`Grid`, `Wireframe`)
  3. Camera & Backdrop (`Kamera…`, `Backdrop`, color swatch, `Reset`)

## 5. Components
- **Brand Mark**: Stylized isometric grass-block icon rendered in pure CSS gradients.
- **Segmented Tabs**: Compact 4-column pill rail (`States`, `Blocks`, `Items`, `Models`).
- **Asset Rows**: Crisp 2-line items with left emerald indicator pill when active.
- **Stat Cards**: 2×2 grid of dark inset cards with `tabular-nums` monospace values.
- **Texture Cards**: Pixel-exact (`image-rendering: pixelated`) checkerboard preview squares with floating `ANIM` badges for `.png.mcmeta` strips.
- **Loading Overlay**: Subtle frosted blur with dual-ring emerald spinner.

## 6. Motion & Depth
- Transitions: fast crisp `140ms cubic-bezier(0.2, 0.8, 0.2, 1)`.
- Subtle radial backdrop vignette around the 3D stage so items read with clear figure-ground separation.
