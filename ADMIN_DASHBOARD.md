# CLM Catalog — Admin Dashboard

The admin dashboard is the private back office of the CLM Electronics catalog website. Admins use it to manage what the public storefront shows: products, categories, board-repair records and website copy. They also use it to answer customer inquiries and to manage other admins and storage.

> The catalog is for **information and inquiries only**. There are no prices, cart, checkout or payments anywhere, in the dashboard or in the database.

---

## 1. At a glance

| | |
|---|---|
| **URL** | `/admin` (sign in at `/login`) |
| **Who can use it** | Users with role `ADMIN` and `isActive = true` |
| **Stack** | Next.js 16 (App Router, Server Components + Server Actions) on Cloudflare Workers via OpenNext |
| **Data** | Cloudflare D1 (SQLite) through Prisma with `@prisma/adapter-d1` |
| **Auth** | Better Auth, email + password, invite-only |
| **Images** | Resized to 600px WebP, stored in D1 (`media_files`), served from `/media/...` |
| **Timezone for dates** | Asia/Manila |

### Sections (sidebar order)

| Menu item | Route | Purpose |
|---|---|---|
| Dashboard | `/admin` | KPIs, charts, catalog health, recent activity |
| Products | `/admin/products` | Search, filter, publish, trash and restore products |
| Add Product | `/admin/products/new` | Create a product |
| Categories | `/admin/categories` | Create, edit, activate or deactivate, and delete categories |
| Board Repairs | `/admin/repairs` | Board-repair capability records shown on `/board-repair` |
| Website Content | `/admin/content` | Built-in CMS for storefront copy |
| Inquiries | `/admin/inquiries` | Customer inquiry inbox |
| Users | `/admin/users` | Invite, disable and remove admins |
| Storage | `/admin/storage` | Database size, table stats, inquiry archiving and cleanup |
| Help Guide | `/admin/help` | Step-by-step instructions for non-technical staff |

---

## 2. Layout and navigation

`app/(dashboard)/admin/layout.tsx` wraps every admin page in `AdminShell` (`components/dashboard/admin-shell.tsx`).

- **Desktop:** a fixed navy sidebar shows the logo, the signed-in email, the nav links, **Sign Out** and **← View Catalog**. The sidebar stays in place and only the main content area scrolls.
- **Phones:** the sidebar is hidden. The top header shows the logo, a wrapping row of nav buttons and a Sign Out button, and the page scrolls normally.
- The active link is highlighted and gets `aria-current="page"`.
- `app/(dashboard)/admin/loading.tsx` shows a skeleton while a page loads.

---

## 3. Access control

All authorization goes through `lib/authz.ts`:

- `requireAdmin()` does the following:
  - No session: redirects to `/login?redirect=/admin`.
  - User is not `ADMIN`: redirects to `/login?error=forbidden`.
  - User is disabled (`isActive = false`): redirects to `/login?error=disabled`.
  - D1 is unreachable: throws `DATABASE_UNAVAILABLE`. The layout catches this and shows an "Admin unavailable" message.
- **Every admin page calls `requireAdmin()` itself**, not just the layout, because shared layouts don't re-run on client-side navigation. Every admin Server Action calls it too.
- Pages are `export const dynamic = "force-dynamic"`, so they are never cached.

Sign-in and password flows are rate-limited (`lib/rate-limit.ts`):

| Flow | Limit |
|---|---|
| Sign in | 20 / 15 min per IP, 10 / 15 min per email |
| Password reset request | 5 / 15 min per IP, 3 / hour per email |
| Password reset submit | 10 / 15 min per IP |
| Accept invite | 10 / 15 min per IP |

---

## 4. Dashboard home (`/admin`)

Implemented in `components/dashboard/overview.tsx`. All figures come from a single parallel `Promise.all` of Prisma queries (`loadDashboard`). If any query fails, the page still renders with zeros and shows an amber "Some figures couldn't be loaded" banner.

### Header
- Title, subtitle and the current Manila date and time.
- Quick actions: **+ New product** and **Review inquiries** (opens the NEW inquiries).

### KPI tiles (each tile is a link)

