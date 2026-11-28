'use strict';

const fs = require('node:fs');
const path = require('node:path');

const SQLI_PATTERN = /(\x27|%27)\s*(or|and)\b|union(\s|%20|\+)+select|--(\s|%20|$)|;\s*drop\b|\/\*.*\*\//i;

function createSecurityTelemetryMiddleware(options = {}) {
  const logFile =
    options.telemetryLogPath ||
    process.env.SECURITY_TELEMETRY_LOG ||
    path.resolve(__dirname, '../../logs/v2_security_events.jsonl');

  const burstWindowMs = Number(options.burstWindowMs || 60 * 1000);
  const burstThreshold = Number(options.burstThreshold || 3);
  const authFailuresByIp = new Map();

  function emitEvent(record) {
    try {
      fs.mkdirSync(path.dirname(logFile), { recursive: true });
      fs.appendFileSync(logFile, JSON.stringify(record) + '\n', 'utf8');
    } catch (_err) {
      // La telemetria no debe interrumpir la disponibilidad del endpoint clinico
    }
  }

  function recordAuthBurst(ip, nowMs) {
    const prev = authFailuresByIp.get(ip) || [];
    const recent = prev.filter((ts) => nowMs - ts <= burstWindowMs);
    recent.push(nowMs);
    authFailuresByIp.set(ip, recent);
    return recent.length;
  }

  return function securityTelemetry(req, res, next) {
    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
    const rawUrl = req.originalUrl || req.url || '/';
    let decodedUrl = rawUrl;
    try {
      decodedUrl = decodeURIComponent(rawUrl);
    } catch (_err) {
      decodedUrl = rawUrl;
    }

    const queryValues = Object.values(req.query || {})
      .filter((v) => typeof v === 'string')
      .join(' ');

    const bodyInspect =
      req.body && typeof req.body === 'object'
        ? Object.entries(req.body)
            .filter(([k, v]) => k !== 'password' && typeof v === 'string')
            .map(([, v]) => v)
            .join(' ')
        : '';

    const combinedPayload = `${decodedUrl} ${queryValues} ${bodyInspect}`;
    const hasSqliPattern = SQLI_PATTERN.test(combinedPayload);

    res.on('finish', () => {
      const nowIso = new Date().toISOString();
      const nowMs = Date.now();
      const status = res.statusCode;

      if (hasSqliPattern) {
        emitEvent({
          event_type: 'L7_SQLI_ATTEMPT',
          severity: 'HIGH',
          ip: clientIp,
          path: req.path || rawUrl,
          status,
          timestamp: nowIso,
          mitre_tactic: 'TA0001 / T1190 (Initial Access - SQL Injection Post-TLS)',
          control: 'v2-hardened-parameterized-query'
        });
      }

      if (status === 401 || status === 403) {
        const countInWindow = recordAuthBurst(clientIp, nowMs);
        const isIdorAttempt = status === 403 && (req.path || '').startsWith('/api/pacientes');
        const eventType = isIdorAttempt
          ? 'L7_IDOR_FORBIDDEN'
          : countInWindow >= burstThreshold
            ? 'L7_AUTH_ENUMERATION_BURST'
            : 'L7_UNAUTHORIZED_ACCESS';

        emitEvent({
          event_type: eventType,
          severity: isIdorAttempt || countInWindow >= burstThreshold ? 'HIGH' : 'MEDIUM',
          ip: clientIp,
          path: req.path || rawUrl,
          status,
          timestamp: nowIso,
          mitre_tactic: isIdorAttempt
            ? 'TA0009 / T1005 (Collection - IDOR Attempt Post-TLS)'
            : 'TA0006 / T1110 (Credential Access - Unauthorized Access Post-TLS)',
          attempts_in_window: countInWindow
        });
      }
    });

    return next();
  };
}

module.exports = { createSecurityTelemetryMiddleware, SQLI_PATTERN };
