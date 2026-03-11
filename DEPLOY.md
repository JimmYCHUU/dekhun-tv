# Dekhun TV — Deployment Guide

## Architecture Overview

```
┌──────────────┐     ┌─────────────┐     ┌──────────────┐
│  Cloudflare  │────▶│   Vercel    │     │ DigitalOcean │
│  CDN + WAF   │     │  (Frontend) │     │  (Backend)   │
└──────┬───────┘     └─────────────┘     └──────┬───────┘
       │                                         │
       │              ┌─────────────┐            │
       └─────────────▶│ Cloudflare  │◀───────────┘
                      │  R2 (Media) │
                      └─────────────┘
```

- **Frontend**: Vercel (Next.js optimized hosting)
- **Backend**: DigitalOcean Droplet (Docker containers)
- **Database**: PostgreSQL 15 (Docker or DigitalOcean Managed DB)
- **Cache**: Redis 7 (Docker container)
- **Search**: MeiliSearch (Docker container)
- **CDN/WAF**: Cloudflare (proxy mode)
- **Media Storage**: Cloudflare R2

---

## Step 1: GitHub Repository Setup

```bash
# Initialize repository
cd dekhun-tv
git init
git add .
git commit -m "Initial commit — Dekhun TV v1.0"

# Create private GitHub repo and push
gh repo create dekhun-tv --private
git remote add origin git@github.com:YOUR_ORG/dekhun-tv.git
git push -u origin main

# Protect main branch
gh api repos/YOUR_ORG/dekhun-tv/branches/main/protection \
  -X PUT -f required_pull_request_reviews='{"required_approving_review_count":1}'
```

---

## Step 2: Frontend Deployment (Vercel)

1. Go to [vercel.com](https://vercel.com) → Import Git Repository
2. Select the `dekhun-tv` repo
3. Configure:
   - **Framework Preset**: Next.js
   - **Root Directory**: `apps/frontend`
   - **Build Command**: `npm run build`
   - **Output Directory**: `.next`
4. Add environment variables:
   ```
   NEXT_PUBLIC_API_URL=https://api.dekhuntv.com/api
   NEXT_PUBLIC_SITE_URL=https://dekhuntv.com
   NEXT_PUBLIC_FIREBASE_API_KEY=...
   NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=...
   NEXT_PUBLIC_FIREBASE_PROJECT_ID=...
   NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=...
   NEXT_PUBLIC_FIREBASE_APP_ID=...
   NEXT_PUBLIC_FIREBASE_VAPID_KEY=...
   ```
5. Deploy

---

## Step 3: Backend Deployment (DigitalOcean)

### 3a. Create Droplet

- **Image**: Ubuntu 24.04 LTS
- **Plan**: 4 vCPU / 8GB RAM ($48/mo)
- **Region**: Singapore (closest to Bangladesh)
- **SSH Key**: Add your public key

### 3b. Initial Server Setup

```bash
ssh root@YOUR_DROPLET_IP

# Update system
apt update && apt upgrade -y

# Install Docker
curl -fsSL https://get.docker.com | sh
apt install -y docker-compose-plugin

# Create deploy user
adduser --disabled-password deploy
usermod -aG docker deploy

# Clone repository
su - deploy
git clone git@github.com:YOUR_ORG/dekhun-tv.git
cd dekhun-tv

# Create .env from template
cp .env.example .env
nano .env  # Fill in all production values
```

### 3c. Generate Secure Secrets

```bash
# JWT Secret (64 random characters)
openssl rand -base64 48

# MeiliSearch Master Key
openssl rand -base64 32

# PostgreSQL Password
openssl rand -base64 24
```

### 3d. Start Services

```bash
cd /home/deploy/dekhun-tv

# Build and start all containers
docker compose -f docker-compose.prod.yml up -d --build

# Run database migrations
docker compose -f docker-compose.prod.yml exec backend \
  npx prisma migrate deploy

# Verify health
curl http://localhost:4000/api/health
```

---

## Step 4: Cloudflare Configuration

### 4a. DNS Records

| Type | Name | Content | Proxy |
|------|------|---------|-------|
| A | dekhuntv.com | DROPLET_IP | ✅ Proxied |
| A | api.dekhuntv.com | DROPLET_IP | ✅ Proxied |
| CNAME | www | dekhuntv.com | ✅ Proxied |

### 4b. SSL/TLS

- Mode: **Full (strict)**
- Always Use HTTPS: ✅
- HSTS: Enable with 1 year max-age

### 4c. Firewall Rules

- Allow `/api/*` paths to backend
- Block direct IP access
- Rate limit: 100 req/min per IP on `/api/auth/*`

---

## Step 5: Cloudflare R2 Setup

1. Create bucket: `dekhun-tv-media`
2. Set CORS policy:
   ```json
   [
     {
       "AllowedOrigins": ["https://dekhuntv.com", "https://admin.dekhuntv.com"],
       "AllowedMethods": ["GET", "PUT"],
       "AllowedHeaders": ["*"],
       "MaxAgeSeconds": 86400
     }
   ]
   ```
3. Create R2 API token (Object Read & Write)
4. Update `.env` with R2 credentials

---

## Step 6: Firebase Configuration

1. Go to [Firebase Console](https://console.firebase.google.com)
2. Create project: `dekhun-tv`
3. Enable Cloud Messaging
4. Generate VAPID key pair
5. Download service account JSON
6. Base64 encode: `cat firebase-sa.json | base64 -w0`
7. Add to `.env` as `FIREBASE_SERVICE_ACCOUNT`

---

## Step 7: Monitoring

### UptimeRobot

- Monitor 1: `https://dekhuntv.com` (HTTP 200)
- Monitor 2: `https://api.dekhuntv.com/api/health` (keyword: "healthy")
- Alert: SMS + Email to admin

### Log Monitoring

```bash
# View backend logs
docker compose -f docker-compose.prod.yml logs -f backend

# View all container logs
docker compose -f docker-compose.prod.yml logs -f --tail=100
```

---

## Maintenance Commands

```bash
# Update to latest code
cd /home/deploy/dekhun-tv
git pull origin main
docker compose -f docker-compose.prod.yml up -d --build

# Run new migrations
docker compose -f docker-compose.prod.yml exec backend \
  npx prisma migrate deploy

# Restart services
docker compose -f docker-compose.prod.yml restart backend

# View database
docker compose -f docker-compose.prod.yml exec postgres \
  psql -U dekhun -d dekhuntv

# Backup database
docker compose -f docker-compose.prod.yml exec postgres \
  pg_dump -U dekhun dekhuntv > backup_$(date +%Y%m%d).sql

# Restore database
cat backup.sql | docker compose -f docker-compose.prod.yml exec -T postgres \
  psql -U dekhun -d dekhuntv
```

---

## Rollback Procedure

```bash
# Revert to previous version
git log --oneline -10  # Find commit hash
git checkout COMMIT_HASH
docker compose -f docker-compose.prod.yml up -d --build

# Or revert migration
docker compose -f docker-compose.prod.yml exec backend \
  npx prisma migrate resolve --rolled-back MIGRATION_NAME
```
