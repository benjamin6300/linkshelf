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