| Tile | Main value | Detail |
|---|---|---|
| **Products** | Non-deleted products | Published vs draft count + a meter showing the % published |
| **New inquiries** | Inquiries with status `NEW` | Count from the last 30 days and the trend vs the previous 30 days (▲/▼/same) |
| **Board repairs** | Active board-repair records | Weighted average repair rate and number of stations |
| **Catalog completeness** | % of products that are complete | A product is complete when it has a photo, a category and a short description. Shown with a meter |

### Inquiry charts
- **Inquiries per week:** a column chart for the last 12 weeks. Weeks start Monday 00:00 Manila time. Hovering a column shows a tooltip with the date range.
- **Inquiry pipeline:** a segmented bar for New (blue) / Contacted (orange) / Completed (aqua). Each segment links to the filtered inquiry list.

### Catalog panels
- **Products by category:** a bar list sorted by count. Each bar links to `/admin/products?category=…`.
- **Stock availability:** a bar list of In stock / Low stock / Reserved / Sold / Unavailable. Each bar links to `/admin/products?availability=…`.
- **Catalog health ("Things to fix"):** counts of products without a photo, without a category, without a short description, and drafts. A zero shows a green "None" and a non-zero count shows an amber warning.

### Activity
- **Board repairs by station:** the top 5 stations, with the rest grouped into "Other (n stations)". The tooltip shows each station's average repair rate.
- **Latest inquiries:** the last 5, with the customer name, the product (or "General inquiry"), the date and a status badge.
- **Recently updated products:** the last 5, with reference code, date, a draft marker and an **Edit** link.
- Footer line: the number of website content entries and of active admin users.

### Charts (`components/dashboard/charts.tsx`)
The charts are plain HTML and CSS. **No chart library is used**, which keeps the Worker bundle under the Cloudflare free-plan size limit. Components: `ColumnChart`, `BarList`, `SegmentedBar`, `Meter`.

Shared conventions:
- One magnitude hue (steel `#2f6fed`).
- "Nice" axis ticks (1/2/5 × 10ⁿ).
- A hover tooltip on every mark.
- A visually hidden `<table>` for screen readers on every chart.

---

## 5. Products (`/admin/products`)

### List
- 15 products per page (`ADMIN_PAGE_SIZE`), newest update first.
- **Search** (`q`) matches name, reference code, model, part number and manufacturer.
- **Filters:** category, availability, published (`yes`/`no`). Filters live in the URL query string, so the dashboard can deep-link into them.
- **View Trash / View Active:** switches between soft-deleted and active products.
- Row actions (`product-row-actions.tsx`): **Publish toggle**, **Edit**, **Move to Trash** / **Restore**.

### Create and edit (`/admin/products/new`, `/admin/products/[id]/edit`)
Form: `components/dashboard/product-form.tsx`. Validation: `productSchema` in `lib/validators.ts`.

| Field | Rules |
|---|---|
| Name | required, 2–200 chars |
| Slug | required, unique, URL-safe, ≤ 120 (auto-generated from the name) |
| Reference code | required, unique, ≤ 50 (e.g. `CLM-0001`) |
| Category | optional, picked from the category list |
| Manufacturer / Model / Part number | optional, ≤ 120 each |
| Short description | ≤ 300 (shown on product cards) |
| Description | ≤ 10,000 |
| Specifications | up to 50 key/value pairs |
| Datasheet URL | optional |
| Condition | `NEW`, `USED`, `REFURBISHED`, `SURPLUS`, `FOR_PARTS` |
| Availability | `IN_STOCK` (default), `LOW_STOCK`, `RESERVED`, `SOLD`, `UNAVAILABLE` |
| Published | only published products appear on the storefront |
| Featured | highlights the product on the homepage |

### Images (`product-images-manager.tsx`)
- Accepted types: JPEG, PNG, WebP, AVIF, max **5 MB** each, up to **10 per product** (`MAX_IMAGES_PER_PRODUCT`).
- The browser first downscales the image (`lib/client-image.ts`, 1600px, WebP). The server then re-encodes it to a **600px WebP at quality 70** using the Cloudflare Images binding (`lib/storage.ts`).
- Images are stored in D1 (`media_files`, 2 MB row limit) and served by `app/media/[...path]/route.ts`.
- Per-image actions: **set primary**, **move up/down**, **delete**.

### Deleting
Products are **soft-deleted**: `deletedAt` is set, and the product disappears from the storefront and the dashboard counts. They can be restored from the Trash view.

