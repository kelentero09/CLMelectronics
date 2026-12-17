# CLM Catalog — Public Storefront

The storefront is the public website of **CLM Electronics Engineering Services**. It is a company profile and a B2B product catalog for semiconductor and manufacturing customers. Visitors can learn about the company, browse products and board-repair capability, compare items, download spec sheets and send inquiries.

> **Information and inquiry only.** The site has no prices, cart, checkout or payments. Every product leads to an inquiry form.

The content is managed in the admin dashboard. See [ADMIN_DASHBOARD.md](ADMIN_DASHBOARD.md).

---

## 1. At a glance

| | |
|---|---|
| **Stack** | Next.js 16 (App Router, Server Components) on Cloudflare Workers via OpenNext |
| **Data** | Cloudflare D1 (SQLite) through Prisma |
| **Route group** | `app/(storefront)/` |
| **Components** | `components/storefront/`, `components/profile/` |
| **Font** | Inter, self-hosted through `next/font` |
| **Theme color** | Navy `#0a1628` |
| **Animations** | View Transitions API (React `<ViewTransition>`) and scroll reveals |

### Pages

| Route | Page | Data source | Caching |
|---|---|---|---|
| `/` | Homepage (company profile + featured products) | CMS + products | ISR 5 min |
| `/about` | About CLM, mission/vision, legal documents | CMS | ISR 1 h |
| `/services` | Service categories with a jump nav | CMS | ISR 1 h |
| `/equipment` | Supported equipment brands, models, parts sourcing | CMS | ISR 1 h |
| `/board-repair` | Board-repair capability browser | `board_repairs` (falls back to static data) | ISR 5 min |
| `/products` | Product catalog: search, filters, pagination | products, categories | Dynamic, queries cached 5 min |
| `/products/[slug]` | Product detail page | product | ISR 5 min, pre-rendered |
| `/products/[slug]/spec-sheet` | JSON data for the PDF spec sheet | product + CMS | Rate-limited API |
| `/categories` | Category cards with product counts | cached facets | ISR 1 h |
| `/categories/[slug]` | Products in one category | category + products | ISR 5 min, pre-rendered |
| `/compare` | Side-by-side product comparison (up to 4) | products | Dynamic, `noindex` |
| `/contact` | Contact details + general inquiry form | CMS | ISR 1 h |
| `/login` | Admin sign-in | Better Auth | — |
| `/media/...` | Uploaded images | `media_files` | Immutable, 1 year |
| `/sitemap.xml`, `/robots.txt` | SEO | products, categories | 1 h |

---

## 2. Layout and navigation

`app/(storefront)/layout.tsx` renders the header, the main content area and the footer. Route changes animate through `PageTransition`, but filter and pagination changes on the same page don't replay the animation.

**Header** (`site-header.tsx`):
- Logo, plus the links Home · About · Services · Equipment · Board Repair · Products · Categories · **Compare**.
- The Compare link shows how many products are selected.
- A **Contact** call-to-action button.
- On screens narrower than `xl`, a hamburger opens a mobile menu.
- The active link is highlighted for the current section and its subpages.

**Footer** (`site-footer.tsx`):
- Company name, address, phone numbers (`tel:` links) and email (`mailto:`), all from the CMS.
- Link columns, a discreet **Admin** link and a back-to-top link.

**Error pages:**
- `app/not-found.tsx`: "Page not found", with links to Products, Home and Contact.
- `app/error.tsx`: "Something went wrong", with Home and Contact links.

---

## 3. Homepage (`/`)

`app/(storefront)/page.tsx`. Sections, in order:

1. **Hero:** a full-bleed lab photo fading into navy, with a badge, headline, intro and call-to-action buttons.
2. **Brands:** a strip of the equipment brands CLM supports.
3. **Capabilities:** six cards: Technical Support, Preventive & Predictive Maintenance, Equipment Support, Parts & Components, Board Repair and Technical Training.
4. **Featured products:** 4 published products, with featured products first and then the newest.
5. **Company profile:** a photo, the company story, profile points, mission and vision, and stats (year established, equipment lines, service areas).
6. **Equipment + board repair:** a dark section with the equipment categories and the board types CLM repairs.
7. **Why CLM:** Quality Service, Reliable Technical Support, After-Sales Support, Industry-Focused Expertise.
8. **Call to action + contact:** a closing banner and the company contact information.

All copy comes from **Website Content** (the CMS). Each list has a built-in fallback, so the page still looks complete if the CMS is empty.

---

## 4. Company pages

| Page | Contents |
|---|---|
| **About** (`/about`) | Hero, company overview, mission and vision cards, a registration section with legal documents (Business Name Registration, BIR Certificate of Registration, Business Permit from `data/legal.ts`), and a call-to-action banner |
| **Services** (`/services`) | Hero, wedge brands, and the service categories, each with a summary and bullet list. On desktop a sticky side nav lists the services; on mobile a sticky horizontal "jump to a service" bar does the same |
| **Equipment** (`/equipment`) | Hero, a brand strip, "Equipment We Support" cards (brand, label, description, model chips), and a parts-sourcing section |
| **Contact** (`/contact`) | Contact details and the general (non-product) inquiry form |

