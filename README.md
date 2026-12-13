# Ride the Cat Simulator (`ride-the-cat.pages.dev`)

An unofficial tiny-rider 3D browser simulator completing the `{pet,ride}-the-{cat,horse}.pages.dev` matrix — inspired by `@zubububu`'s [Pet the Cat](https://pet-the-cat.pages.dev/) and [Ride the Horse](https://ride-the-horse.pages.dev/).

Ride a house cat at borrower scale through a sunlit apartment loop:
- **5 Landmark Zones:** Sunny Window Cushion, Sofa Canyon & Woven Rug, Coffee Table Tunnel, Bookshelf Alley & Potted Monstera Jungle, Kitchen Chair Forest & Bowls, and Cardboard Box Fort & Cat Tree.
- **Cat-Authentic Gaits:** Loaf (Stop), Prowl, Trot, and **3 AM Zoomies** (with stamina/recovery ring), plus Turn Around.
- **8 Procedural Coats + Chonkiness:** Orange Tabby, Black, Calico, Tuxedo, White, Silver Tabby, Siamese, and Tortoiseshell (`?coat=calico` URL param supported).
- **3 Atmospheres:** Morning Sun, Golden Hour, and 3 AM Moonlight.
- **360° Drag-to-Look & Procedural Web Audio:** Look over the animated ears & whiskers or back at the swishing tail, with synthesized purring, surface-aware paw steps, and happy trills.

## Development

```bash
npm install
npm run dev
```

## Build & Deploy to Cloudflare Pages

```bash
npm run build
```

In **Cloudflare Pages** (project name: `ride-the-cat` → `https://ride-the-cat.pages.dev/`):
- **Framework preset:** Vite
- **Build command:** `npm run build`
- **Build output directory:** `dist`
