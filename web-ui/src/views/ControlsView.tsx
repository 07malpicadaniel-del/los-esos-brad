import React, { useState } from 'react';
import { Check, Lock, Play, RefreshCw, ShieldAlert, ShieldCheck, Terminal, Wifi, WifiOff } from 'lucide-react';
import type { AuditControl } from '../types';

interface ControlsViewProps {
  auditControls: AuditControl[];
}

interface QaScenario {
  id: string;
  label: string;
  method: 'GET' | 'POST';
  path: string;
  description: string;
  v1Status: number;
  v1Summary: string;
  v1Body: string;
  v2Status: number;
  v2Summary: string;
  v2Body: string;
  mitigation: string;
}

const QA_SCENARIOS: QaScenario[] = [
  {
    id: 'no-token',
    label: '1. Sin token JWT',
    method: 'GET',
    path: '/api/pacientes/1',
    description: 'Consulta directa a un expediente sin encabezado Authorization.',
    v1Status: 200,
    v1Summary: 'EXPUESTO · Acceso anónimo permitido',
    v1Body: JSON.stringify(
      {
        version: 'v1-baseline',
        data: {
          id: 1,
          owner_user_id: 3,
          codigo_expediente: 'EXP-2026-0001',
          nombre_paciente: 'Carlos Garcia Demo',
          diagnostico: 'Hipertension arterial estadio 1 (ficticio)'
        }
      },
      null,
      2
    ),
    v2Status: 401,
    v2Summary: 'MITIGADO · Middleware estricto JWT',
    v2Body: JSON.stringify({ error: 'Token JWT requerido' }, null, 2),
    mitigation: 'Middleware requireAuth en v2-hardened/src/middleware/auth.js + Helmet (sin X-Powered-By).'
  },
  {
    id: 'sqli',
    label: '2. Caracteres SQL especiales',
    method: 'GET',
    path: "/api/pacientes?q=' OR '1'='1 --",
    description: 'Búsqueda con comillas simples y operadores SQL en parámetro q.',
    v1Status: 200,
    v1Summary: 'EXPUESTO · Fuga de los 6 registros ficticios',
    v1Body: JSON.stringify(
      {
        version: 'v1-baseline',
        count: 6,
        data: [
          { id: 1, codigo_expediente: 'EXP-2026-0001', nombre_paciente: 'Carlos Garcia Demo' },
          { id: 2, codigo_expediente: 'EXP-2026-0002', nombre_paciente: 'Elena Lopez Demo' },
          { id: 3, codigo_expediente: 'EXP-2026-0003', nombre_paciente: 'Mateo Hernandez Demo' },
          '... (+3 registros expuestos)'
        ]
      },
      null,
      2
    ),
    v2Status: 200,
    v2Summary: 'MITIGADO · Consulta estrictamente parametrizada (0 fuga)',
    v2Body: JSON.stringify({ version: 'v2-hardened', count: 0, data: [] }, null, 2),
    mitigation:
      'Parámetros enlazados request.input(@search) en mssql / prepared statements (?) en sqlite + alerta post-TLS L7_SQLI_ATTEMPT en logs/v2_security_events.jsonl.'
  },
  {
    id: 'idor',
    label: '3. IDOR (/api/pacientes/4)',
    method: 'GET',
    path: '/api/pacientes/4',
    description: 'Usuario autenticado pac.garcia (sub=3) intenta leer el expediente ID 4 (owner_user_id=6).',
    v1Status: 200,
    v1Summary: 'EXPUESTO · Sin verificación de titularidad',
    v1Body: JSON.stringify(
      {
        version: 'v1-baseline',
        data: {
          id: 4,
          owner_user_id: 6,
          codigo_expediente: 'EXP-2026-0004',
          nombre_paciente: 'Valeria Ramirez Demo',
          diagnostico: 'Migrana episodica sin aura (ficticio)'
        }
      },
      null,
      2
    ),
    v2Status: 403,
    v2Summary: 'MITIGADO · Control RBAC y propietario',
    v2Body: JSON.stringify(
      { error: 'Acceso denegado: el expediente pertenece a otro titular' },
      null,
      2
    ),
    mitigation:
      'Validación estricta owner_user_id === req.user.sub para rol paciente (403 Forbidden) + evento L7_IDOR_FORBIDDEN en logs/v2_security_events.jsonl.'
  },
  {
    id: 'jwt-login',
    label: '4. Login bcryptjs + JWT válido',
    method: 'POST',
    path: '/api/auth/login -> GET /api/pacientes/1',
    description: 'Autenticación de pac.garcia verificando hash bcryptjs y acceso al expediente propio.',
    v1Status: 404,
    v1Summary: 'AUSENTE · Sin endpoint de autenticación',
    v1Body: JSON.stringify({ error: 'Cannot POST /api/auth/login (v1 carece de autenticacion)' }, null, 2),
    v2Status: 200,
    v2Summary: 'CONFORME · JWT HS256 (15m) + acceso propio 200 OK',
    v2Body: JSON.stringify(
      {
        tokenType: 'Bearer',
        expiresIn: '15m',
        claims: { sub: 3, role: 'paciente', exp_minus_iat: 900 },
        expedientePropio: {
          id: 1,
          owner_user_id: 3,
          codigo_expediente: 'EXP-2026-0001'
        }
      },
      null,
      2
    ),
    mitigation: 'bcryptjs.compare (10 rounds) + jsonwebtoken HS256 (expiración 15m) + rate limiting en /api/auth/login.'
  }
];