Website content is cached for 1 hour (`lib/site-content.ts`, `unstable_cache` tagged `site-content`). Admin edits clear that tag, so changes appear on the site immediately. The defaults in `data/site-content-defaults.ts` cover any key that is missing.

---

## 5. Board Repair (`/board-repair`)

This page documents CLM's repair capability for die-attach, auto-mold and other equipment boards.

- Records come from `board_repairs` where `isActive = true`, sorted by station → sort order → created date.
- **Resilient by design:** if the database query fails or takes longer than **8 seconds**, the page uses the static records in `data/board-repair.ts` instead.
- Browser (`components/profile/board-repair-browser.tsx`):
  - summary stats;
  - **Station** and **Model** dropdown filters;
  - a free-text search over board, model and problem;
  - a "Showing X of Y records" count;
  - a table on desktop and cards on mobile;
  - click a photo to see it enlarged.
- Each record shows the station, the model, the board description, the photo, the problem and the **repair rate %**.

---

## 6. Product catalog (`/products`)

### Search and filters
All filters live in the URL, so any filtered view can be shared or bookmarked:

| Param | Effect |
|---|---|
| `q` | Searches name, reference code, model, part number and manufacturer (trimmed, max 100 chars). The long description is not searched, on purpose |
| `category` | Category slug (or id) |
| `manufacturer` | Exact manufacturer (from the 100 most common manufacturers) |
| `condition` | `NEW`, `USED`, `REFURBISHED`, `SURPLUS`, `FOR_PARTS` |
| `availability` | `IN_STOCK`, `LOW_STOCK`, `RESERVED`, `SOLD`, `UNAVAILABLE` |
| `page` | 1–1000, **12 products per page** |

Invalid values are silently dropped (`catalogParamsSchema`), so a hand-edited URL never causes an error. An unknown category shows a "Category not found" message.

The page also shows category tabs with counts, active filter chips that can each be removed, an empty state, and pagination.

### Customer-facing labels
Availability is shown with B2B-friendly wording:

| Database value | Shown as |
|---|---|
| `IN_STOCK` | Available |
| `LOW_STOCK` | Limited |
| `RESERVED` | Reserved |
| `SOLD` | Allocated |
| `UNAVAILABLE` | On Request |

Conditions are shown as New, Used, Refurbished, Surplus and For Parts.

### Product card (`product-card.tsx`)
Each card shows:
- the primary image;
- an availability badge and a condition badge;
- a **Compare** checkbox;
- the name, category, reference code, model, part number and short description.

Cards load only the fields they display (`productCardSelect`), which keeps listing pages light.

### Performance
- Each combination of filters is cached for 5 minutes (`getCatalogPage`).
- Category and manufacturer facets are cached for 5 minutes (`getCatalogFacets`).
- Both use the `catalog-facets` tag. Any admin product or category change clears it, so edits show up immediately.

---

## 7. Product detail (`/products/[slug]`)

- **Breadcrumbs:** Products › Category › Product.
- **Gallery** (`product-gallery.tsx`): images, primary first. The card image morphs smoothly into the gallery image when you open a product from a list.
- **Badges:** availability, condition, Featured.
- **Key facts:** reference code, model, part number, manufacturer, short description and full description.
- **Datasheet link**, if the product has one.
- **Inquire about this product:** jumps to the inquiry form on the same page.
- **Download spec sheet:** a branded PDF (see §9).
- **Specifications table:** key/value pairs.
- **Inquiry form:** already linked to this product.
- **Related products:** up to 4 from the same category.
- **SEO:** canonical URL, Open Graph image, JSON-LD for `Product` (with sku, mpn, brand, images) and `BreadcrumbList`.

Up to 200 product pages are pre-rendered at build time. Others are rendered on first visit and then cached for 5 minutes. Drafts and trashed products return 404.

---

## 8. Compare (`/compare`)

- On any product card, tick **Compare** to add the product. The limit is **4 products**.
- The selection is saved in `localStorage` (`clm_compare_products`) and kept in sync between the header, the cards and the compare page. It survives page reloads.
- `/compare?ids=a,b,c` loads only published products and keeps the order the visitor picked them in. Without `ids`, the page restores the saved selection.
- The comparison table has an overview section and a specifications section:
  - Overview rows: availability, condition, category, manufacturer, model, part number and reference code.
  - Rows where the products **differ are highlighted in amber**, and a **"differences only"** toggle hides the rest.
  - Each product column can be removed.
- The page is `noindex`.

---

## 9. Spec sheet PDF

- The button calls `GET /products/[slug]/spec-sheet`, which returns JSON data.
  - The slug is validated, the endpoint is rate-limited to **30 requests per minute per IP**, and only published products are served.
