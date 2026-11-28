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
    <div className="space-y-8">
      <div className="border-b border-[#27272A] pb-5">
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-[#71717A]">
          AEGIS CLINICAL SOC · ISO/IEC 27001:2022 (ED. 3) + AMD 1:2024 · NIST SP 800-53 REV. 5 · HIPAA · LFPDPPP
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[#FAFAFA]">
          Cumplimiento Normativo Multi-Marco
        </h1>
      </div>

      {/* ISO/IEC 27001 Clarification Note */}
      <div className="border border-[#3F3F46] bg-[#111113] p-4 flex items-start gap-3">
        <Info className="h-4 w-4 text-[#FAFAFA] shrink-0 mt-0.5" />
        <p className="text-xs text-[#D4D4D8] leading-relaxed">
          <strong className="text-[#FAFAFA]">Nota normativa ISO/IEC 27001:</strong> La edición vigente oficial
          publicada por ISO es <strong className="text-[#FAFAFA]">ISO/IEC 27001:2022 (Edición 3, octubre 2022) con Enmienda 1:2024 (febrero 2024)</strong>.
          La referencia <code className="font-mono bg-[#09090B] border border-[#27272A] px-1.5 py-0.5 text-[#FAFAFA]">ISO 27001:2025</code> del enunciado del escenario se mapea técnicamente contra dicha versión vigente oficial (a confirmar con el docente).
        </p>
      </div>

      {/* Before vs After Audit Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-8 border border-[#27272A] bg-[#111113] p-5 space-y-5">
          <div className="flex items-center justify-between border-b border-[#27272A] pb-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#FAFAFA]" />
              <h2 className="text-sm font-semibold uppercase tracking-wider text-[#FAFAFA]">
                Evolución Local · Auditar-Politicas.ps1 (Antes vs. Después)
              </h2>
            </div>
            <span className="font-mono text-xs text-[#71717A]">Pruebas unitarias PS7 + VM</span>
          </div>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between font-mono text-xs">
                <span className="text-[#A1A1AA]">Estado Inicial (brechas SMBv1, TCP/445 abierto, TLS 1.0)</span>
                <span className="text-[#A1A1AA]">40% (2/5 PASS · 3 FAIL · 1 SKIPPED)</span>
              </div>
              <div className="h-3 w-full bg-[#09090B] border border-[#27272A]">
                <div className="h-full bg-[#52525B]" style={{ width: '40%' }} />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between font-mono text-xs">
                <span className="text-[#FAFAFA]">Estado Post-Hardening (DC-CLINIC-01 conforme)</span>
                <span className="text-[#FAFAFA] font-semibold">100% (6/6 PASS · 0 FAIL)</span>
              </div>
              <div className="h-3 w-full bg-[#09090B] border border-[#3F3F46]">
                <div className="h-full bg-[#FAFAFA]" style={{ width: '100%' }} />
              </div>
            </div>
          </div>

          <p className="font-mono text-[11px] text-[#71717A]">
            Nota: Los porcentajes reflejan la suite determinista de Auditar-Politicas.Tests.ps1; las capturas de VM se
            registran en evidencias/13_auditoria_local_inicial.png y evidencias/14_auditoria_local_post_hardening.png.
          </p>
        </section>

        <section className="lg:col-span-4 border border-[#27272A] bg-[#111113] p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs uppercase tracking-wider text-[#A1A1AA]">
                Terraform Policy-as-Code
              </span>
              <CheckCircle2 className="h-4 w-4 text-[#FAFAFA]" />
            </div>
            <p className="font-mono text-2xl font-semibold text-[#FAFAFA]">4 / 4 PASS</p>
            <p className="text-xs text-[#A1A1AA]">
              Validación offline con <code className="font-mono text-[#FAFAFA]">terraform test</code> y UUIDs
              parametrizables (verificables con <code className="font-mono text-[#FAFAFA]">az policy set-definition list</code> en suscripciones activas).
            </p>
          </div>
          <div className="border-t border-[#27272A] pt-3 font-mono text-[11px] text-[#71717A]">
            Exportación soportada: JSON + CSV + .log
          </div>
        </section>
      </div>

      {/* Interactive Compliance Matrix */}
      <section className="border border-[#27272A] bg-[#111113]">
        <div className="border-b border-[#27272A] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="h-4 w-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar control, código (A.8.20, SC-7, Art. 18) o evidencia..."
              className="w-full bg-[#09090B] border border-[#27272A] pl-9 pr-3 py-2 text-xs text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none focus:border-[#FAFAFA]"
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
                  className={`px-3 py-1.5 font-mono text-xs border transition-colors ${
                    active
                      ? 'border-[#FAFAFA] bg-[#FAFAFA] text-[#09090B] font-semibold'
                      : 'border-[#27272A] bg-[#09090B] text-[#A1A1AA] hover:text-[#FAFAFA]'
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
              <tr className="border-b border-[#27272A] bg-[#09090B] font-mono text-[11px] uppercase tracking-wider text-[#71717A]">
                <th className="py-3 px-4">ID</th>
                <th className="py-3 px-4">Control Técnico</th>
                {(framework === 'Todos' || framework === 'ISO') && <th className="py-3 px-4">ISO 27001:2022</th>}
                {(framework === 'Todos' || framework === 'NIST') && <th className="py-3 px-4">NIST 800-53 R5</th>}
                {(framework === 'Todos' || framework === 'HIPAA') && <th className="py-3 px-4">HIPAA (45 CFR)</th>}
                {(framework === 'Todos' || framework === 'LFPDPPP') && <th className="py-3 px-4">LFPDPPP</th>}
                <th className="py-3 px-4">Evidencias</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#27272A] text-xs">
              {filteredRows.map((row) => (
                <tr key={row.id} className="hover:bg-[#18181B] align-top">
                  <td className="py-3 px-4 font-mono font-semibold text-[#FAFAFA] whitespace-nowrap">{row.id}</td>
                  <td className="py-3 px-4">
                    <p className="text-[#FAFAFA] font-medium">{row.control}</p>
                    <p className="text-[11px] text-[#71717A] mt-1">{row.criterio}</p>
                  </td>
                  {(framework === 'Todos' || framework === 'ISO') && (
                    <td className="py-3 px-4 font-mono text-[#D4D4D8] whitespace-nowrap">{row.iso27001}</td>
                  )}
                  {(framework === 'Todos' || framework === 'NIST') && (
                    <td className="py-3 px-4 font-mono text-[#D4D4D8] whitespace-nowrap">{row.nist80053}</td>
                  )}
                  {(framework === 'Todos' || framework === 'HIPAA') && (
                    <td className="py-3 px-4 font-mono text-[#A1A1AA]">{row.hipaa}</td>
                  )}
                  {(framework === 'Todos' || framework === 'LFPDPPP') && (
                    <td className="py-3 px-4 font-mono text-[#A1A1AA]">{row.lfpdppp}</td>
                  )}
                  <td className="py-3 px-4">
                    <div className="flex flex-wrap gap-1">
                      {row.evidencias.map((ev) => (
                        <button
                          key={ev}
                          type="button"
                          onClick={() => onNavigate('/evidencias')}
                          className="font-mono text-[10px] border border-[#3F3F46] px-1.5 py-0.5 text-[#D4D4D8] hover:bg-[#FAFAFA] hover:text-[#09090B] transition-colors"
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
                  <td colSpan={7} className="py-8 text-center font-mono text-xs text-[#71717A]">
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
