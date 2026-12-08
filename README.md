# LinkShelf

A mobile-first product catalogue for small businesses that sell through WhatsApp. Sellers create a catalogue link, add products and let customers send an individual or combined product enquiry through WhatsApp.

## Stack

- React + Vite frontend
- Node.js + Express API
- PostgreSQL database
- Prisma ORM
- JWT authentication with bcrypt password hashing
- Local product image uploads (move to S3-compatible object storage for production scale)
- WhatsApp Click-to-Chat

This project does **not** require Supabase or AppDeploy.

## Requirements

- Node.js 20 or newer
- Docker + Docker Compose (recommended for local PostgreSQL), or an existing PostgreSQL 14+ database

## Run locally

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create your environment file:

   ```bash
   cp .env.example .env
   ```

3. Set a strong `JWT_SECRET` in `.env`. Set the PostgreSQL connection string in `DATABASE_URL`.

4. Start PostgreSQL with Docker Compose. The compose file binds PostgreSQL to localhost only:

   ```bash
   POSTGRES_PASSWORD='a-long-unique-password' docker compose up -d postgres
   ```

   Make sure the password in `DATABASE_URL` matches `POSTGRES_PASSWORD`.

5. Generate Prisma Client and create the tables:

   ```bash
   npm run db:generate
   npm run db:push
   ```

6. Start the API and Vite development server:

   ```bash
   npm run dev
   ```

   - Frontend: http://localhost:5173
   - API health: http://localhost:4000/api/health

## Production build

```bash
npm run build
npm start
```

The Express server serves the built frontend from `dist/` as well as the API and uploaded images. Put Nginx or Caddy in front for HTTPS, compression, request limits and reverse proxying. Use a process manager such as systemd or PM2 to keep Node running.

## Contabo deployment notes

1. Install Node.js 20+, Docker Engine and Docker Compose on the VPS.
2. Copy the project to the server and create `.env` with a strong database password and JWT secret.
3. Keep PostgreSQL bound to `127.0.0.1`; do not expose port 5432 publicly.
4. Run `npm ci`, `npm run db:generate`, `npm run db:push`, and `npm run build`.
5. Start `npm start` behind Nginx/Caddy and configure HTTPS.
6. Back up PostgreSQL regularly and back up `server/uploads/`. For higher availability, move images to S3-compatible object storage.

## Security and production checklist

- Use HTTPS and a strong unique JWT secret.
- Keep `.env`, database credentials and uploads out of source control.
- Restrict CORS to the production domain (`CLIENT_ORIGIN`).
- Configure reverse-proxy rate limits for login/signup and upload endpoints.
- Add email verification, password reset and account deletion before public launch.
- Use a persistent object-storage service for images if deploying multiple app instances.
- Configure automated encrypted database backups and test restores.
- Consider moderation, abuse reporting and seller terms before opening registration publicly.

## Current MVP functionality

- Seller signup/login and authenticated dashboard
- One shop per account, with a public shareable slug
- Shop profile and WhatsApp number
- Product create/edit/delete, categories, price/contact-for-price and availability
- Product image upload
- Public searchable catalogue
- Single-item WhatsApp enquiry and multi-item enquiry list with quantities and subtotal

## Notes

The API uses JWT bearer tokens stored in browser local storage for this MVP. For a higher-security production deployment, migrate authentication to secure, HttpOnly cookies with CSRF protection. Product images are stored locally under `server/uploads/`; ensure that directory is persistent and included in backups.


## Netlify frontend + Contabo API deployment

The frontend can be hosted on Netlify, but the Express API and PostgreSQL database must be running on a public HTTPS server (for example, your Contabo VPS). Netlify does not host the PostgreSQL database.

### Netlify settings
- Build command: `npm run build`
- Publish directory: `dist`
- Environment variable: `VITE_API_URL=https://YOUR-API-DOMAIN/api`
- Base directory: blank if this folder is the repository root; otherwise `linkshelf`.

The included `netlify.toml` provides the React Router fallback. Set backend `CLIENT_ORIGIN` to your exact Netlify site URL. Keep both services on HTTPS. Product images are stored on the backend in `server/uploads/`, which must remain persistent and backed up.

### WhatsApp test
Once the frontend and API are deployed, create a seller account, set the WhatsApp number in international format without `+` or spaces (Nigeria example: `2348012345678`), add a product, and open the public catalogue on your phone. Test individual and multi-product enquiries. WhatsApp opens with a pre-filled message; the customer still presses Send.

## Temporary online testing (Netlify + Render + Neon)

For a low-cost test environment, keep the React frontend on Netlify, run the Express API on Render, and use a Neon PostgreSQL database. This is a test setup, not a production recommendation without persistent image storage and backups.

### 1. Create a Neon PostgreSQL database

- Create a project at https://console.neon.tech/.
- Copy the pooled PostgreSQL connection string from the Connect dialog.
- Keep the password private. Use the connection string as the Render `DATABASE_URL` value. The connection string should include `sslmode=require`.

### 2. Deploy the API on Render

- Open https://dashboard.render.com/ and choose New > Web Service.
- Connect the GitHub repository `benjamin6300/linkshelf` and branch `main`.
- Leave Root Directory blank.
- Runtime: Node.
- Build command: `npm install && npm run db:generate && npm run build`.
- Start command: `npm start`.
- Health check path: `/api/health`.
- Add environment variables:
  - `DATABASE_URL`: the Neon pooled connection string.
  - `JWT_SECRET`: a long random secret (Render can generate one).
  - `CLIENT_ORIGIN`: `https://linkshelf-yudw.netlify.app` (replace if the Netlify URL differs).
- Choose the Free instance for testing and deploy.

A `render.yaml` Blueprint is included with these settings. It still requires the `DATABASE_URL` and `CLIENT_ORIGIN` values.

### 3. Connect Netlify to the API

- In Netlify, open the LinkShelf site > Project configuration > Environment variables.
- Add `VITE_API_URL` with value `https://YOUR-RENDER-SERVICE.onrender.com/api` (replace with the actual Render service URL).
- Save and trigger a new deploy so Vite embeds the value in the frontend.

### 4. Test

- Open `https://YOUR-RENDER-SERVICE.onrender.com/api/health`. It should return JSON with `ok: true`.
- Open the Netlify site, register a test account, create a shop, add products and test the catalogue's WhatsApp enquiry links.

### Testing limitations

- Render free web services may sleep after inactivity and take time to wake up on the next request.
- The current API stores uploaded product images on the service's local filesystem. On a free ephemeral service, uploaded images can disappear after a restart or redeploy. This is acceptable only for temporary functional testing; use persistent object storage before production.
- Use test accounts and non-sensitive sample data. Do not put production customer data into this test environment.