- The **PDF is generated in the browser** with `@react-pdf/renderer` (`lib/pdf/`), because react-pdf can't run on Cloudflare Workers.
- The PDF contains:
  - a CLM-branded header ("Product Specification Sheet" + reference code);
  - the product facts, badges and primary image;
  - the specifications table;
  - a company footer with the details from the CMS.

---

## 10. Inquiries

`components/storefront/inquiry-form.tsx` → `app/actions/public-inquiries.ts`. The same form is used on product pages (linked to the product) and on `/contact` (general inquiry).

| Field | Rules |
|---|---|
| Name | required, 2–50 |
| Company | optional, ≤ 50 |
| Email | required, valid email |
| Phone | optional |
| Message | required, 10–500 |

Protection:
- **Honeypot:** a hidden `website` field. If a bot fills it in, the submission is accepted silently and nothing is stored.
- **Rate limit:** 5 per minute and 20 per day per IP.
- Server-side validation errors appear next to each field, and the first invalid field receives focus.

On success, the visitor sees "Thank you. CLM Electronics Engineering Services will get back to you."

The inquiry is saved with status `NEW`, along with a `productRef` snapshot ("Name (REF-CODE)"). The reference stays readable even if the product is later deleted. Admins handle inquiries in `/admin/inquiries`.

> No notification email is sent when an inquiry arrives. Admins have to check the dashboard.

---

## 11. Images and media

- Product and board photos uploaded in the admin are stored in D1 (`media_files`). They are served by `app/media/[...path]/route.ts` with `Cache-Control: public, max-age=31536000, immutable`. Invalid keys return 404.
- Images are 600px WebP, so they are small and fast.
- Static images (hero, logos, seed board photos) are served from `/public`.

---

## 12. SEO

- **Metadata:** every page has a title and description, and canonical URLs on the main pages. `metadataBase` comes from `NEXT_PUBLIC_SITE_URL`.
- **Sitemap** (`app/sitemap.ts`, refreshed hourly): the static pages plus every published product and active category, with `lastModified`.
- **robots.txt:** allows everything except `/admin/` and points to the sitemap.
- **Structured data:** JSON-LD on product pages.
- **Open Graph:** a default `app/opengraph-image.jpg`. Product pages use the product's own image.
- **Icons:** `app/icon.png` and `app/apple-icon.png`.

---

## 13. Data visibility rules

A visitor only sees:
- products with `published = true` **and** `deletedAt = null`;
- categories with `isActive = true`;
- board-repair records with `isActive = true`.

This rule is applied in every public query, including the catalog, detail pages, related products, compare, the spec sheet, the sitemap and inquiry linking.

---

## 14. Accessibility and UX

- A skip link targets `#main-content`, and the main area is focusable.
- Navigation and sections have ARIA labels, the current page is marked with `aria-current`, and filters have proper labels.
- The board-repair photo viewer moves focus to its close button when it opens.
- Loading skeletons (`loading.tsx`) exist for products, product detail, categories, compare and board repair.
- Content fades in on scroll (`reveal.tsx`) and route changes are animated. Browsers without View Transitions support just navigate normally.
- If the database is unreachable, pages degrade gracefully: CMS fallbacks, empty facets, static board-repair data, or a friendly empty state.

---

## 15. File map

```
app/(storefront)/
  layout.tsx                    header + main + footer + transitions
  page.tsx                      homepage
  about/ services/ equipment/ contact/ board-repair/
  products/page.tsx             catalog
  products/[slug]/page.tsx      product detail
  products/[slug]/spec-sheet/route.ts
  categories/page.tsx, categories/[slug]/page.tsx
  compare/page.tsx
  login/page.tsx
app/media/[...path]/route.ts    image serving
app/sitemap.ts, app/robots.ts
components/storefront/          header, footer, product-card, product-gallery,
                                inquiry-form, category-tabs, catalog-header,
                                compare-*, comparison-*, blocks, reveal,
                                page-transition, empty-state, product-detail/*
components/profile/             profile-ui, board-repair-browser, legal-documents
lib/catalog-queries.ts          cached catalog page + facets
lib/catalog.ts                  categories, labels, page sizes
lib/site-content.ts             cached CMS reader
lib/compare-store.ts            localStorage compare selection
lib/pdf/                        spec sheet PDF
data/                           CMS defaults, board-repair fallback, legal docs
```

---

## 16. Known gaps

- **README is out of date:** it says `/` is the products listing. It is now the company-profile homepage, and the catalog is at `/products`.
- **No email alert for new inquiries:** they are only visible in the admin.
- **The `/categories/[slug]` page shows at most 24 products and has no pagination.** For more, it links to "Search & filter this category" (`/products?category=…`).
- **Catalog search uses SQLite `contains`.** There is no fuzzy matching or full-text search, and the long description isn't searched.
