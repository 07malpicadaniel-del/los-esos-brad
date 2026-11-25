'use strict';

const sql = require('mssql');

const SEED_USUARIOS = [
  [1, 'admin.clinica', '$2a$10$fXWzDf1rpLLYnCX87KJd3O4veRB4HmjFn4a4cJ.arIZSkDZQemNTW', 'admin', 'Admin Clinica Lab'],
  [2, 'dra.martinez', '$2a$10$qKaevNp37mh/xIK4akXRAuIJt2i7d1G81m5tj7HJhhqKymIucXMAC', 'medico', 'Dra. Sofia Martinez (Ficticia)'],
  [3, 'pac.garcia', '$2a$10$ByPeZ4nZ7.aBd4SCaEoKJ.A0yDLSf06Ek3MmwLh.Sy9L5uYyAquce', 'paciente', 'Carlos Garcia Demo'],
  [4, 'pac.lopez', '$2a$10$VoD8Y29Q3O4GL4d0Y0HhXO0TDJJbUfm4H5gwLyvKnEDtw8TOMm.Gi', 'paciente', 'Elena Lopez Demo'],
  [5, 'pac.hernandez', '$2a$10$AlAPR598ErbnDWbA9EZ3cee2Dv.TE6JbJZX8iR3Tt5QeXuJ4ReGH6', 'paciente', 'Mateo Hernandez Demo'],
  [6, 'pac.ramirez', '$2a$10$khQSNREKN7jaJgMOdtmp1O.j3pr7w.u0kG.UuMtGi.0NhqMXNQBAa', 'paciente', 'Valeria Ramirez Demo']
];

const SEED_PACIENTES = [
  [1, 3, 'EXP-2026-0001', 'Carlos Garcia Demo', '1988-04-12', 'Hipertension arterial estadio 1 (ficticio)', 'Losartan 50 mg cada 24 h y control mensual', '555-0101'],
  [2, 4, 'EXP-2026-0002', 'Elena Lopez Demo', '1992-09-25', 'Rinitis alergica estacional (ficticio)', 'Loratadina 10 mg cada 24 h por 14 dias', '555-0102'],
  [3, 5, 'EXP-2026-0003', 'Mateo Hernandez Demo', '1979-11-03', 'Diabetes mellitus tipo 2 controlada (ficticio)', 'Metformina 850 mg con alimentos y dieta', '555-0103'],
  [4, 6, 'EXP-2026-0004', 'Valeria Ramirez Demo', '1995-02-18', 'Migrana episodica sin aura (ficticio)', 'Sumatriptan 50 mg en crisis y diario clinico', '555-0104'],
  [5, 3, 'EXP-2026-0005', 'Carlos Garcia Demo', '1988-04-12', 'Seguimiento lipidico preventivo (ficticio)', 'Atorvastatina 20 mg nocturna y ejercicio', '555-0101'],
  [6, 4, 'EXP-2026-0006', 'Elena Lopez Demo', '1992-09-25', 'Revision odontologica preventiva (ficticio)', 'Profilaxis semestral y enjuague con fluor', '555-0102']
];

