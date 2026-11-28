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

## Workflow

1. Edit theme files here and commit.
2. Push to `main` on GitHub.
3. The Shopify GitHub integration (Online Store → Themes → Add theme →
   Connect from GitHub) syncs `main` to an unpublished theme in the store.
4. Preview in Shopify, then publish when approved.

Local live preview (optional) with [Shopify CLI](https://shopify.dev/docs/api/shopify-cli):

```bash
shopify theme dev --store eaf2ay-bp
```

## License

Theme base © Shopify, MIT — see [LICENSE.md](./LICENSE.md).