### Cache invalidation
Product actions call `revalidatePath` on `/`, `/products`, `/categories`, `/products/[slug]` and `/admin/products`. Storefront changes therefore show up right away.

---

## 6. Categories (`/admin/categories`)

- Inline manager (`category-manager.tsx`): create, edit (name, slug, description, sort order), **Activate/Deactivate**, **Delete**.
- Each category shows how many non-deleted products use it.
- A category can only be deleted when it has **0 products**. Otherwise, deactivate it: it disappears from the storefront filters, but its products remain.
- The five core slugs appear in public URLs and must not be renamed: `equipment`, `spare-parts`, `manufacturing-consumables`, `esd-materials`, `office-supplies`.
- Sort order: lower numbers are listed first (0–10,000).

---

## 7. Board Repairs (`/admin/repairs`)

These records power the public `/board-repair` page.

- List: 25 per page, sorted by station → sort order → created date. Search covers board, model, problem and station. There is also a station filter.
- Columns: Photo, Station, Board, Rate, Shown (on the website), Actions.
- Form (`repair-form.tsx`):

| Field | Rules |
|---|---|
| Station / Process | 2–80 chars (autocompletes from existing stations, e.g. WIREBOND, DIE BOND) |
| Equipment / Model | 1–120 |
| Board description | 2–200 |
| Problem | 2–500 |
| Repair rate (%) | 0–100, default 95 |
| Sort order | 0–10,000 |
| Photo | optional, WebP via `/media/...` or a `/public` path |
| Show on website | `isActive` |

- Changes revalidate `/board-repair` and `/admin/repairs`.

---

## 8. Website Content (`/admin/content`)

This is a small built-in CMS backed by the `site_contents` table. Every entry has a stable `key` (e.g. `company.name`), a plain-text `value` and, for lists, structured JSON in `data`. The defaults in `data/site-content-defaults.ts` are used as a fallback.

Tabs (content groups):

| Tab | Covers |
|---|---|
| Company & Contact | Name, address, phones, email, mission, vision, footer text |
| Homepage | Hero, profile bullets, capability cards, board types, Why CLM, CTA |
| About page | Hero title, intro, registration section |
| Services | Hero text, wedge brands, the 9 service categories with bullets |
| Equipment | Hero text, equipment groups with models, parts sourcing |
| Contact & Board Repair | Contact title, board-repair hero copy |

Editors:
- **Text fields:** a yellow "Unsaved" badge appears until you click **Save**.
- **Card lists** (title + text): add, remove and edit cards, then **Save cards**.
- **Service categories:** title, summary and bullets (one per line).
- **Equipment groups:** brand, label, description and models (one per line). Each group needs a brand and a label.

Saving updates the live site immediately. If the table is empty, the page shows a hint to run `pnpm seed`.

---

## 9. Inquiries (`/admin/inquiries`)

Customers submit inquiries from product pages and the contact page (`app/actions/public-inquiries.ts`). The public form is protected by:
- a honeypot field (`website`, which must stay empty);
- rate limits of 5 per minute and 20 per day per IP;
- field limits: name 2–50, message 10–500, company ≤ 50.

In the admin:
- Status tabs with counts: **All / New / Contacted / Completed**. The status is a URL param (`?status=NEW`).
- 20 per page, newest first.
- Each inquiry shows name, email, phone, company, message, product reference and date.
- A status dropdown moves the inquiry through **NEW → CONTACTED → COMPLETED**. Changes revalidate both `/admin/inquiries` and `/admin`.

---

## 10. Users (`/admin/users`)

Admin accounts are **invite-only**:

1. Enter an email (and optionally a name) and click **Invite**. This creates a one-time link that is **valid for 24 hours**. The link is emailed over SMTP (`worker-mailer`). If email isn't configured, the link is shown so you can copy it.
2. The invitee opens `/auth/accept-invite`, sets their own password, then signs in at `/login`. Only `sha256(token)` is stored in the database.
3. Actions: **Resend invite**, **Disable** (blocks login and ends their sessions but keeps the record), **Remove** (deletes the user, their password and their sessions).
4. You **cannot disable or remove yourself or the last active admin.**

10 users per page. Passwords are hashed with PBKDF2-SHA256. Legacy bcrypt hashes imported from Supabase are upgraded on the user's next sign-in.

---

## 11. Storage (`/admin/storage`)

