# Dekhun TV — Copilot Instructions

## Stack & Context
This is the Dekhun TV (দেখুন টিভি) Bangladeshi news platform.
Frontend: Next.js 14 | Backend: NestJS | DB: PostgreSQL | ORM: Prisma

## Context7 (REQUIRED)
Always use Context7 MCP tools automatically for any code involving
external libraries. Call resolve-library-id then get-library-docs
before generating any framework-specific code.

## Context7 Rule
Always use Context7 MCP automatically when:
- Writing code that uses any external library (Next.js, NestJS, Prisma, etc.)
- Asked for setup, configuration, or installation steps
- Generating API calls, hooks, or framework-specific patterns

Use resolve-library-id first, then get-library-docs, without me asking.

## Frontend Design Skill (REQUIRED for UI)
For any React component, page, or CSS work:
1. Read .claude/skills/frontend-design/SKILL.md
2. Commit to a specific, bold aesthetic direction
3. Use brand color #D56001 as primary
4. Bengali font: Noto Serif Bengali (headlines), Noto Sans Bengali (body)

## Docker
All services run in Docker. Use docker compose up to start everything.
Never run services directly on host — always use the containers.

## Agent Mode Workflow
When asked to implement a feature:
1. Read relevant files first
2. Plan approach in a numbered list
3. Implement changes across all necessary files
4. Run tests if they exist
5. Summarise what was changed and why
