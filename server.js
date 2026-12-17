require('dotenv').config();

const express = require('express');
const session = require('express-session');
const connectPgSimple = require('connect-pg-simple');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');

const requiredEnvironment = ['DATABASE_URL', 'ADMIN_EMAIL', 'ADMIN_PASSWORD', 'SESSION_SECRET'];
const missingEnvironment = requiredEnvironment.filter(name => !process.env[name]);
if (missingEnvironment.length) {
  throw new Error('Missing required environment variables: ' + missingEnvironment.join(', '));
}
if (process.env.SESSION_SECRET.length < 32) {
  throw new Error('SESSION_SECRET must contain at least 32 characters.');
}

const app = express();
const { pool } = require('./models/database');
const PgSessionStore = connectPgSimple(session);
const authRoutes = require('./routes/auth-routes');
const dataRoutes = require('./routes/data-routes');
const driverRoutes = require('./routes/driver-routes');
const adminDriverRoutes = require('./routes/admin-driver-routes');
const healthRoutes = require('./routes/health-routes');
const pageRoutes = require('./routes/page-routes');
const { refreshSessionCookie } = require('./middleware/refresh-session-cookie');
const authModel = require('./models/auth-model');
const port = Number(process.env.PORT || 3000);
const cookieSecure = process.env.COOKIE_SECURE === 'true';
const apiRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 600,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Trop de requêtes. Réessayez plus tard.' }
});
const loginRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Trop de tentatives de connexion. Réessayez plus tard.' }
});

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet({
  contentSecurityPolicy: {
    useDefaults: true,
    directives: {
      scriptSrc: ["'self'", "'unsafe-inline'"],
      scriptSrcAttr: ["'unsafe-inline'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      styleSrcAttr: ["'unsafe-inline'"],
      upgradeInsecureRequests: null
    }
  }
}));
app.use(express.json({ limit: '10mb' }));
app.use(session({
  name: 'fleet.sid',
  secret: process.env.SESSION_SECRET,
  store: new PgSessionStore({ pool, tableName: 'app_sessions', pruneSessionInterval: 15 * 60 }),
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: { httpOnly: true, sameSite: 'strict', secure: cookieSecure, maxAge: 8 * 60 * 60 * 1000 }
}));
app.use(refreshSessionCookie);

app.use('/', pageRoutes);
app.use('/api', apiRateLimit);
app.use('/api/auth/login', loginRateLimit);
app.use('/api/auth', authRoutes);
app.use('/api/health', healthRoutes);
app.use('/api/data', dataRoutes);
app.use('/api/driver', driverRoutes);
app.use('/api/admin', adminDriverRoutes);

app.use((req, res) => res.status(404).json({ error: 'Ressource introuvable.' }));
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.code === '23505') return res.status(409).json({ error: 'Un enregistrement avec cette valeur existe déjà.' });
  if (error.code === '23503') return res.status(400).json({ error: 'Une référence liée est invalide.' });
  if (error.code && error.code.startsWith('22')) return res.status(400).json({ error: 'Une valeur fournie est invalide.' });
  if (error.status) return res.status(error.status).json({ error: error.message });
  console.error('Request failed:', error.message);
  res.status(500).json({ error: 'Erreur interne du serveur.' });
});

async function start() {
  await pool.query('SELECT 1');
  await authModel.ensureBootstrapAdmin();
  app.listen(port, '127.0.0.1', () => {
    console.log('Fleet app listening at http://127.0.0.1:' + port);
  });
}

if (require.main === module) {
  start().catch(error => {
    console.error('Could not start the app:', error.message);
    process.exitCode = 1;
  });
}

module.exports = { app, start };
