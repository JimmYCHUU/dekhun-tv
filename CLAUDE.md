# Dekhun TV — AI Coding Instructions

## Project
Bangladeshi news media website. Brand color: #D56001.
Bilingual: Bengali (primary) + English.

## Stack
- Frontend: Next.js 14 App Router, TypeScript, Tailwind CSS
- Backend: NestJS, TypeScript, Prisma ORM
- Database: PostgreSQL 15
- Cache: Redis
- Search: MeiliSearch
- Notif: Firebase Cloud Messaging (FCM)
- Storage: Cloudflare R2
- Runtime: Node.js 20 LTS

## Code Standards
- TypeScript strict mode always
- Functional React components only (no class components)
- Server Components by default; use "use client" only when necessary
- Prisma for all DB queries — never raw SQL
- All API responses follow: { data, error, meta } shape
- Bengali text encoding: Unicode UTF-8 only (never Bijoy/ANSI)

## Frontend Design — STUDIO / PAPER
Read `.claude/skills/frontend-design/SKILL.md` before any UI work.
The system is documented in `apps/frontend/src/app/globals.css`; read its
header before changing anything visual.

**Two grounds, one grid.**
- **PAPER** — warm newsprint `#FAF7F1`, near-black ink. Reading surfaces.
  Flips with the theme.
- **STUDIO** — near-black `#08080A`, applied with the `.studio` class, which
  re-maps the semantic tokens. Used *only* for live/video surfaces (on-air bar,
  player, footer, ticker). **Invariant** — it does not flip with the theme,
  because a control room is dark at noon. Never use `surface-inverse` for these:
  `inverse` means "opposite of the page", so it turns light in dark mode.

**Colour**
- Brand `#D56001` is the accent. Tally red `#E5342A` means "the channel is
  broadcasting" and means nothing else. Never interchange them.
- Components reference ONLY the semantic tokens (`surface`, `content`, `line`,
  `accent`, `live`), never a ramp step and never a hex.

**Type** — `apps/frontend/src/lib/fonts.ts`
| Role | Family |
| --- | --- |
| Bengali display | Anek Bangla |
| Bengali reading | Tiro Bangla (one weight — never `font-bold` on it) |
| Latin display/UI | Bricolage Grotesque |
| Latin reading | Newsreader |
| Timecode/labels | Martian Mono |

Noto Bengali is deliberately **not** used: it is the most common Bengali
webfont on the internet and a page set in it reads as generic.

**Bengali typography is not Latin typography.** The `text-*` editorial scale in
`tailwind.config.ts` carries a `:lang(bn)` correction per size — looser leading,
never negative tracking. Set `lang` on the *element* from whichever field
actually rendered (`titleEn` is usually null, so `/en` pages still show Bengali
headlines); a page-level `lang` cannot fix this.

**Layout**
- Use `<Shell>`, `<Band>` and `<Lattice>` from `src/components/layout/`. Never
  hand-roll `mx-auto max-w-… px-…` — that drifted across 26 call sites.
- The page is full-bleed: a fluid `--gutter`, no narrow centred column.
  Reading comfort is per column via `--measure`, not per page.
- Rule utilities (`rules-y`, `rules-x`, `rule-section`, `dateline`, `bleed`)
  are registered in the Tailwind **plugin**, not hand-authored in
  `@layer utilities` — otherwise responsive variants are tree-shaken and ship
  as no-ops.

## Live TV
- Backend: `apps/backend/src/modules/live/`. `GET /api/live` returns
  `{ stream, isOnAir, nowPlaying, upNext, nextTransitionAt, serverTime }`.
- The schedule is recurrence rows projected in memory over a bounded window;
  the projection lives in `LiveService.expand` and is the correctness surface.
- Times are Asia/Dhaka (UTC+6, no DST). Never use `<input type="datetime-local">`
  for schedule times — it is read in the browser's zone. Use
  `lib/dhaka-time.ts`.
- Freshness is ISR + a derived client poll. There are no websockets.

## Context7
Use Context7 MCP for all library documentation — do not rely on
training data for Next.js, NestJS, Prisma, or Tailwind APIs.
