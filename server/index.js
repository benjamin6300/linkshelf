import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const app = express();
const PORT = Number(process.env.PORT || 4000);
const JWT_SECRET = process.env.JWT_SECRET;
if (!process.env.DATABASE_URL || !JWT_SECRET) console.warn('DATABASE_URL and JWT_SECRET must be set in server environment.');
const allowedOrigins = (process.env.CLIENT_ORIGIN || '').split(',').map(value => value.trim()).filter(Boolean);
app.use(cors({ origin: allowedOrigins.length ? allowedOrigins : true }));
app.use(express.json({ limit: '2mb' }));
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadDir = path.join(__dirname, 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });
app.use('/uploads', express.static(uploadDir, { maxAge: '7d' }));
const storage = multer.diskStorage({ destination: uploadDir, filename: (_req, file, cb) => cb(null, `${Date.now()}-${Math.random().toString(36).slice(2)}${path.extname(file.originalname).toLowerCase()}`) });
const upload = multer({ storage, limits: { fileSize: 6 * 1024 * 1024 }, fileFilter: (_req, file, cb) => cb(null, /^image\/(jpeg|png|webp|gif)$/.test(file.mimetype)) });

function tokenFor(user) { return jwt.sign({ sub: user.id, email: user.email }, JWT_SECRET, { expiresIn: '14d' }); }
function auth(req, res, next) {
  const value = req.headers.authorization || '';
  try { const token = value.startsWith('Bearer ') ? value.slice(7) : ''; if (!token) throw new Error(); req.user = jwt.verify(token, JWT_SECRET); next(); }
  catch { res.status(401).json({ error: 'Please log in to continue.' }); }
}
const publicUser = u => ({ id: u.id, email: u.email, user_metadata: { full_name: u.fullName } });
app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'LinkShelf API' }));
app.post('/api/auth/signup', async (req, res) => {
  try {
    const { email, password, full_name } = req.body || {};
    if (!email || !/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
    if (!password || password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    if (!full_name?.trim()) return res.status(400).json({ error: 'Enter your name.' });
    const exists = await prisma.user.findUnique({ where: { email: email.toLowerCase().trim() } });
    if (exists) return res.status(409).json({ error: 'An account with this email already exists.' });
    const user = await prisma.user.create({ data: { email: email.toLowerCase().trim(), fullName: full_name.trim(), passwordHash: await bcrypt.hash(password, 12) } });
    res.status(201).json({ user: publicUser(user), token: tokenFor(user) });
  } catch (e) { console.error(e); res.status(500).json({ error: 'Could not create account.' }); }
});
app.post('/api/auth/login', async (req, res) => {
  try { const user = await prisma.user.findUnique({ where: { email: String(req.body.email || '').toLowerCase().trim() } }); if (!user || !await bcrypt.compare(req.body.password || '', user.passwordHash)) return res.status(401).json({ error: 'Email or password is incorrect.' }); res.json({ user: publicUser(user), token: tokenFor(user) }); }
  catch (e) { console.error(e); res.status(500).json({ error: 'Could not log in.' }); }
});
app.get('/api/auth/me', auth, async (req, res) => { const user = await prisma.user.findUnique({ where: { id: req.user.sub } }); if (!user) return res.status(401).json({ error: 'Account not found.' }); res.json({ user: publicUser(user) }); });
app.post('/api/uploads', auth, upload.single('file'), (req, res) => { if (!req.file) return res.status(400).json({ error: 'Choose an image under 6MB (JPG, PNG, WEBP or GIF).' }); res.status(201).json({ path: req.file.filename, publicUrl: `/uploads/${req.file.filename}` }); });

// Small REST layer used by the existing client; all private reads and writes are owner-scoped.
app.get('/api/shops/by-slug/:slug', async (req, res) => { const shop = await prisma.shop.findUnique({ where: { slug: req.params.slug } }); if (!shop) return res.status(404).json({ error: 'Catalogue not found.' }); res.json(shopOut(shop)); });
app.get('/api/shops/mine', auth, async (req, res) => { const shop = await prisma.shop.findUnique({ where: { ownerId: req.user.sub } }); res.json(shop ? shopOut(shop) : null); });
app.put('/api/shops/mine', auth, async (req, res) => {
  try { const { business_name, slug, description, whatsapp, location } = req.body; if (!business_name?.trim() || !whatsapp?.trim()) return res.status(400).json({ error: 'Business name and WhatsApp number are required.' }); const safeSlug = String(slug || business_name).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'my-store'; if (safeSlug.length < 3 || safeSlug.length > 48 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(safeSlug)) return res.status(400).json({ error: 'Catalogue link must be 3–48 characters using lowercase letters, numbers and hyphens.' }); const collision = await prisma.shop.findFirst({ where: { slug: safeSlug, ownerId: { not: req.user.sub } } }); if (collision) return res.status(409).json({ error: 'That catalogue link is already in use. Change your business name slightly.' }); const shop = await prisma.shop.upsert({ where: { ownerId: req.user.sub }, create: { ownerId: req.user.sub, businessName: business_name.trim(), slug: safeSlug, description, whatsapp, location }, update: { businessName: business_name.trim(), slug: safeSlug, description, whatsapp, location } }); res.json(shopOut(shop)); }
  catch (e) { if (e.code === 'P2002') return res.status(409).json({ error: 'That catalogue link is already taken. Please choose another.' }); console.error(e); res.status(500).json({ error: 'Could not save shop details.' }); }
});
function shopOut(s) { return { id: s.id, owner_id: s.ownerId, business_name: s.businessName, slug: s.slug, description: s.description, whatsapp: s.whatsapp, location: s.location, created_at: s.createdAt, updated_at: s.updatedAt }; }
function productOut(p) { return { id: p.id, owner_id: p.ownerId, name: p.name, description: p.description, category: p.category, price: p.price === null ? null : Number(p.price), price_type: p.priceType, image_url: p.imageUrl, is_available: p.isAvailable, created_at: p.createdAt, updated_at: p.updatedAt }; }
app.get('/api/categories/mine', auth, async (req, res) => { const rows = await prisma.category.findMany({ where: { ownerId: req.user.sub }, orderBy: { name: 'asc' } }); res.json(rows.map(c => ({ id: c.id, name: c.name, owner_id: c.ownerId, created_at: c.createdAt }))); });
app.post('/api/categories', auth, async (req, res) => { try { const name = String(req.body?.name || '').trim(); if (!name || name.length > 40) return res.status(400).json({ error: 'Category name must be between 1 and 40 characters.' }); const row = await prisma.category.create({ data: { ownerId: req.user.sub, name } }); res.status(201).json({ id: row.id, name: row.name, owner_id: row.ownerId, created_at: row.createdAt }); } catch (e) { if (e.code === 'P2002') return res.status(409).json({ error: 'You already have a category with that name.' }); console.error(e); res.status(400).json({ error: 'Could not create category.' }); } });
app.delete('/api/categories/:id', auth, async (req, res) => { const row = await prisma.category.findFirst({ where: { id: req.params.id, ownerId: req.user.sub } }); if (!row) return res.status(404).json({ error: 'Category not found.' }); const linked = await prisma.product.count({ where: { ownerId: req.user.sub, category: row.name } }); if (linked) return res.status(409).json({ error: `This category is used by ${linked} product(s). Reassign those products before deleting it.` }); await prisma.category.delete({ where: { id: row.id } }); res.json({ ok: true }); });
app.get('/api/products/mine', auth, async (req, res) => { const products = await prisma.product.findMany({ where: { ownerId: req.user.sub }, orderBy: { createdAt: 'desc' } }); res.json(products.map(productOut)); });
app.get('/api/products/shop/:ownerId', async (req, res) => { const products = await prisma.product.findMany({ where: { ownerId: req.params.ownerId, isAvailable: true }, orderBy: { createdAt: 'desc' } }); res.json(products.map(productOut)); });
app.post('/api/products', auth, async (req, res) => { try { const p = await prisma.product.create({ data: productIn(req.body, req.user.sub) }); res.status(201).json(productOut(p)); } catch (e) { console.error(e); res.status(400).json({ error: 'Could not save product. Check the product details.' }); } });
app.put('/api/products/:id', auth, async (req, res) => { try { const found = await prisma.product.findFirst({ where: { id: req.params.id, ownerId: req.user.sub } }); if (!found) return res.status(404).json({ error: 'Product not found.' }); const p = await prisma.product.update({ where: { id: found.id }, data: productIn(req.body, req.user.sub) }); res.json(productOut(p)); } catch (e) { console.error(e); res.status(400).json({ error: 'Could not update product.' }); } });
app.delete('/api/products/:id', auth, async (req, res) => { const found = await prisma.product.findFirst({ where: { id: req.params.id, ownerId: req.user.sub } }); if (!found) return res.status(404).json({ error: 'Product not found.' }); await prisma.product.delete({ where: { id: found.id } }); res.json({ ok: true }); });
function productIn(b, ownerId) { return { ownerId, name: String(b.name || '').trim(), description: b.description || null, category: b.category || null, price: b.price === '' || b.price === null || b.price === undefined ? null : Number(b.price), priceType: b.price_type === 'contact' ? 'contact' : 'fixed', imageUrl: b.image_url || null, isAvailable: Boolean(b.is_available) }; }
app.use((err, _req, res, _next) => { console.error(err); res.status(400).json({ error: err.message || 'Request failed.' }); });
const clientDist = path.resolve(__dirname, '../dist');
if (fs.existsSync(clientDist)) { app.use(express.static(clientDist)); app.get('*', (_req, res) => res.sendFile(path.join(clientDist, 'index.html'))); }
app.listen(PORT, () => console.log(`LinkShelf API listening on ${PORT}`));
