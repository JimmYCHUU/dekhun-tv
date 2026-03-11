# ��🇩 Dekhun TV — দেখুন টিভি

<p align="center">
  <img src="dekhunlogo.jpg" alt="Dekhun TV Logo" width="200" />
</p>

<p align="center">
  <strong>A modern, full-stack Bangladeshi bilingual news media platform</strong>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-14-black?logo=next.js" alt="Next.js 14" />
  <img src="https://img.shields.io/badge/NestJS-11-ea2845?logo=nestjs" alt="NestJS 11" />
  <img src="https://img.shields.io/badge/PostgreSQL-15-336791?logo=postgresql&logoColor=white" alt="PostgreSQL" />
  <img src="https://img.shields.io/badge/Redis-7-DC382D?logo=redis&logoColor=white" alt="Redis" />
  <img src="https://img.shields.io/badge/MeiliSearch-latest-FF5CAA?logo=meilisearch&logoColor=white" alt="MeiliSearch" />
  <img src="https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white" alt="Docker" />
  <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-3.4-06B6D4?logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
</p>

---

## ✨ Overview

**Dekhun TV (দেখুন টিভি)** is a production-ready, bilingual (Bengali + English) news media platform inspired by leading Bangladeshi news outlets like [somoynews.tv](https://somoynews.tv). It features a fully custom CMS with role-based access, a beautiful responsive frontend with bento-grid layouts, real-time breaking news, full-text search, and a complete admin dashboard.

**Brand Color:** `#D56001` (Warm Orange)

---

## 🎯 Key Features

### 📰 Public Frontend
- **Bento-grid homepage** with hero article, category sections, and most-read sidebar
- **Breaking news ticker** with live updates
- **Category pages** with sub-category tag tabs and filtered article views
- **Tag pages** for topic-based article browsing
- **Article detail pages** with TipTap rich-text rendering, share buttons, and related articles
- **Full-text search** powered by MeiliSearch with instant results
- **SEO optimized** — dynamic metadata, Open Graph, Twitter cards, JSON-LD, sitemap, robots.txt
- **Responsive design** — mobile-first with Tailwind CSS
- **Bengali typography** — Noto Sans Bengali font support throughout

### 🛠 Admin Dashboard
- **Article management** — create, edit, publish, archive, and delete articles
- **Rich text editor** — TipTap-based WYSIWYG editor with Bengali/English tabs
- **Inline image upload** — drag & drop or click to upload featured images
- **Media library** — upload, browse, and manage images (auto-converted to WebP)
- **Category & tag management** — full CRUD with Bengali/English names
- **Breaking news controls** — mark/unmark articles as breaking (max 5 cap)
- **User management** — role-based access (Super Admin, Editor, Reporter)
- **Activity logs** — track all CMS actions
- **Notification system** — Firebase Cloud Messaging for push notifications

### ⚡ Performance & Architecture
- **Redis caching** with automatic cache invalidation on mutations
- **MeiliSearch** full-text search with article indexing
- **Image optimization** — Sharp-based resize (max 1920px) + WebP conversion
- **Rate limiting** — 60 requests/minute per IP via NestJS Throttler
- **JWT authentication** with access/refresh token rotation
- **RBAC** — Role-Based Access Control (SUPER_ADMIN, EDITOR, REPORTER)
- **Docker Compose** — 6-container orchestration for development

---

## 🏗 Architecture

```
dekhun-tv/
├── apps/
│   ├── frontend/          ← Next.js 14 App Router (Port 3000)
│   │   ├── src/
│   │   │   ├── app/       ← Pages (home, category, article, tag, search, admin)
│   │   │   ├── components/← Reusable UI components
│   │   │   └── lib/       ← API client, types, utilities
│   │   └── public/        ← Static assets (logo, fonts)
│   │
│   └── backend/           ← NestJS 11 REST API (Port 4000)
│       ├── src/
│       │   ├── modules/   ← Feature modules (articles, auth, media, etc.)
│       │   └── prisma/    ← Database service
│       └── prisma/
│           ├── schema.prisma  ← Database schema
│           ├── seed.ts        ← Admin user seeder
│           └── seed-tags-articles.ts  ← Content seeder
│
├── docker-compose.yml     ← Dev orchestration (6 services)
└── docker-compose.prod.yml← Production orchestration
```

---

## 🐳 Docker Services

| Service       | Port | Description                          |
| ------------- | ---- | ------------------------------------ |
| **frontend**  | 3000 | Next.js 14 dev server                |
| **backend**   | 4000 | NestJS REST API                      |
| **postgres**  | 5432 | PostgreSQL 15 database               |
| **redis**     | 6379 | Redis 7 cache & session store        |
| **meilisearch** | 7700 | Full-text search engine            |
| **adminer**   | 8080 | Database viewer (dev only)           |

---

## 🚀 Quick Start

### Prerequisites
- [Docker](https://docs.docker.com/get-docker/) & [Docker Compose](https://docs.docker.com/compose/install/)
- [Git](https://git-scm.com/)

### Setup

```bash
# 1. Clone the repository
git clone https://github.com/JimmYCHUU/dekhun-tv.git
cd dekhun-tv

# 2. Start all containers
docker compose up --build

# 3. Run database migrations (in a separate terminal)
docker compose exec backend npx prisma migrate dev

# 4. Seed the database with admin user
docker compose exec backend npx tsx prisma/seed.ts

# 5. (Optional) Seed sample content — 41 tags + 30 Bengali news articles
docker compose exec backend npx tsx prisma/seed-tags-articles.ts
```

### Default Admin Login
- **URL:** http://localhost:3000/admin
- **Email:** `admin@dekhuntv.com`
- **Password:** `Admin@2026!`

---

## 🔗 Development URLs

| URL | Description |
| --- | ----------- |
| http://localhost:3000 | Frontend (public site) |
| http://localhost:3000/admin | Admin dashboard |
| http://localhost:4000/api | Backend REST API |
| http://localhost:4000/api/health | Health check |
| http://localhost:7700 | MeiliSearch dashboard |
| http://localhost:8080 | Adminer (DB viewer) |

---

## 🛠 Development Commands

```bash
# Start all services
docker compose up

# Rebuild & start
docker compose up --build

# View backend logs
docker compose logs -f backend

# Run backend tests
docker compose exec backend npm run test

# Open Prisma Studio (visual DB editor)
docker compose exec backend npx prisma studio

# Generate Prisma client after schema changes
docker compose exec backend npx prisma generate

# Create a new migration
docker compose exec backend npx prisma migrate dev --name <migration_name>

# Stop all services
docker compose down

# Stop & delete volumes (reset database)
docker compose down -v
```

---

## 🗄 API Endpoints

### Public
| Method | Endpoint | Description |
| ------ | -------- | ----------- |
| GET | `/api/articles` | Published articles (with filters) |
| GET | `/api/articles/breaking` | Breaking news (max 5) |
| GET | `/api/articles/most-read` | Most read articles (24h) |
| GET | `/api/articles/:slug` | Single article by slug |
| GET | `/api/categories` | All categories |
| GET | `/api/tags` | All tags |
| GET | `/api/search?q=` | Full-text search |
| GET | `/api/health` | Health check |

### Auth
| Method | Endpoint | Description |
| ------ | -------- | ----------- |
| POST | `/api/auth/register` | Register new user |
| POST | `/api/auth/login` | Login (returns JWT) |
| POST | `/api/auth/refresh` | Refresh access token |

### Admin (JWT Required)
| Method | Endpoint | Description |
| ------ | -------- | ----------- |
| POST | `/api/admin/articles` | Create article |
| PUT | `/api/admin/articles/:id` | Update article |
| PATCH | `/api/admin/articles/:id/status` | Change status |
| DELETE | `/api/admin/articles/:id` | Delete article |
| POST | `/api/admin/media/upload` | Upload image |
| GET | `/api/admin/media` | List media |
| CRUD | `/api/admin/categories` | Manage categories |
| CRUD | `/api/admin/tags` | Manage tags |
| GET | `/api/admin/users` | List users |
| GET | `/api/admin/activity-logs` | View activity logs |

---

## 🧰 Tech Stack

| Layer | Technology | Purpose |
| ----- | ---------- | ------- |
| **Frontend** | Next.js 14, React 18, Tailwind CSS | SSR/SSG pages, responsive UI |
| **Editor** | TipTap (ProseMirror) | Rich text editing |
| **Backend** | NestJS 11, TypeScript | REST API, business logic |
| **Database** | PostgreSQL 15, Prisma ORM | Data persistence |
| **Cache** | Redis 7 | API response caching |
| **Search** | MeiliSearch | Full-text search |
| **Image Processing** | Sharp | Resize, WebP conversion |
| **Auth** | JWT + Passport.js | Authentication & RBAC |
| **Containerization** | Docker Compose | Development & deployment |

---

## 📋 Environment Variables

Copy `.env.example` files and configure:

```bash
# Root
cp .env.example .env

# Backend
cp apps/backend/.env.example apps/backend/.env
```

Key variables:
| Variable | Description | Default |
| -------- | ----------- | ------- |
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://dekhun:secret@postgres:5432/dekhuntv` |
| `REDIS_URL` | Redis connection string | `redis://redis:6379` |
| `MEILI_URL` | MeiliSearch URL | `http://meilisearch:7700` |
| `JWT_SECRET` | JWT signing secret | `changeme_in_prod` |
| `NEXT_PUBLIC_API_URL` | Public API URL for frontend | `http://localhost:4000/api` |

---

## 📄 License

This project is proprietary software. All rights reserved.

© 2026 Dekhun TV (দেখুন টিভি)