This page monitors D1 usage (`app/actions/storage.ts`):

- **Cards:** database size, media storage size and file count (`media_files (D1)`), total products, total inquiries (plus how many are older than 90 days).
- **Database tables:** row count and size per table. Tables over 10 MB are flagged.
- **Inquiry status** and **product statistics** (published, unpublished, with images, total images).
- **Recommendations:**
  - more than 50 old inquiries: archive them;
  - database over 400 MB: approaching the limit;
  - more than 2,000 images: consider a CDN.
- **Maintenance** (`storage-manager.tsx`, both actions ask for confirmation):
  - **Archive & delete:** downloads all COMPLETED inquiries older than N days (default 90) as JSON, then deletes them.
  - **Delete old inquiries:** permanently deletes COMPLETED inquiries older than N days.

---

## 12. Help Guide (`/admin/help`)

`components/dashboard/help-guide.tsx` has expandable step-by-step guides (dashboard, add or edit a product, categories, board repairs, website content, inquiries). It ends with a quick reference for image rules, availability, condition and inquiry statuses. It is written for non-technical staff.

---

## 13. Data model (relevant tables)

| Table | Used by |
|---|---|
| `products`, `product_images` | Products, dashboard KPIs and health |
| `categories` | Categories, product form, dashboard |
| `inquiries` | Inquiries, dashboard charts, storage cleanup |
| `board_repairs` | Board Repairs, dashboard station chart |
| `site_contents` | Website Content |
| `media_files` | Uploaded images |
| `users`, `sessions`, `accounts`, `verifications` | Users and auth (Better Auth) |

Schema: `prisma/schema.prisma`. Migrations: `migrations/*.sql` (`pnpm db:migration <name>`, then `pnpm db:migrate` / `pnpm db:migrate:local`).

**Storefront rule:** public queries only return rows with `published: true` and `deletedAt: null`. Drafts and trashed products are visible only in the dashboard.

---

## 14. File map

```
app/(dashboard)/admin/
  layout.tsx                 auth gate + AdminShell
  loading.tsx                skeleton
  page.tsx                   dashboard home → DashboardOverview
  products/ (page, new, [id]/edit)
  categories/  repairs/ (page, new, [id]/edit)
  content/  inquiries/  users/  storage/  help/
components/dashboard/
  admin-shell.tsx            sidebar + header
  overview.tsx               dashboard queries + layout
  charts.tsx                 ColumnChart, BarList, SegmentedBar, Meter
  product-form.tsx, product-images-manager.tsx, product-row-actions.tsx
  category-manager.tsx, repair-form.tsx, repair-delete-button.tsx
  site-content-manager.tsx, inquiries-manager.tsx
  users-manager.tsx, storage-manager.tsx, help-guide.tsx
app/actions/                 server actions (products, categories, board-repairs,
                             site-content, inquiries, users, storage, auth, invites)
lib/authz.ts                 requireAdmin / isAdmin
lib/validators.ts            zod schemas + limits
lib/catalog.ts               fixed categories, labels, page sizes, image limits
lib/storage.ts, lib/media.ts image processing + media URLs
```

---

## 15. Known inconsistencies (worth fixing)

- **Help Guide is out of date in two places:**
  - It describes the dashboard as "6 stat cards", but the dashboard now has 4 KPI tiles plus charts and catalog health.
  - It says "up to 8 images", but the code allows 10 (`MAX_IMAGES_PER_PRODUCT`).
- **The Storage page labels the database "PostgreSQL database".** It is Cloudflare D1 (SQLite) since the move off Supabase.
- **The README's route table** lists `/admin` as "counts, recent products" and leaves out Board Repairs, Website Content, Users, Storage and Help.
- **Catalog-health links** for "without photo / category / description" go to the unfiltered product list. There is no matching filter yet.

---

## 16. Local development

```bash
pnpm install
pnpm dev          # against the real D1 (requires `pnpm wrangler login`)
pnpm dev:local    # against a local D1 copy (.wrangler/state)
pnpm seed --local # categories, an ADMIN user, [SAMPLE] products, site content
pnpm preview      # production build in the Workers runtime
pnpm deploy       # build + deploy to Cloudflare
```

See `CLOUDFLARE_SETUP.md` for first-time setup (D1 binding, Images binding, SMTP secrets, Windows build notes).
