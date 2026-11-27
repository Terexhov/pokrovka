import 'dotenv/config';
import path from 'path';
import cookieParser from 'cookie-parser';
import express, { type ErrorRequestHandler } from 'express';
import adminRoutes from './routes/admin';
import publicRoutes from './routes/public';

const app = express();
const PORT = Number(process.env.PORT ?? 3000);
const ROOT = process.cwd();

app.set('trust proxy', 1);
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser(process.env.ADMIN_PASSWORD ?? 'dev-secret'));

app.use('/uploads', express.static(path.join(ROOT, 'uploads'), { maxAge: '7d' }));
app.use('/static', express.static(path.join(ROOT, 'public'), { maxAge: '1h' }));

app.use('/api/admin', adminRoutes);
app.use('/api', publicRoutes);
app.use('/api', (_req, res) => res.status(404).json({ error: 'not found' }));

const page = (file: string) => path.join(ROOT, file);

app.get('/', (_req, res) => res.sendFile(page('index.html')));
app.get('/admin', (_req, res) => res.sendFile(page('admin.html')));
app.get('/admin/metrics', (_req, res) => res.sendFile(page('admin-metrics.html')));

const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'internal error' });
};
app.use(errorHandler);

app.listen(PORT, () => console.log(`Listening on http://localhost:${PORT}`));