export const ControlsView: React.FC<ControlsViewProps> = ({ auditControls }) => {
  const [selectedId, setSelectedId] = useState<string>(QA_SCENARIOS[0].id);
  const [useLocalApi, setUseLocalApi] = useState<boolean>(false);
  const [liveState, setLiveState] = useState<{
    loading: boolean;
    source: 'simulado' | 'local';
    note: string;
    v1Status?: number;
    v1Body?: string;
    v2Status?: number;
    v2Body?: string;
  }>({ loading: false, source: 'simulado', note: 'Modo simulación determinista (100% offline).' });

  const scenario = QA_SCENARIOS.find((s) => s.id === selectedId) ?? QA_SCENARIOS[0];

  const runLiveProbe = async (target: QaScenario) => {
    setLiveState({ loading: true, source: 'simulado', note: 'Consultando http://127.0.0.1:3001 y :3002...' });
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1500);

    try {
      const v1Url =
        target.id === 'jwt-login'
          ? 'http://127.0.0.1:3001/api/auth/login'
          : `http://127.0.0.1:3001${target.path}`;

      const v1Res = await fetch(v1Url, {
        method: target.id === 'jwt-login' ? 'POST' : 'GET',
        signal: controller.signal
      });
      const v1Text = await v1Res.text();

      let v2Res: Response;
      if (target.id === 'no-token') {
        v2Res = await fetch('http://127.0.0.1:3002/api/pacientes/1', { signal: controller.signal });
      } else {
        const loginRes = await fetch('http://127.0.0.1:3002/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: 'pac.garcia', password: 'PacienteLab2026!' }),
          signal: controller.signal
        });
        const loginJson = (await loginRes.json()) as { token?: string };
        const token = loginJson.token ?? '';
        const v2Path = target.id === 'jwt-login' ? '/api/pacientes/1' : target.path;
        v2Res = await fetch(`http://127.0.0.1:3002${v2Path}`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal
        });
      }

      const v2Text = await v2Res.text();
      window.clearTimeout(timer);

      const pretty = (raw: string) => {
        try {
          return JSON.stringify(JSON.parse(raw), null, 2);
        } catch {
          return raw;
        }
      };

      setLiveState({
        loading: false,
        source: 'local',
        note: 'Conectado en vivo a instancias locales 127.0.0.1:3001 y :3002.',
        v1Status: v1Res.status,
        v1Body: pretty(v1Text),
        v2Status: v2Res.status,
        v2Body: pretty(v2Text)
      });
    } catch {
      window.clearTimeout(timer);
      setLiveState({
        loading: false,
        source: 'simulado',
        note: 'API local no disponible en localhost:3001/3002 — fallback automático a simulación determinista.'
      });
    }
  };

  const handleSelectScenario = (id: string) => {
    setSelectedId(id);
    const next = QA_SCENARIOS.find((s) => s.id === id);
    if (useLocalApi && next) {
      void runLiveProbe(next);
    } else {
      setLiveState({ loading: false, source: 'simulado', note: 'Modo simulación determinista (100% offline).' });
    }
  };

  const handleToggleLocalApi = () => {
    const nextValue = !useLocalApi;
    setUseLocalApi(nextValue);
    if (nextValue) {
      void runLiveProbe(scenario);
    } else {
      setLiveState({ loading: false, source: 'simulado', note: 'Modo simulación determinista (100% offline).' });
    }
  };

  const displayV1Status = liveState.source === 'local' && liveState.v1Status !== undefined ? liveState.v1Status : scenario.v1Status;
  const displayV1Body = liveState.source === 'local' && liveState.v1Body !== undefined ? liveState.v1Body : scenario.v1Body;
  const displayV2Status = liveState.source === 'local' && liveState.v2Status !== undefined ? liveState.v2Status : scenario.v2Status;
  const displayV2Body = liveState.source === 'local' && liveState.v2Body !== undefined ? liveState.v2Body : scenario.v2Body;

  return (
    <div className="space-y-7">
      <div className="glass-panel rounded-3xl p-6">
        <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-sky-300/90">
          FASE 1 Y FASE 2 · HARDENING, API REST E INFRAESTRUCTURA COMO CÓDIGO
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">
          Controles Técnicos, API e IaC
        </h1>
      </div>

      {/* Interactive API Comparator */}
      <section className="glass-panel rounded-3xl overflow-hidden">
        <div className="border-b border-white/[0.08] px-6 py-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Lock className="h-4 w-4 text-sky-300" />
            <h2 className="text-sm font-semibold uppercase tracking-wider text-white">
              Comparador Interactivo · v1-baseline vs. v2-hardened
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleToggleLocalApi}
              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 font-mono text-xs transition-all ${
                useLocalApi
                  ? 'border-sky-300/45 bg-sky-400/20 text-sky-100 font-semibold'
                  : 'border-white/[0.12] bg-white/[0.04] text-slate-300 hover:text-white hover:bg-white/[0.08]'
              }`}
            >
              {useLocalApi ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              Conectar a API local
            </button>
            {useLocalApi && (
              <button
                type="button"
                onClick={() => void runLiveProbe(scenario)}
                disabled={liveState.loading}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.05] px-2.5 py-1.5 font-mono text-xs text-white hover:bg-white/[0.10]"
              >
                {liveState.loading ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                Reintentar
              </button>
            )}
          </div>
        </div>

        {/* Scenario Tabs */}
        <div className="p-2.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 border-b border-white/[0.08] bg-slate-950/30">
          {QA_SCENARIOS.map((sc) => {
            const active = sc.id === scenario.id;
            return (
              <button
                key={sc.id}
                type="button"
                onClick={() => handleSelectScenario(sc.id)}
                className={`px-3.5 py-2.5 rounded-xl text-left font-mono text-xs border transition-all ${
                  active
                    ? 'border-sky-300/40 bg-sky-400/20 text-white font-semibold'
                    : 'border-transparent bg-white/[0.03] text-slate-300 hover:bg-white/[0.07] hover:text-white'
                }`}
              >
                {sc.label}
              </button>
            );
          })}
        </div>

        {/* Request bar */}
        <div className="px-6 py-3 bg-slate-950/40 border-b border-white/[0.08] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="font-mono text-xs text-white flex items-center gap-2 overflow-x-auto">
            <span className="rounded-md bg-sky-400/15 border border-sky-300/30 px-2 py-0.5 text-[11px] text-sky-200">
              {scenario.method}
            </span>
            <span>{scenario.path}</span>
          </div>
          <span className="font-mono text-[11px] text-slate-400">{liveState.note}</span>
        </div>

        <p className="px-6 py-3 text-xs text-slate-300 border-b border-white/[0.08]">{scenario.description}</p>

        {/* Side-by-side comparison */}
        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-white/[0.08]">
          <div className="p-6 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-amber-300" />
                <span className="font-mono text-xs uppercase tracking-wider text-slate-300">
                  v1-baseline (Heredada)
                </span>
              </div>
              <span className="font-mono text-xs rounded-lg border border-amber-300/30 bg-amber-400/12 px-2.5 py-0.5 text-amber-200">
                HTTP {displayV1Status}
              </span>
            </div>
            <p className="font-mono text-xs text-amber-200/90">{scenario.v1Summary}</p>
            <pre className="rounded-2xl bg-slate-950/60 border border-white/[0.09] p-4 font-mono text-xs text-slate-300 overflow-x-auto leading-relaxed">
              {displayV1Body}
            </pre>
          </div>

          <div className="p-6 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-300" />
                <span className="font-mono text-xs uppercase tracking-wider text-white">
                  v2-hardened (Producción)
                </span>
              </div>
              <span className="font-mono text-xs rounded-lg border border-emerald-300/35 bg-emerald-400/15 text-emerald-100 px-2.5 py-0.5 font-semibold">
                HTTP {displayV2Status}
              </span>
            </div>
            <p className="font-mono text-xs text-emerald-200">{scenario.v2Summary}</p>
            <pre className="rounded-2xl bg-slate-950/60 border border-emerald-300/20 p-4 font-mono text-xs text-white overflow-x-auto leading-relaxed">
              {displayV2Body}
            </pre>
          </div>
        </div>

        <div className="border-t border-white/[0.08] px-6 py-3.5 bg-slate-950/35 flex items-center gap-2 text-xs text-slate-200">
          <Check className="h-4 w-4 text-emerald-300 shrink-0" />
          <span>
            <strong className="text-white">Control de mitigación:</strong> {scenario.mitigation}
          </span>
        </div>
      </section>

      {/* IaC & Hardening Viewer */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-8 glass-panel rounded-3xl overflow-hidden">
          <div className="border-b border-white/[0.08] px-6 py-4 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Terminal className="h-4 w-4 text-sky-300" />
              <h2 className="text-sm font-semibold uppercase tracking-wider text-white">
                Controles Locales · Harden-Server2019.ps1 &amp; Auditar-Politicas.ps1
              </h2>
            </div>
            <span className="font-mono text-xs text-sky-200">{auditControls.length} CONTROLES</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] bg-slate-950/40 font-mono text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-3 px-4">ID</th>
                  <th className="py-3 px-4">Control Evaluado</th>
                  <th className="py-3 px-4">ISO/IEC 27001:2022</th>
                  <th className="py-3 px-4">NIST SP 800-53 Rev. 5</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.07] text-xs">
                {auditControls.map((ctrl) => (
                  <tr key={ctrl.id} className="hover:bg-white/[0.03] transition-colors">
                    <td className="py-3 px-4 font-mono font-semibold text-sky-200 whitespace-nowrap">
                      {ctrl.id}
                    </td>
                    <td className="py-3 px-4 text-slate-200">{ctrl.control}</td>
                    <td className="py-3 px-4 font-mono text-slate-300 whitespace-nowrap">{ctrl.iso27001}</td>
                    <td className="py-3 px-4 font-mono text-slate-300 whitespace-nowrap">{ctrl.nist80053}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="xl:col-span-4 glass-panel rounded-3xl flex flex-col justify-between overflow-hidden">
          <div>
            <div className="border-b border-white/[0.08] px-6 py-4 flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-white">
                Policy-as-Code Offline
              </h2>
              <span className="font-mono text-xs rounded-lg border border-emerald-300/35 bg-emerald-400/15 text-emerald-100 px-2.5 py-0.5 font-semibold">
                4/4 PASS
              </span>
            </div>
            <div className="p-6 space-y-4 text-xs text-slate-300">
              <p>
                Módulo declarativo en <code className="font-mono text-sky-200">iac/azure-policy/</code> con UUIDs
                parametrizables (<code className="font-mono text-sky-200">az policy set-definition list</code> en cloud)
                validado offline mediante <code className="font-mono text-sky-200">mock_provider &quot;azurerm&quot;</code>.
              </p>
              <div className="space-y-1.5 font-mono text-[11px] rounded-2xl bg-slate-950/55 border border-white/[0.09] p-4 text-emerald-200">
                <p>✓ run &quot;resource_group_scope&quot; ... pass</p>
                <p>✓ run &quot;subscription_scope&quot; ... pass</p>
                <p>✓ run &quot;reject_invalid_subresource_scope&quot; ... pass</p>
                <p>✓ run &quot;reject_invalid_initiative_uuid&quot; ... pass</p>
              </div>
              <div className="space-y-1.5 pt-1">
                <p className="font-mono text-[11px] uppercase tracking-wider text-slate-400">
                  Iniciativas parametrizables (DoNotEnforce)
                </p>
                <p className="font-mono text-[11px] text-slate-200">
                  ISO 27001:2022 · 5e4ff661-23bf-42fa-8e3a-309a55091cc7
                </p>
                <p className="font-mono text-[11px] text-slate-200">
                  NIST 800-53 R5 · 179d1daa-458f-4e47-8086-2a68d0d6c38f
                </p>
              </div>
            </div>
          </div>
          <div className="border-t border-white/[0.08] px-6 py-3 bg-slate-950/35 font-mono text-[11px] text-slate-400">
            IIS ARR (sin iisnode) + Sensor L7 Post-TLS (v2_security_events.jsonl)
          </div>
        </section>
      </div>
    </div>
  );
};
