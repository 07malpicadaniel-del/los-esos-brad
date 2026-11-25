'use strict';

const express = require('express');
const { createDatabase } = require('./db');

function createApp(options = {}) {
  const db = options.db || createDatabase(options.dbOptions);
  const app = express();
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', version: 'v1-baseline', dbMode: db.mode });
  });

  // Servicio heredado sin capa de autenticacion JWT ni aislamiento por propietario
  app.get('/api/pacientes', async (req, res) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const rows = await db.listPacientes(q);
      res.json({ version: 'v1-baseline', count: rows.length, data: rows });
    } catch (err) {
      res.status(500).json({ error: 'Error consultando expedientes', detail: err.message });
    }
  });

  // Consulta directa por ID sin validacion de sesion ni pertenencia (brecha IDOR heredada)
  app.get('/api/pacientes/:id', async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'ID invalido' });
      }
      const paciente = await db.getPacienteById(id);
      if (!paciente) {
        return res.status(404).json({ error: 'Expediente no encontrado' });
      }
      return res.json({ version: 'v1-baseline', data: paciente });
    } catch (err) {
      return res.status(500).json({ error: 'Error consultando expediente', detail: err.message });
    }
  });

  return { app, db };
}

module.exports = { createApp };
