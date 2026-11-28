import React, { useEffect, useState } from 'react';
import { Activity, FileCheck2, Layers, Play, Radar, RotateCcw, Shield, Square } from 'lucide-react';
import type { SnortRule } from '../types';

interface SimulacroViewProps {
  snortRules: SnortRule[];
}

const PHASES = [
  { id: 0, code: 'FASE 01', title: 'Detección Dual (Snort + Sensor L7 Post-TLS)', metric: '5 SIDs + JSONL' },
  { id: 1, code: 'FASE 02', title: 'Contención MITRE D3FEND (D3-DF)', metric: '< 300 ms (Sandbox)' },
  { id: 2, code: 'FASE 03', title: 'Recuperación Veeam + SHA-256', metric: '100% INTEGRO' }
];

const D3FEND_EVENTS_BENCHMARK = [
  { event: 'Changed', detect: '13 ms', contain: '86 ms', total: '290 ms', detail: 'Test-CanaryTrigger.ps1 escribe línea benigna en señuelo' },
  { event: 'Renamed', detect: '14 ms', contain: '72 ms', total: '131 ms', detail: 'Registra OldFullPath -> FullPath sin asumir ruta original' },
  { event: 'Deleted', detect: '13 ms', contain: '64 ms', total: '120 ms', detail: 'Maneja archivo inexistente con Test-Path sin excepciones' }
];

const D3FEND_STEPS = [
  { t: '0 ms', actor: 'Evento FS (Changed / Renamed / Deleted)', action: 'Modificación, renombre o eliminación sobre 00_AAA_Pacientes_VIP.xlsx en C:\\Clinica\\Expedientes_Test' },
  { t: '~13 ms', actor: 'Honeytoken-Watcher.ps1', action: 'Cola de eventos FileSystemWatcher (EventDetectLatencyMs >= 0) dispara Playbook-Contencion.ps1' },
  { t: 'Paso 1', actor: '1-AislamientoRed', action: 'Disable-NetAdapter -Name Ethernet -Confirm:$false (aísla host de la subred 192.168.56.0/24)' },
  { t: 'Paso 2', actor: '2-FirewallBloqueo', action: 'Reglas Inbound y Outbound Block en Windows Defender Firewall contra AttackerIP' },
  { t: 'Paso 3', actor: '3-ContencionAD (CSPRNG 24 chars)', action: 'Disable-ADAccount + Set-ADAccountPassword -Reset (24 chars CSPRNG, nunca en texto plano) + ChangePasswordAtLogon + guía krbtgt' },
  { t: 'Paso 4', actor: '4-InvalidacionSesiones + JWT', action: 'Cierre activo con quser/logoff + klist -lh 0 -li 0x3e7 purge + rotación JWT_SECRET / TOKEN_VERSION en v2-hardened' }
];

const INTEGRITY_ROWS = [
  {
    file: '00_AAA_Pacientes_VIP.xlsx',
    baseline: '4E8F9A21...C103B7',
    postCanary: '91D47C02...AA4E9F',
    postRestore: '4E8F9A21...C103B7'
  },
  {
    file: 'EXP_001_Demo.txt',
    baseline: '7C22B180...09F4D2',
    postCanary: '3F88E91A...77B201',
    postRestore: '7C22B180...09F4D2'
  },
  {
    file: 'ClinicaDB_full.bak (-ExtraFiles)',
    baseline: 'A19D44F0...E831C5',
    postCanary: 'A19D44F0...E831C5',
    postRestore: 'A19D44F0...E831C5'
  }
];

const COMPARISON_ROWS = [
  { dim: 'MTTD (EventDetectLatencyMs)', manual: 'Minutos a horas (revisión manual)', d3fend: '13–14 ms (Benchmark Sandbox) · VM: Pendiente' },
  { dim: 'MTTR (ContainmentDurationMs)', manual: 'Intervención manual secuencial', d3fend: '64–86 ms / < 300 ms total (Benchmark Sandbox) · VM: Pendiente' },
  { dim: 'Impacto en expedientes y sesiones', manual: 'Múltiples directorios y tokens activos', d3fend: 'Señuelo aislado + reset CSPRNG + purga Kerberos/JWT' },
  { dim: 'Dependencia de firmas / visibilidad TLS', manual: 'Alta (ciego ante HTTPS y 0-day)', d3fend: 'Snort (red/443/SMB) + Sensor L7 Post-TLS + D3-DF comportamental' },
  { dim: 'Costo de licenciamiento', manual: 'Alto (SIEM/SOAR comercial en nube)', d3fend: '$0 (100% local: PowerShell, Snort, Veeam FREE, Node.js)' }
];

