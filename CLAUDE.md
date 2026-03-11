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

## Frontend Design Skill
For ALL frontend tasks (components, pages, layouts, CSS):
- Read and follow .claude/skills/frontend-design/SKILL.md
- Commit to a bold, specific aesthetic direction before writing any code
- Never use generic fonts (Inter, Arial, system-ui) or purple gradient defaults
- Brand primary color: #D56001 (Dekhun TV orange)
- Always use CSS variables for colors and spacing
- Bengali text: use Noto Sans Bengali / Noto Serif Bengali from Google Fonts

## Frontend Design
Read .claude/skills/frontend-design/SKILL.md before any UI work.
Brand palette is defined in tailwind.config.ts as custom colors.

## Context7
Use Context7 MCP for all library documentation — do not rely on
training data for Next.js, NestJS, Prisma, or Tailwind APIs.
