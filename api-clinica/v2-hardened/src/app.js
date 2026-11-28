'use strict';

const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { createDatabase } = require('./db');
const { createAuthMiddleware } = require('./middleware/auth');
const { createSecurityTelemetryMiddleware } = require('./middleware/securityTelemetry');

const DEFAULT_DEV_SECRET = 'clinica-lab-jwt-secret-local-only-2026-change-in-vm';

function parsePositiveIntId(raw) {
  if (typeof raw !== 'string' || !/^[1-9][0-9]{0,9}$/.test(raw)) {
    return null;
  }
  const value = Number(raw);
  return Number.isSafeInteger(value) ? value : null;
}

function createApp(options = {}) {
  const db = options.db || createDatabase(options.dbOptions);
  const jwtSecret = options.jwtSecret || process.env.JWT_SECRET || DEFAULT_DEV_SECRET;
  const jwtExpiresIn = options.jwtExpiresIn || process.env.JWT_EXPIRES_IN || '15m';

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(express.json({ limit: '16kb' }));
  app.use(
    createSecurityTelemetryMiddleware({
      telemetryLogPath: options.telemetryLogPath
    })
  );

  const generalLimiter = rateLimit({
    windowMs: Number(options.rateLimitWindowMs || process.env.RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000),
    max: Number(options.rateLimitMax || process.env.RATE_LIMIT_MAX || 100),
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Demasiadas solicitudes, intente nuevamente mas tarde' }
  });

  const loginLimiter = rateLimit({
    windowMs: Number(options.rateLimitWindowMs || process.env.RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000),
    max: Number(options.loginRateLimitMax || process.env.LOGIN_RATE_LIMIT_MAX || 20),
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Demasiados intentos de autenticacion' }
  });

  const requireAuth = createAuthMiddleware(jwtSecret);

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', version: 'v2-hardened', dbMode: db.mode });
  });

  app.use('/api', generalLimiter);

  app.post('/api/auth/login', loginLimiter, async (req, res) => {
    try {
      const { username, password } = req.body || {};
      if (
        typeof username !== 'string' ||
        typeof password !== 'string' ||
        username.trim().length < 3 ||
        username.trim().length > 64 ||
        password.length < 8 ||
        password.length > 128
      ) {
        return res.status(400).json({ error: 'Credenciales con formato invalido' });
      }

      const user = await db.findUserByUsername(username.trim());
      if (!user) {
        return res.status(401).json({ error: 'Credenciales invalidas' });
      }

      const passwordOk = await bcrypt.compare(password, user.password_hash);
      if (!passwordOk) {
        return res.status(401).json({ error: 'Credenciales invalidas' });
      }

      const token = jwt.sign(
        { sub: user.id, role: user.role, username: user.username },
        jwtSecret,
        { algorithm: 'HS256', expiresIn: jwtExpiresIn }
      );

      return res.json({
        token,
        tokenType: 'Bearer',
        expiresIn: jwtExpiresIn,
        user: { id: user.id, username: user.username, role: user.role }
      });
    } catch (_err) {
      return res.status(500).json({ error: 'Error interno de autenticacion' });
    }
  });

  app.get('/api/pacientes', requireAuth, async (req, res) => {
    try {
      let search = '';
      if (req.query.q !== undefined) {
        if (typeof req.query.q !== 'string' || req.query.q.length > 100) {
          return res.status(400).json({ error: 'Parametro de busqueda invalido (max 100 caracteres)' });
        }
        search = req.query.q.trim();
      }

      const ownerUserId = req.user.role === 'paciente' ? req.user.sub : null;
      const rows = await db.listPacientes({ search, ownerUserId });
      return res.json({ version: 'v2-hardened', count: rows.length, data: rows });
    } catch (_err) {
      return res.status(500).json({ error: 'Error interno consultando expedientes' });
    }
  });

  app.get('/api/pacientes/:id', requireAuth, async (req, res) => {
    try {
      const id = parsePositiveIntId(req.params.id);
      if (id === null) {
        return res.status(400).json({ error: 'Identificador de expediente invalido' });
      }

      const paciente = await db.getPacienteById(id);
      if (!paciente) {
        return res.status(404).json({ error: 'Expediente no encontrado' });
      }

      const isPrivileged = req.user.role === 'admin' || req.user.role === 'medico';
      const isOwner = Number(paciente.owner_user_id) === req.user.sub;

      if (!isPrivileged && !isOwner) {
        return res.status(403).json({ error: 'Acceso denegado: el expediente pertenece a otro titular' });
      }

      return res.json({ version: 'v2-hardened', data: paciente });
    } catch (_err) {
      return res.status(500).json({ error: 'Error interno consultando expediente' });
    }
  });

  return { app, db };
}

module.exports = { createApp };
