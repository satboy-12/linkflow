# LINKFLOW — LinkedIn Automation & Content Management Platform

LINKFLOW is a full-stack web application for managing LinkedIn personal profiles and authorized organization pages from a single editorial dashboard.

## Architecture

- **Frontend (`frontend/`)**: React 19, TypeScript, Tailwind CSS v4, React Router, Recharts, Lucide Icons.
- **Backend (`backend/`)**: Node.js, Express, TypeScript, Zod validation, Multer media uploads, Helmet, Rate Limiting, AES-256-GCM token encryption.
- **Database**: PostgreSQL (`DATABASE_URL`) for production / Supabase, with built-in persistent SQLite (`node:sqlite`) for zero-config local development.
- **Background Scheduler**: Persistent `scheduled_jobs` queue with in-process poller and standalone worker (`npm run worker`).

## Quick Start (Local Development)

1. **Copy environment file**:
   ```bash
   cp .env.example .env
   ```
   *(Optional)* Add `LINKEDIN_CLIENT_ID` and `LINKEDIN_CLIENT_SECRET` from the [LinkedIn Developer Portal](https://www.linkedin.com/developers/apps) to enable live OAuth 2.0 & publishing.

2. **Install dependencies**:
   ```bash
   npm --prefix backend install
   npm --prefix frontend install
   ```

3. **Run Backend & Frontend**:
   ```bash
   npm run dev:backend
   npm run dev:frontend
   ```
   - Frontend: `http://localhost:5173`
   - Backend API: `http://localhost:4000`

4. **Run Tests & Production Builds**:
   ```bash
   npm run test:backend
   npm run build:backend
   npm run build:frontend
   ```

## Production Deployment

- **Frontend**: Deploy `frontend/` to Vercel (set `VITE_API_URL` or proxy `/api` to your backend).
- **Backend & Worker**: Deploy `backend/` to Railway, Render, Fly.io, or Cloud Run. Set `DATABASE_URL` (PostgreSQL / Supabase), `JWT_SECRET`, `ENCRYPTION_KEY` (64-char hex), and `LINKEDIN_*` variables. Run `npm start` for the API and `npm run worker` for the dedicated scheduler worker.