function createSqliteAdapter(sqlitePath) {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(sqlitePath || ':memory:');

  db.exec(`
    CREATE TABLE IF NOT EXISTS Usuarios (
      id INTEGER PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin', 'medico', 'paciente')),
      nombre_completo TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS Pacientes (
      id INTEGER PRIMARY KEY,
      owner_user_id INTEGER NOT NULL REFERENCES Usuarios(id),
      codigo_expediente TEXT NOT NULL UNIQUE,
      nombre_paciente TEXT NOT NULL,
      fecha_nacimiento TEXT NOT NULL,
      diagnostico TEXT NOT NULL,
      tratamiento TEXT NOT NULL,
      telefono_contacto TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const count = db.prepare('SELECT COUNT(*) AS total FROM Pacientes').get().total;
  if (count === 0) {
    const insUser = db.prepare(
      'INSERT INTO Usuarios (id, username, password_hash, role, nombre_completo) VALUES (?, ?, ?, ?, ?)'
    );
    for (const row of SEED_USUARIOS) insUser.run(...row);

    const insPac = db.prepare(
      'INSERT INTO Pacientes (id, owner_user_id, codigo_expediente, nombre_paciente, fecha_nacimiento, diagnostico, tratamiento, telefono_contacto) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    for (const row of SEED_PACIENTES) insPac.run(...row);
  }

  return {
    mode: 'sqlite',
    async findUserByUsername(username) {
      return (
        db
          .prepare('SELECT id, username, password_hash, role, nombre_completo FROM Usuarios WHERE username = ?')
          .get(username) || null
      );
    },
    async listPacientes({ search = '', ownerUserId = null } = {}) {
      const hasSearch = Boolean(search && search.length > 0);
      const pattern = `%${search}%`;

      if (ownerUserId !== null && hasSearch) {
        return db
          .prepare(
            `SELECT id, owner_user_id, codigo_expediente, nombre_paciente, fecha_nacimiento, diagnostico, tratamiento, telefono_contacto
             FROM Pacientes
             WHERE owner_user_id = ? AND (nombre_paciente LIKE ? OR diagnostico LIKE ?)
             ORDER BY id ASC`
          )
          .all(ownerUserId, pattern, pattern);
      }

      if (ownerUserId !== null) {
        return db
          .prepare(
            `SELECT id, owner_user_id, codigo_expediente, nombre_paciente, fecha_nacimiento, diagnostico, tratamiento, telefono_contacto
             FROM Pacientes
             WHERE owner_user_id = ?
             ORDER BY id ASC`
          )
          .all(ownerUserId);
      }

      if (hasSearch) {
        return db
          .prepare(
            `SELECT id, owner_user_id, codigo_expediente, nombre_paciente, fecha_nacimiento, diagnostico, tratamiento, telefono_contacto
             FROM Pacientes
             WHERE nombre_paciente LIKE ? OR diagnostico LIKE ?
             ORDER BY id ASC`
          )
          .all(pattern, pattern);
      }

      return db
        .prepare(
          `SELECT id, owner_user_id, codigo_expediente, nombre_paciente, fecha_nacimiento, diagnostico, tratamiento, telefono_contacto
           FROM Pacientes
           ORDER BY id ASC`
        )
        .all();
    },
    async getPacienteById(id) {
      return (
        db
          .prepare(
            `SELECT id, owner_user_id, codigo_expediente, nombre_paciente, fecha_nacimiento, diagnostico, tratamiento, telefono_contacto
             FROM Pacientes
             WHERE id = ?`
          )
          .get(id) || null
      );
    },
    async close() {
      db.close();
    }
  };
}

function createMssqlAdapter(env = process.env) {
  const config = {
    server: env.DB_SERVER || '127.0.0.1',
    port: Number(env.DB_PORT || 1433),
    database: env.DB_NAME || 'ClinicaDB',
    user: env.DB_USER || 'sa',
    password: env.DB_PASSWORD || '',
    options: {
      encrypt: String(env.DB_ENCRYPT || 'false') === 'true',
      trustServerCertificate: String(env.DB_TRUST_SERVER_CERT || 'true') === 'true'
    }
  };

  let poolPromise = null;
  const getPool = () => {
    if (!poolPromise) {
      poolPromise = sql.connect(config);
    }
    return poolPromise;
  };

  return {
    mode: 'mssql',
    async findUserByUsername(username) {
      const pool = await getPool();
      const res = await pool
        .request()
        .input('username', sql.NVarChar(64), username)
        .query('SELECT id, username, password_hash, role, nombre_completo FROM dbo.Usuarios WHERE username = @username');
      return res.recordset[0] || null;
    },
    async listPacientes({ search = '', ownerUserId = null } = {}) {
      const pool = await getPool();
      const request = pool.request();
      const conditions = [];

      if (ownerUserId !== null) {
        request.input('ownerUserId', sql.Int, ownerUserId);
        conditions.push('owner_user_id = @ownerUserId');
      }

      if (search && search.length > 0) {
        request.input('search', sql.NVarChar(128), `%${search}%`);
        conditions.push('(nombre_paciente LIKE @search OR diagnostico LIKE @search)');
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
      const res = await request.query(
        `SELECT id, owner_user_id, codigo_expediente, nombre_paciente, fecha_nacimiento, diagnostico, tratamiento, telefono_contacto
         FROM dbo.Pacientes
         ${whereClause}
         ORDER BY id ASC`
      );
      return res.recordset;
    },
    async getPacienteById(id) {
      const pool = await getPool();
      const res = await pool
        .request()
        .input('id', sql.Int, id)
        .query(
          `SELECT id, owner_user_id, codigo_expediente, nombre_paciente, fecha_nacimiento, diagnostico, tratamiento, telefono_contacto
           FROM dbo.Pacientes
           WHERE id = @id`
        );
      return res.recordset[0] || null;
    },
    async close() {
      if (poolPromise) {
        const pool = await poolPromise;
        await pool.close();
        poolPromise = null;
      }
    }
  };
}

function createDatabase(options = {}) {
  const mode = (options.mode || process.env.DB_MODE || 'mssql').toLowerCase();
  if (mode === 'sqlite') {
    return createSqliteAdapter(options.sqlitePath || process.env.SQLITE_PATH || ':memory:');
  }
  return createMssqlAdapter(options.env || process.env);
}

module.exports = { createDatabase };
