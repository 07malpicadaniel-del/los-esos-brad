'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const jwt = require('../v2-hardened/node_modules/jsonwebtoken');

const { createApp: createV1App } = require('../v1-baseline/src/app');
const { createApp: createV2App } = require('../v2-hardened/src/app');

async function startServer(app) {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

async function stopServer(server, db) {
  await new Promise((resolve) => server.close(resolve));
  await db.close();
}

describe('Comparativa QA de seguridad: v1-baseline vs. v2-hardened (DB_MODE=sqlite)', () => {
  const JWT_SECRET = 'test-secret-clinica-lab-2026-strict-32chars';
  const telemetryTempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clinica-v2-telemetry-'));
  const telemetryLogPath = path.join(telemetryTempDir, 'v2_security_events.jsonl');
  let v1;
  let v2;

  before(async () => {
    const v1Instance = createV1App({ dbOptions: { mode: 'sqlite', sqlitePath: ':memory:' } });
    const v2Instance = createV2App({
      dbOptions: { mode: 'sqlite', sqlitePath: ':memory:' },
      jwtSecret: JWT_SECRET,
      jwtExpiresIn: '15m',
      rateLimitMax: 500,
      loginRateLimitMax: 100,
      telemetryLogPath
    });

    const v1Net = await startServer(v1Instance.app);
    const v2Net = await startServer(v2Instance.app);
    v1 = { ...v1Net, db: v1Instance.db };
    v2 = { ...v2Net, db: v2Instance.db };
  });

  after(async () => {
    await stopServer(v1.server, v1.db);
    await stopServer(v2.server, v2.db);
    fs.rmSync(telemetryTempDir, { recursive: true, force: true });
  });

  it('v1-baseline expone expedientes sin JWT ni control de propietario (brecha heredada)', async () => {
    const res = await fetch(`${v1.baseUrl}/api/pacientes/2`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.version, 'v1-baseline');
    assert.equal(body.data.id, 2);
    assert.equal(body.data.owner_user_id, 4);
  });

  it('v1-baseline sufre fuga de todos los registros ante entrada SQL especial en ?q=', async () => {
    const payload = encodeURIComponent("' OR '1'='1");
    const res = await fetch(`${v1.baseUrl}/api/pacientes?q=${payload}`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.count, 6);
  });

  it('v2-hardened rechaza con 401 Unauthorized solicitudes sin JWT o con JWT invalido', async () => {
    const noToken = await fetch(`${v2.baseUrl}/api/pacientes/1`);
    assert.equal(noToken.status, 401);

    const badToken = await fetch(`${v2.baseUrl}/api/pacientes/1`, {
      headers: { Authorization: 'Bearer token.invalido.firmado' }
    });
    assert.equal(badToken.status, 401);

    assert.equal(noToken.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(noToken.headers.get('x-powered-by'), null);
  });

  it('v2-hardened autentica con bcryptjs, emite JWT con sub/role y expiracion 15m (900s)', async () => {
    const badLogin = await fetch(`${v2.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'pac.garcia', password: 'WrongPassword123!' })
    });
    assert.equal(badLogin.status, 401);

    const okLogin = await fetch(`${v2.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'pac.garcia', password: 'PacienteLab2026!' })
    });
    assert.equal(okLogin.status, 200);
    const body = await okLogin.json();
    assert.equal(body.expiresIn, '15m');
    assert.equal(body.user.role, 'paciente');

    const decoded = jwt.verify(body.token, JWT_SECRET);
    assert.equal(decoded.sub, 3);
    assert.equal(decoded.role, 'paciente');
    assert.equal(decoded.exp - decoded.iat, 900);
  });

  it('v2-hardened aplica autorizacion por propietario (200 propio, 403 ajeno) y RBAC medico', async () => {
    const pacLogin = await fetch(`${v2.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'pac.garcia', password: 'PacienteLab2026!' })
    });
    const { token: pacToken } = await pacLogin.json();

    // Expediente propio (id=1 pertenece a owner_user_id=3)
    const ownRes = await fetch(`${v2.baseUrl}/api/pacientes/1`, {
      headers: { Authorization: `Bearer ${pacToken}` }
    });
    assert.equal(ownRes.status, 200);
    const ownBody = await ownRes.json();
    assert.equal(ownBody.data.owner_user_id, 3);

    // Expediente ajeno (id=2 pertenece a owner_user_id=4) -> 403 Forbidden
    const otherRes = await fetch(`${v2.baseUrl}/api/pacientes/2`, {
      headers: { Authorization: `Bearer ${pacToken}` }
    });
    assert.equal(otherRes.status, 403);

    // Listado de paciente solo retorna sus 2 expedientes (id 1 y 5)
    const listPac = await fetch(`${v2.baseUrl}/api/pacientes`, {
      headers: { Authorization: `Bearer ${pacToken}` }
    });
    assert.equal(listPac.status, 200);
    const listPacBody = await listPac.json();
    assert.equal(listPacBody.count, 2);
    assert.ok(listPacBody.data.every((row) => row.owner_user_id === 3));

    // Rol medico puede consultar expedientes clinicos autorizados
    const medLogin = await fetch(`${v2.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'dra.martinez', password: 'MedicoLab2026!' })
    });
    const { token: medToken } = await medLogin.json();
    const medRes = await fetch(`${v2.baseUrl}/api/pacientes/2`, {
      headers: { Authorization: `Bearer ${medToken}` }
    });
    assert.equal(medRes.status, 200);
  });

  it('v2-hardened trata cadenas SQL especiales literalmente (consultas parametrizadas) y valida :id', async () => {
    const login = await fetch(`${v2.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'pac.garcia', password: 'PacienteLab2026!' })
    });
    const { token } = await login.json();

    const payloads = ["' OR '1'='1", "' OR '1'='1 --", "'; DROP TABLE Pacientes; --"];
    for (const raw of payloads) {
      const res = await fetch(`${v2.baseUrl}/api/pacientes?q=${encodeURIComponent(raw)}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.equal(body.count, 0);
    }

    // Confirmar que la tabla sigue integra tras los payloads
    const verifyRes = await fetch(`${v2.baseUrl}/api/pacientes/1`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(verifyRes.status, 200);

    // ID no numerico -> 400 Bad Request
    const badId = await fetch(`${v2.baseUrl}/api/pacientes/1;DROP`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(badId.status, 400);
  });

  it('v2-hardened emite telemetria L7 post-TLS en v2_security_events.jsonl ante SQLi e intentos IDOR 403', () => {
    assert.ok(fs.existsSync(telemetryLogPath), 'Debe crearse v2_security_events.jsonl');
    const lines = fs
      .readFileSync(telemetryLogPath, 'utf8')
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)
      .map((l) => JSON.parse(l));

    const sqliEvents = lines.filter((e) => e.event_type === 'L7_SQLI_ATTEMPT');
    const idorEvents = lines.filter((e) => e.event_type === 'L7_IDOR_FORBIDDEN' && e.status === 403);

    assert.ok(sqliEvents.length >= 1, 'Debe registrar al menos un evento L7_SQLI_ATTEMPT');
    assert.ok(idorEvents.length >= 1, 'Debe registrar al menos un evento L7_IDOR_FORBIDDEN (403)');

    for (const ev of [...sqliEvents, ...idorEvents]) {
      assert.equal(ev.severity, 'HIGH');
      assert.ok(typeof ev.ip === 'string' && ev.ip.length > 0);
      assert.ok(typeof ev.path === 'string' && ev.path.startsWith('/api/'));
      assert.ok(typeof ev.timestamp === 'string' && ev.timestamp.includes('T'));
      assert.ok(typeof ev.mitre_tactic === 'string' && ev.mitre_tactic.includes('T'));
    }
  });

  it('clinica_api_tests.json es un JSON valido de Postman v2.1 con pruebas pm.test', () => {
    const postmanPath = path.resolve(__dirname, '../postman/clinica_api_tests.json');
    const parsed = JSON.parse(fs.readFileSync(postmanPath, 'utf8'));
    assert.equal(parsed.info.schema, 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json');
    assert.equal(parsed.item.length, 2);
    const serialized = JSON.stringify(parsed);
    assert.ok(serialized.includes('pm.test'));
    assert.ok(serialized.includes('jwtToken'));
  });
});
