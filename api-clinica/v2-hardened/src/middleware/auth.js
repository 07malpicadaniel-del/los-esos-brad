'use strict';

const jwt = require('jsonwebtoken');

const VALID_ROLES = new Set(['admin', 'medico', 'paciente']);

function createAuthMiddleware(jwtSecret) {
  return function requireAuth(req, res, next) {
    const authHeader = req.headers.authorization;
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Token JWT requerido' });
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return res.status(401).json({ error: 'Token JWT ausente' });
    }

    try {
      const payload = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] });
      const sub = Number(payload.sub);
      if (!Number.isInteger(sub) || sub <= 0 || !VALID_ROLES.has(payload.role)) {
        return res.status(401).json({ error: 'Claims JWT invalidos' });
      }
      req.user = {
        sub,
        role: payload.role,
        username: typeof payload.username === 'string' ? payload.username : undefined
      };
      return next();
    } catch (_err) {
      return res.status(401).json({ error: 'Token JWT invalido o expirado' });
    }
  };
}

module.exports = { createAuthMiddleware };
