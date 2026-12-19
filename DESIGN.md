# KelasWastra Design System

## Direction & Dials

- **Character:** Calm editorial Indonesian textile and wastra learning platform. Feels like a well-kept studio archive and handbook rather than a loud course marketplace.
- **Dials:** `ENERGY 1` (quiet, high readability) · `RHYTHM 2` (steady asymmetric hero + clean catalog grid) · `MOTION 1` (subtle hover/focus transitions, full `prefers-reduced-motion` support).

## Color Palette (WCAG AA Verified)

| Token              | Hex       | Role                                                                                     | Verified Contrast                                                                                     |
| ------------------ | --------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `--paper`          | `#fcfbf7` | Primary page canvas (warm unbleached cotton)                                             | Base                                                                                                  |
| `--cream`          | `#f2eee5` | Secondary warm surface (footer, demo banner, promo blocks)                               | Base                                                                                                  |
| `--surface-soft`   | `#f0f2ea` | Discovery hero band and muted panels                                                     | Base                                                                                                  |
| `--ink`            | `#253c32` | Primary text, primary CTA fill, focus ring (deep indigo-forest green)                    | 11.45:1 on `--paper`                                                                                  |
| `--ink-soft`       | `#394842` | Secondary body text and table copy                                                       | 9.21:1 on `--paper`                                                                                   |
| `--muted`          | `#535c53` | Captions, metadata, helper text, placeholders                                            | 6.71:1 on `--paper`, 6.00:1 on `--cream`, 6.33:1 on `#f4f5ee`                                         |
| `--rust`           | `#a04e32` | Accent for active tabs, highlights, and warning links (soga/terracotta)                  | 5.59:1 on `--paper`, 5.00:1 on `--cream`                                                              |
| `--line`           | `#e4e3dc` | Hairline structural dividers and card frames                                             | Decorative container                                                                                  |
| `--control-border` | `#7e887d` | Interactive control borders (inputs, selects, outline buttons, search box, filter chips) | 3.68:1 on `#ffffff`, 3.56:1 on `--paper`, 3.26:1 on `#f0f2ea`, 3.18:1 on `--cream` (WCAG 1.4.11 PASS) |

## Typography

- **Display / Headings:** `'Iowan Old Style', 'Palatino Linotype', 'Book Antiqua', Georgia, serif`
  - **Why:** Book-like editorial authority suited for textile history, fiber classification, and Nusantara craft documentation without relying on heavy webfont downloads.
- **UI & Body:** `system-ui, -apple-system, 'Segoe UI', sans-serif`
  - **Why:** Crisp legibility for curriculum lists, lesson players, forms, and long Indonesian instructional text across desktop and mobile screens.
- **Scale & Hierarchy:**
  - Hero `h1`: `clamp(2rem, 3.6vw, 3rem)`, `line-height: 1.08`, `-0.025em` tracking.
  - Page `h1`: `clamp(1.75rem, 3.2vw, 2.6rem)`.
  - Section `h2`: `clamp(1.3rem, 2.2vw, 1.75rem)`.
  - Functional `.eyebrow`: `0.75rem` (never smaller than `11px` on mobile), `letter-spacing: 0.06em`, reserved only for genuine metadata/status (category, level, preview/verification state) rather than decorative slogans above every heading.

## Identity & Visual Assets

- **Brand Mark:** `Brand` (`src/components/brand.tsx`), a four-petal geometric woven motif paired with the serif wordmark `KelasWastra.` (terracotta dot accent).
- **Fallback Artwork:** `FabricArt` (`src/components/brand.tsx`), bespoke geometric textile pattern used when a course does not have an uploaded cover image.
- **Photography:** Authentic Nusantara weaving loom photography (`/images/loom.jpg`) loaded eagerly (`priority` + `fetchPriority="high"`) on the home discovery band.
- **Icons:** `lucide-react` at `14px`–`20px` stroke icons for functional UI affordances only (`aria-hidden="true"` when decorative).

## Layout, Spacing & Responsive Rules

- **Container:** `.container` (`max-width: 1120px`, `padding: 0 24px`, tightening to `16px` on mobile).
- **Breakpoints:**
  - `<= 960px`: Collapse two-column studio/course detail/learning layouts to single column.
  - `<= 800px`: Hide `.desktop-nav` and show `.mobile-menu` (with visible `Menu` label, `>= 44x44px` tap target, and `Escape` close) so no viewport range loses navigation.
  - `<= 600px`: Compact hero, full-width vertical stacking, horizontal scroll category tabs with `>= 44px` tap height, zero horizontal page overflow.
- **Touch & Interaction:** All interactive controls (`a[href]`, `button`, `summary`, `select`, `label[for]`, checkboxes) use `cursor: pointer`, visible `:focus-visible` / `:focus-within` rings (`2px solid var(--ink)`), distinct `:active` press feedback, and `>= 44px` mobile hit areas.

## Copywriting Tone

- Educational, grounded, and direct in Indonesian. Focus on concrete subjects (pengetahuan busana, serat, penggolongan tekstil, teknik batik, tenun, dan kain tradisional Nusantara).
- Avoid em dashes, vague poetic clichés ("perjalanan", "merawat cerita"), and generic "Explore/Discover" CTAs; prefer specific actions ("Katalog kelas", "Lihat daftar kelas", "Pilih kelas").
