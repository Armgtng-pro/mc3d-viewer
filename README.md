# MC 3D Viewer (Minecraft 26.4.1)

Web renderer 3D statis untuk semua aset Minecraft **26.4.1** — **0% beban server/VM**, langsung deploy di **GitHub Pages** atau **Vercel**.

## Fitur
- Render akurat model JSON Minecraft `26.4.1` (blockstates, blocks, items, item models) langsung dari CDN `raw.githubusercontent.com/InventivetalentDev/minecraft-assets/26.4.1`
- Ekstrusi 3D voxel untuk item 2D (`diamond_sword`, `elytra`, dll.)
- Animasi tekstur `.png.mcmeta`
- Mode **Item Drop** (melayang, berputar `6s` / `360°`, bayangan lembut)
- Efek **Enchant Glint** (tanpa blink di sudut `0°/90°/180°/270°`)
- Preset kamera (`Iso 45°`, `45° Depan`, `90° Atas`, dll.)
- Custom background + warna bebas + chroma hijau + transparan
- Export **PNG transparan**, **MP4 60fps** (WebCodecs + `mp4-muxer`), dan **GIF** (`gifenc`)

## Live Demo
https://armgtng-pro.github.io/mc3d-viewer/

## Credits
Built with Antigravity.
