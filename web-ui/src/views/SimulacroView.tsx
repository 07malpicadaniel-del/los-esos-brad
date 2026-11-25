import React, { useEffect, useState } from 'react';
import { Activity, FileCheck2, Play, Radar, RotateCcw, Shield, Square } from 'lucide-react';
import type { SnortRule } from '../types';

interface SimulacroViewProps {
  snortRules: SnortRule[];
}

const PHASES = [
  { id: 0, code: 'FASE 01', title: 'Detección y Visibilidad SOC', metric: 'Snort IDS + ELK' },
  { id: 1, code: 'FASE 02', title: 'Contención MITRE D3FEND (D3-DF)', metric: '278 ms total' },
  { id: 2, code: 'FASE 03', title: 'Recuperación Veeam + SHA-256', metric: '100% INTEGRO' }
];

const D3FEND_STEPS = [
  { t: '0 ms', actor: 'Test-CanaryTrigger.ps1', action: 'Escribe [QA_CANARY_MODIFICATION_TEST] en 00_AAA_Pacientes_VIP.xlsx (sandbox)' },
  { t: '3 ms', actor: 'Honeytoken-Watcher.ps1', action: 'FileSystemWatcher detecta evento Changed (MTTD = 3 ms) e invoca Playbook-Contencion.ps1' },
  { t: '28 ms', actor: '1-AislamientoRed', action: 'Disable-NetAdapter -Name Ethernet -Confirm:$false (aísla host de la subred)' },
  { t: '52 ms', actor: '2-FirewallBloqueo', action: 'Reglas Inbound y Outbound Block en Windows Defender Firewall contra AttackerIP' },
  { t: '85 ms', actor: '3-ContencionAD', action: 'Disable-ADAccount (cuentas comprometidas) + Set-ADUser -ChangePasswordAtLogon $true + guía krbtgt' },
  { t: '278 ms', actor: 'Log Forense JSON', action: 'Cierre de ejecución end-to-end (MTTR playbook: 94 ms) · incidente.log + honeytoken_d3fend.log' }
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
  { dim: 'MTTD (Tiempo medio de detección)', manual: 'Minutos a horas (revisión manual de logs)', d3fend: '3 ms en sandbox (evento inmediato de FS)' },
  { dim: 'MTTR (Contención automática)', manual: 'Intervención manual secuencial por operador', d3fend: '94 ms playbook / 278 ms end-to-end' },
  { dim: 'Impacto en expedientes', manual: 'Múltiples directorios y cuentas expuestas', d3fend: 'Acotado al archivo señuelo inicial' },
  { dim: 'Dependencia de firmas', manual: 'Alta (requiere firma previa del payload)', d3fend: 'Nula (detección comportamental D3-DF)' },
  { dim: 'Costo de licenciamiento', manual: 'Alto (SIEM/SOAR comercial en nube)', d3fend: '$0 (100% local: PowerShell, Snort, Veeam FREE)' }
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
            FASE 3 · TELEMETRÍA SNORT/ELK, MITRE D3FEND Y RECUPERACIÓN SHA-256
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

        {/* Phase 1: Detection */}
        {activePhase === 0 && (
          <div className="p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Radar className="h-4 w-4 text-[#FAFAFA]" />
                <h2 className="text-sm font-semibold uppercase tracking-wider text-[#FAFAFA]">
                  Reglas Activas · soc-defensa/snort-elk/snort/local.rules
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
                  Flujo Automatizado · MITRE D3FEND D3-DF (Decoy File) + SOAR Ligero
                </h2>
              </div>
              <span className="font-mono text-xs border border-[#3F3F46] px-2.5 py-0.5 text-[#FAFAFA]">
                MTTD 3 ms · MTTR 94 ms · Total 278 ms
              </span>
            </div>

            <div className="relative border-l border-[#3F3F46] ml-3 space-y-4 pl-6">
              {D3FEND_STEPS.map((step) => (
                <div key={step.t} className="relative border border-[#27272A] bg-[#09090B] p-4">
                  <span className="absolute -left-[31px] top-4 h-2.5 w-2.5 bg-[#FAFAFA] border border-[#09090B]" />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[#FAFAFA]">{step.actor}</span>
                    <span className="font-mono text-xs text-[#A1A1AA] border border-[#27272A] px-2 py-0.5">
                      T + {step.t}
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
