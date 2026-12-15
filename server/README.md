# FinTrack API

Copy `.env.example` to `.env` and configure PostgreSQL. From this directory:

```sh
npm install
npx prisma generate --config prisma7.config.ts
npx prisma migrate deploy --config prisma7.config.ts
npm run dev
```

Start the frontend with `npm run dev` in `../client`. Vite proxies `/api` to port 3000. Open `http://localhost:5173`.

## Authentication

- `POST /api/auth/register`: `{ firstName, lastName, email, password }`; creates a user and signs in.
- `POST /api/auth/login`: `{ email, password }`; signs in and replaces the browser's existing session.
- `GET /api/auth/me`: returns the signed-in user, or 401.
- `POST /api/auth/logout`: revokes the current session and clears the cookie; returns 204.

Sessions last seven days and persist in PostgreSQL. Only SHA-256 token hashes are stored. Cookies use HttpOnly and SameSite=Strict, with Secure and the __Host- prefix in production. Passwords are hashed with bcrypt. Use `requireAuth` on future protected routes and read the authenticated user from `res.locals.user`; scope database queries to that user's ID.

Set `CLIENT_ORIGIN` to the exact frontend origin. Production requires HTTPS, `NODE_ENV=production`, and a reverse proxy serving `/api` on the frontend origin. Mutation requests reject untrusted browser origins. Authentication responses disable caching. Login and registration share a limit of 20 attempts per IP per 15 minutes; this limiter is in memory per process. A deployment with multiple processes should use a shared limiter. Expired session rows are rejected immediately; periodically delete rows whose `expires_at` is in the past for storage upkeep.

## Verification

```sh
npm run typecheck
npm test
```

The integration tests require the configured PostgreSQL database with migrations applied. They create a uniquely named test user, exercise real HTTP requests and database sessions, then delete that user and its sessions. Prefer a dedicated test database by setting `DATABASE_URL` before running tests. Tests compile into the ignored `.test-build` directory.
