import React, { useMemo, useState } from 'react';
import { CheckCircle2, Info, Search, ShieldCheck } from 'lucide-react';
import type { MatrizRow, RouteId } from '../types';

interface ComplianceViewProps {
  matriz: MatrizRow[];
  onNavigate: (route: RouteId) => void;
}

type FrameworkFilter = 'Todos' | 'ISO' | 'NIST' | 'HIPAA' | 'LFPDPPP';

const FRAMEWORKS: Array<{ id: FrameworkFilter; label: string }> = [
  { id: 'Todos', label: 'Todos' },
  { id: 'ISO', label: 'ISO/IEC 27001:2022' },
  { id: 'NIST', label: 'NIST SP 800-53 Rev. 5' },
  { id: 'HIPAA', label: 'HIPAA' },
  { id: 'LFPDPPP', label: 'LFPDPPP' }
];

export const ComplianceView: React.FC<ComplianceViewProps> = ({ matriz, onNavigate }) => {
  const [query, setQuery] = useState<string>('');
  const [framework, setFramework] = useState<FrameworkFilter>('Todos');

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return matriz.filter((row) => {
      if (framework === 'ISO' && !row.iso27001) return false;
      if (framework === 'NIST' && !row.nist80053) return false;
      if (framework === 'HIPAA' && !row.hipaa) return false;
      if (framework === 'LFPDPPP' && !row.lfpdppp) return false;
      if (!q) return true;
      return [
        row.id,
        row.control,
        row.entrega,
        row.iso27001,
        row.nist80053,
        row.hipaa,
        row.lfpdppp,
        row.criterio,
        row.evidencias.join(' ')
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [matriz, query, framework]);

  return (
    <div className="space-y-7">
      <div className="glass-panel rounded-3xl p-6">
        <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-sky-300/90">
          AEGIS CLINICAL SOC · ISO/IEC 27001:2022 (ED. 3) + AMD 1:2024 · NIST SP 800-53 REV. 5 · HIPAA · LFPDPPP
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">
          Cumplimiento Normativo Multi-Marco
        </h1>
      </div>

      {/* ISO/IEC 27001 Clarification Note */}
      <div className="rounded-2xl border border-sky-300/25 bg-sky-400/[0.08] backdrop-blur-xl p-4 flex items-start gap-3">
        <Info className="h-4 w-4 text-sky-300 shrink-0 mt-0.5" />
        <p className="text-xs text-slate-200 leading-relaxed">
          <strong className="text-white">Nota normativa ISO/IEC 27001:</strong> La edición vigente oficial
          publicada por ISO es{' '}
          <strong className="text-white">ISO/IEC 27001:2022 (Edición 3, octubre 2022) con Enmienda 1:2024 (febrero 2024)</strong>.
          La referencia{' '}
          <code className="font-mono rounded-md bg-white/[0.08] border border-white/[0.12] px-1.5 py-0.5 text-sky-200">
            ISO 27001:2025
          </code>{' '}
          del enunciado del escenario se mapea técnicamente contra dicha versión vigente oficial (a confirmar con el docente).
        </p>
      </div>

      {/* Before vs After Audit Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-8 glass-panel rounded-3xl p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-3.5">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-4 w-4 text-emerald-300" />
              <h2 className="text-sm font-semibold uppercase tracking-wider text-white">
                Evolución Local · Auditar-Politicas.ps1 (Antes vs. Después)
              </h2>
            </div>
            <span className="font-mono text-xs text-slate-400">Pruebas unitarias PS7 + VM</span>
          </div>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between font-mono text-xs">
                <span className="text-slate-300">Estado Inicial (brechas SMBv1, TCP/445 abierto, TLS 1.0)</span>
                <span className="text-amber-200">40% (2/5 PASS · 3 FAIL · 1 SKIPPED)</span>
              </div>
              <div className="h-3 w-full rounded-full bg-slate-950/60 border border-white/[0.09] overflow-hidden">
                <div className="h-full rounded-full bg-gradient-to-r from-amber-400/70 to-amber-300/80" style={{ width: '40%' }} />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between font-mono text-xs">
                <span className="text-white">Estado Post-Hardening (DC-CLINIC-01 conforme)</span>
                <span className="text-emerald-200 font-semibold">100% (6/6 PASS · 0 FAIL)</span>
              </div>
              <div className="h-3 w-full rounded-full bg-slate-950/60 border border-white/[0.12] overflow-hidden">
                <div className="h-full rounded-full bg-gradient-to-r from-sky-400 via-indigo-400 to-emerald-400" style={{ width: '100%' }} />
              </div>
            </div>
          </div>

          <p className="font-mono text-[11px] text-slate-400">
            Nota: Los porcentajes reflejan la suite determinista de Auditar-Politicas.Tests.ps1; las capturas de VM se
            registran en evidencias/13_auditoria_local_inicial.png y evidencias/14_auditoria_local_post_hardening.png.
          </p>
        </section>

        <section className="lg:col-span-4 glass-panel rounded-3xl p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs uppercase tracking-wider text-slate-300">
                Terraform Policy-as-Code
              </span>
              <CheckCircle2 className="h-4 w-4 text-emerald-300" />
            </div>
            <p className="font-mono text-2xl font-semibold text-white">4 / 4 PASS</p>
            <p className="text-xs text-slate-300 leading-relaxed">
              Validación offline con <code className="font-mono text-sky-200">terraform test</code> y UUIDs
              parametrizables (verificables con <code className="font-mono text-sky-200">az policy set-definition list</code> en suscripciones activas).
            </p>
          </div>
          <div className="border-t border-white/[0.08] pt-3 font-mono text-[11px] text-slate-400">
            Exportación soportada: JSON + CSV + .log
          </div>
        </section>
      </div>

      {/* Interactive Compliance Matrix */}
      <section className="glass-panel rounded-3xl overflow-hidden">
        <div className="border-b border-white/[0.08] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-slate-950/30">
          <div className="relative flex-1 max-w-md">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar control, código (A.8.20, SC-7, Art. 18) o evidencia..."
              className="w-full rounded-xl bg-slate-950/60 border border-white/[0.12] pl-10 pr-3 py-2 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-sky-300/60"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {FRAMEWORKS.map((fw) => {
              const active = framework === fw.id;
              return (
                <button
                  key={fw.id}
                  type="button"
                  onClick={() => setFramework(fw.id)}
                  className={`px-3 py-1.5 rounded-xl font-mono text-xs border transition-all ${
                    active
                      ? 'border-sky-300/45 bg-sky-400/20 text-sky-100 font-semibold'
                      : 'border-white/[0.08] bg-white/[0.04] text-slate-300 hover:text-white hover:bg-white/[0.08]'
                  }`}
                >
                  {fw.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/[0.08] bg-slate-950/40 font-mono text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-3 px-4">ID</th>
                <th className="py-3 px-4">Control Técnico</th>
                {(framework === 'Todos' || framework === 'ISO') && <th className="py-3 px-4">ISO 27001:2022</th>}
                {(framework === 'Todos' || framework === 'NIST') && <th className="py-3 px-4">NIST 800-53 R5</th>}
                {(framework === 'Todos' || framework === 'HIPAA') && <th className="py-3 px-4">HIPAA (45 CFR)</th>}
                {(framework === 'Todos' || framework === 'LFPDPPP') && <th className="py-3 px-4">LFPDPPP</th>}
                <th className="py-3 px-4">Evidencias</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.07] text-xs">
              {filteredRows.map((row) => (
                <tr key={row.id} className="hover:bg-white/[0.03] align-top transition-colors">
                  <td className="py-3 px-4 font-mono font-semibold text-sky-200 whitespace-nowrap">{row.id}</td>
                  <td className="py-3 px-4">
                    <p className="text-white font-medium">{row.control}</p>
                    <p className="text-[11px] text-slate-400 mt-1">{row.criterio}</p>
                  </td>
                  {(framework === 'Todos' || framework === 'ISO') && (
                    <td className="py-3 px-4 font-mono text-slate-200 whitespace-nowrap">{row.iso27001}</td>
                  )}
                  {(framework === 'Todos' || framework === 'NIST') && (
                    <td className="py-3 px-4 font-mono text-slate-200 whitespace-nowrap">{row.nist80053}</td>
                  )}
                  {(framework === 'Todos' || framework === 'HIPAA') && (
                    <td className="py-3 px-4 font-mono text-slate-300">{row.hipaa}</td>
                  )}
                  {(framework === 'Todos' || framework === 'LFPDPPP') && (
                    <td className="py-3 px-4 font-mono text-slate-300">{row.lfpdppp}</td>
                  )}
                  <td className="py-3 px-4">
                    <div className="flex flex-wrap gap-1">
                      {row.evidencias.map((ev) => (
                        <button
                          key={ev}
                          type="button"
                          onClick={() => onNavigate('/evidencias')}
                          className="font-mono text-[10px] rounded-md border border-white/[0.12] bg-white/[0.05] px-1.5 py-0.5 text-slate-200 hover:bg-sky-400/20 hover:border-sky-300/40 hover:text-white transition-all"
                          title={ev}
                        >
                          {ev.replace('evidencias/', '')}
                        </button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
              {filteredRows.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center font-mono text-xs text-slate-400">
                    Sin coincidencias para &quot;{query}&quot;
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
