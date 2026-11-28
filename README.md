# Maison Aura — Shopify Theme

Custom-coded luxury storefront theme for **Maison Aura**, a perfume brand.
The store (products, prices, inventory, orders) is managed in Shopify admin;
this repository holds only the theme code.

Built on Shopify's official [Skeleton theme](https://github.com/Shopify/skeleton-theme)
(MIT), which uses block-first composition: Liquid templates compose each page
from blocks, snippets and inline markup. No sections, no JSON templates.
See [`AGENTS.md`](./AGENTS.md) for the full coding rules.

## Status

Base structure only. The homepage is a placeholder; the luxury design
(homepage, collection, product page with notes pyramid, cart drawer) comes next.

## Structure

```
assets/      CSS, JavaScript, icons
blocks/      Reusable UI components (container, header, footer)
config/      Theme settings (settings_schema.json) and saved values
layout/      Page shell (theme.liquid, password.liquid)
locales/     Translation strings
snippets/    Small reusable fragments (css-variables, image, meta-tags)
templates/   One Liquid file per page type
```

## Product data the theme uses

| Source | Used for |
|---|---|
| `product.metafields.custom.top_notes` / `heart_notes` / `base_notes` | Notes pyramid |
| `product.metafields.custom.longevity` / `sillage` (1–5) | Performance bars |
| Product tags (`woody`, `floral`, `fresh`, `citrus`, `amber`, `musky`…) | Scent family filters |
| Variant option `Size` (30ml / 50ml / 100ml) | Size selector |

## Workflow (local first)

Requires Node.js and [Shopify CLI](https://shopify.dev/docs/api/shopify-cli)
(`npm install -g @shopify/cli`).

1. Start the local preview: `npm run dev`
   (in Windows PowerShell use `npm.cmd run dev` if scripts are blocked)
   (first run opens a browser to log in to the Shopify store).
   Open the `http://127.0.0.1:9292` link it prints; edits reload live.
2. Check the code: `npm run check` (Theme Check).
3. Commit, then `git push` to `main` on GitHub.
4. Optional: the Shopify GitHub integration (Online Store → Themes →
   Import → Connect from GitHub) syncs `main` to an unpublished theme.
5. Preview in Shopify, then publish when approved.

`npm run dev` uses a temporary development theme, so the live store is never
touched while you work.

## License

Theme base © Shopify, MIT — see [LICENSE.md](./LICENSE.md).