export const SimulacroView: React.FC<SimulacroViewProps> = ({ snortRules }) => {
  const [activePhase, setActivePhase] = useState<number>(0);
  const [playing, setPlaying] = useState<boolean>(false);
  const [recoveryStage, setRecoveryStage] = useState<'compromised' | 'restored'>('compromised');

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setActivePhase((prev) => {
        if (prev >= 2) {
          setPlaying(false);
          return 2;
        }
        return prev + 1;
      });
    }, 2600);
    return () => window.clearInterval(timer);
  }, [playing]);

  const handlePlayToggle = () => {
    if (playing) {
      setPlaying(false);
    } else {
      setActivePhase(0);
      setPlaying(true);
    }
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-[#27272A] pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-[#71717A]">
            AEGIS CLINICAL SOC · DETECCIÓN DUAL, MITRE D3FEND Y RECUPERACIÓN SHA-256
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[#FAFAFA]">
            Simulacro SOC e Innovación MITRE D3FEND
          </h1>
        </div>
        <button
          type="button"
          onClick={handlePlayToggle}
          className="inline-flex items-center gap-2 border border-[#FAFAFA] bg-[#FAFAFA] px-4 py-2 font-mono text-xs uppercase tracking-wider text-[#09090B] hover:bg-[#D4D4D8] transition-colors self-start"
        >
          {playing ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          {playing ? 'Detener secuencia' : 'Reproducir secuencia'}
        </button>
      </div>

      {/* 3-Phase Interactive Stepper */}
      <section className="border border-[#27272A] bg-[#111113]">
        <div className="grid grid-cols-1 md:grid-cols-3 border-b border-[#27272A]">
          {PHASES.map((phase) => {
            const active = activePhase === phase.id;
            return (
              <button
                key={phase.id}
                type="button"
                onClick={() => {
                  setPlaying(false);
                  setActivePhase(phase.id);
                }}
                className={`p-5 text-left border-b md:border-b-0 md:border-r last:border-r-0 border-[#27272A] transition-colors ${
                  active ? 'bg-[#FAFAFA] text-[#09090B]' : 'bg-[#09090B] text-[#A1A1AA] hover:bg-[#18181B]'
                }`}
              >
                <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-wider">
                  <span>{phase.code}</span>
                  <span className={active ? 'text-[#27272A]' : 'text-[#71717A]'}>{phase.metric}</span>
                </div>
                <p className={`mt-2 text-sm font-semibold ${active ? 'text-[#09090B]' : 'text-[#FAFAFA]'}`}>
                  {phase.title}
                </p>
              </button>
            );
          })}
        </div>

        {/* Phase 1: Dual Detection */}
        {activePhase === 0 && (
          <div className="p-6 space-y-5">
            {/* Dual Architecture Callout */}
            <div className="border border-[#3F3F46] bg-[#09090B] p-4 grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1">
                <p className="font-mono text-[11px] uppercase tracking-wider text-[#FAFAFA] flex items-center gap-1.5">
                  <Radar className="h-3.5 w-3.5" /> Capa de Red · Snort IDS
                </p>
                <p className="text-xs text-[#A1A1AA]">
                  Inspecciona SMBv1/MS17-010 (TCP 445), HTTP legado (`v1-baseline`) y ráfagas anómalas sobre TCP/443 (`SID 1000001`–`1000005`).
                </p>
              </div>
              <div className="space-y-1 md:border-l md:border-[#27272A] md:pl-4">
                <p className="font-mono text-[11px] uppercase tracking-wider text-[#FAFAFA] flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5" /> Capa L7 Post-TLS · v2-hardened
                </p>
                <p className="text-xs text-[#A1A1AA]">
                  <code className="font-mono text-[#D4D4D8]">securityTelemetry.js</code> inspecciona tráfico descifrado tras IIS/TLS y escribe <code className="font-mono text-[#D4D4D8]">logs/v2_security_events.jsonl</code> ante SQLi e IDOR 401/403.
                </p>
              </div>
              <div className="space-y-1 md:border-l md:border-[#27272A] md:pl-4">
                <p className="font-mono text-[11px] uppercase tracking-wider text-[#FAFAFA]">
                  Correlación · Filebeat → ELK
                </p>
                <p className="text-xs text-[#A1A1AA]">
                  Ingesta unificada de <code className="font-mono text-[#D4D4D8]">alert_fast.log</code>, <code className="font-mono text-[#D4D4D8]">v2_security_events.jsonl</code> (NDJSON) y logs de respuesta en <code className="font-mono text-[#D4D4D8]">aegis-clinical-soc-*</code>.
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Radar className="h-4 w-4 text-[#FAFAFA]" />
                <h2 className="text-sm font-semibold uppercase tracking-wider text-[#FAFAFA]">
                  Reglas Activas · soc-defensa/snort-elk/snort/local.rules ({snortRules.length} SIDs)
                </h2>
              </div>
              <span className="font-mono text-xs text-[#71717A]">
                network_mode: host · NET_ADMIN / NET_RAW · perfil opcional ELK
              </span>
            </div>

            <div className="space-y-3">
              {snortRules.map((rule) => (
                <div key={rule.sid} className="border border-[#27272A] bg-[#09090B] p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-xs bg-[#FAFAFA] text-[#09090B] px-2 py-0.5 font-semibold">
                        SID {rule.sid}
                      </span>
                      <span className="text-sm font-medium text-[#FAFAFA]">{rule.msg}</span>
                    </div>
                    <span className="font-mono text-[11px] text-[#A1A1AA] border border-[#27272A] px-2 py-0.5">
                      {rule.classtype}
                    </span>
                  </div>
                  <p className="font-mono text-[11px] text-[#71717A]">
                    {rule.header} · {rule.metadata}
                  </p>
                  <pre className="text-[11px] font-mono text-[#A1A1AA] bg-[#111113] border border-[#27272A] p-2.5 overflow-x-auto">
                    {rule.raw}
                  </pre>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Phase 2: Automated Containment */}
        {activePhase === 1 && (
          <div className="p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-[#FAFAFA]" />
                <h2 className="text-sm font-semibold uppercase tracking-wider text-[#FAFAFA]">
                  Flujo Automatizado · MITRE D3FEND D3-DF + Reset CSPRNG + Invalidación de Sesiones
                </h2>
              </div>
              <span className="font-mono text-[11px] border border-[#3F3F46] px-2.5 py-0.5 text-[#FAFAFA]">
                BENCHMARK SANDBOX: &lt; 300 ms · VM: PENDIENTE
              </span>
            </div>

            {/* 3-Event Matrix */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {D3FEND_EVENTS_BENCHMARK.map((ev) => (
                <div key={ev.event} className="border border-[#27272A] bg-[#09090B] p-4 space-y-1.5">
                  <div className="flex items-center justify-between font-mono text-xs">
                    <span className="bg-[#FAFAFA] text-[#09090B] px-2 py-0.5 font-semibold">{ev.event}</span>
                    <span className="text-[#FAFAFA]">{ev.total}</span>
                  </div>
                  <p className="font-mono text-[11px] text-[#A1A1AA]">
                    MTTD: {ev.detect} · MTTR: {ev.contain} (Sandbox)
                  </p>
                  <p className="text-xs text-[#71717A]">{ev.detail}</p>
                </div>
              ))}
            </div>

            <div className="relative border-l border-[#3F3F46] ml-3 space-y-4 pl-6">
              {D3FEND_STEPS.map((step) => (
                <div key={step.t} className="relative border border-[#27272A] bg-[#09090B] p-4">
                  <span className="absolute -left-[31px] top-4 h-2.5 w-2.5 bg-[#FAFAFA] border border-[#09090B]" />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[#FAFAFA]">{step.actor}</span>
                    <span className="font-mono text-xs text-[#A1A1AA] border border-[#27272A] px-2 py-0.5">
                      {step.t}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-[#D4D4D8]">{step.action}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Phase 3: Recovery & SHA-256 */}
        {activePhase === 2 && (
          <div className="p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <FileCheck2 className="h-4 w-4 text-[#FAFAFA]" />
                <h2 className="text-sm font-semibold uppercase tracking-wider text-[#FAFAFA]">
                  Recuperación Veeam + Verificación SHA-256 (Validar-Integridad.ps1)
                </h2>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRecoveryStage('compromised')}
                  className={`px-3 py-1 font-mono text-xs border transition-colors ${
                    recoveryStage === 'compromised'
                      ? 'border-[#FAFAFA] bg-[#FAFAFA] text-[#09090B] font-semibold'
                      : 'border-[#3F3F46] text-[#A1A1AA] hover:text-[#FAFAFA]'
                  }`}
                >
                  Pre-restauración (exit 1)
                </button>
                <button
                  type="button"
                  onClick={() => setRecoveryStage('restored')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 font-mono text-xs border transition-colors ${
                    recoveryStage === 'restored'
                      ? 'border-[#FAFAFA] bg-[#FAFAFA] text-[#09090B] font-semibold'
                      : 'border-[#3F3F46] text-[#A1A1AA] hover:text-[#FAFAFA]'
                  }`}
                >
                  <RotateCcw className="h-3 w-3" />
                  Post-Veeam (exit 0)
                </button>
              </div>
            </div>

            <div className="overflow-x-auto border border-[#27272A]">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#27272A] bg-[#09090B] font-mono text-[11px] uppercase tracking-wider text-[#71717A]">
                    <th className="py-3 px-4">Archivo Monitoreado</th>
                    <th className="py-3 px-4">SHA-256 Baseline</th>
                    <th className="py-3 px-4">SHA-256 Observado</th>
                    <th className="py-3 px-4">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#27272A] text-xs font-mono">
                  {INTEGRITY_ROWS.map((row) => {
                    const currentHash = recoveryStage === 'compromised' ? row.postCanary : row.postRestore;
                    const intact = currentHash === row.baseline;
                    return (
                      <tr key={row.file} className="bg-[#09090B]">
                        <td className="py-3 px-4 text-[#FAFAFA]">{row.file}</td>
                        <td className="py-3 px-4 text-[#71717A]">{row.baseline}</td>
                        <td className="py-3 px-4 text-[#D4D4D8]">{currentHash}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2 py-0.5 text-[11px] ${
                              intact
                                ? 'bg-[#FAFAFA] text-[#09090B] font-semibold'
                                : 'border border-[#52525B] text-[#A1A1AA]'
                            }`}
                          >
                            {intact ? 'INTEGRO' : 'MODIFICADO'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="font-mono text-xs bg-[#09090B] border border-[#27272A] px-4 py-3 text-[#D4D4D8]">
              {recoveryStage === 'compromised'
                ? 'Validar-Integridad.ps1 -Verify -> Integridad: 33.33% | INTEGRO=1 | MODIFICADO=2 | EXIT CODE = 1'
                : 'Validar-Integridad.ps1 -Verify -> Integridad: 100% | INTEGRO=3 | MODIFICADO=0 | EXIT CODE = 0'}
            </div>
          </div>
        )}
      </section>

      {/* Innovation Comparative Table */}
      <section className="border border-[#27272A] bg-[#111113]">
        <div className="border-b border-[#27272A] px-5 py-4 flex items-center gap-2">
          <Activity className="h-4 w-4 text-[#FAFAFA]" />
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[#FAFAFA]">
            Comparativa de Innovación · Defensa Manual vs. MITRE D3FEND + SOAR Ligero
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#27272A] bg-[#09090B] font-mono text-[11px] uppercase tracking-wider text-[#71717A]">
                <th className="py-3 px-4">Dimensión</th>
                <th className="py-3 px-4">Defensa Convencional (Manual)</th>
                <th className="py-3 px-4 text-[#FAFAFA]">Arquitectura MITRE D3FEND + SOAR Ligero</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#27272A] text-xs">
              {COMPARISON_ROWS.map((row) => (
                <tr key={row.dim} className="hover:bg-[#18181B]">
                  <td className="py-3 px-4 font-medium text-[#FAFAFA]">{row.dim}</td>
                  <td className="py-3 px-4 text-[#A1A1AA]">{row.manual}</td>
                  <td className="py-3 px-4 font-mono text-[#FAFAFA]">{row.d3fend}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
