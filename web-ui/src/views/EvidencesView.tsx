import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Camera, Check, CheckCircle2, Copy, Download, ImageOff, Maximize2, X } from 'lucide-react';
import type { EvidenceItem, EvidencesStatus } from '../types';
import { RichText } from '../components/RichText';

interface EvidencesViewProps {
  evidences: EvidencesStatus;
  initialEvidencePath?: string | null;
  onClearInitialEvidence?: () => void;
}

type StatusFilter = 'Todas' | 'Disponibles' | 'Pendientes';

function csvCell(value: string): string {
  const escaped = value.replace(/"/g, '""');
  return `"${escaped}"`;
}

export const EvidencesView: React.FC<EvidencesViewProps> = ({
  evidences,
  initialEvidencePath,
  onClearInitialEvidence
}) => {
  const [filter, setFilter] = useState<StatusFilter>('Todas');
  const [selected, setSelected] = useState<EvidenceItem | null>(null);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  useEffect(() => {
    if (!initialEvidencePath) return;
    const match = evidences.items.find(
      (i) => i.repoPath.toLowerCase() === initialEvidencePath.toLowerCase()
    );
    if (match) {
      setFilter('Todas');
      setSelected(match);
    }
    onClearInitialEvidence?.();
  }, [initialEvidencePath, evidences.items, onClearInitialEvidence]);

  const items = useMemo(() => {
    if (filter === 'Disponibles') return evidences.items.filter((i) => i.status === 'disponible');
    if (filter === 'Pendientes') return evidences.items.filter((i) => i.status === 'pendiente');
    return evidences.items;
  }, [evidences.items, filter]);

  const handleDownloadChecklist = () => {
    const header = ['Numero', 'Archivo', 'Estado', 'Bloque_Guia', 'Descripcion'].map(csvCell).join(',');
    const rows = evidences.items.map((item) =>
      [
        item.numero,
        item.repoPath,
        item.status === 'disponible' ? 'DISPONIBLE' : 'PENDIENTE_CAPTURA_VM',
        item.bloqueGuia,
        item.descripcion
      ]
        .map(csvCell)
        .join(',')
    );
    const csvContent = [header, ...rows].join('\n') + '\n';
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'evidencias_checklist.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleCopyPath = async (repoPath: string) => {
    try {
      await navigator.clipboard.writeText(repoPath);
      setCopiedPath(repoPath);
      window.setTimeout(() => setCopiedPath(null), 1800);
    } catch {
      setCopiedPath(null);
    }
  };

  return (
    <div className="space-y-7">
      <div className="glass-panel rounded-[28px] p-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-white/75">
            CATÁLOGO UNIFICADO 1:1 · SINCRONIZADO CON EVIDENCIAS/
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-white">
            Galería de Evidencias ({evidences.disponibles} / {evidences.total})
          </h1>
          <p className="mt-1.5 text-xs text-white/85">
            Al guardar cualquier archivo <code className="font-mono text-white">XX_*.png</code> (o{' '}
            <code className="font-mono text-white">.PNG</code>) en{' '}
            <code className="font-mono text-white">evidencias/</code> y ejecutar{' '}
            <code className="font-mono text-white">npm run dev</code> o{' '}
            <code className="font-mono text-white">npm run build</code>, se renderiza y habilita su descarga automáticamente.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          <button
            type="button"
            onClick={handleDownloadChecklist}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full glass-pill text-white font-mono text-xs transition-all"
          >
            <Download className="h-3.5 w-3.5" />
            Descargar checklist CSV
          </button>

          {(['Todas', 'Disponibles', 'Pendientes'] as StatusFilter[]).map((tab) => {
            const active = filter === tab;
            const count =
              tab === 'Todas'
                ? evidences.total
                : tab === 'Disponibles'
                ? evidences.disponibles
                : evidences.pendientes;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-3.5 py-1.5 rounded-full font-mono text-xs transition-all ${
                  active ? 'glass-pill-active text-white font-semibold' : 'glass-pill text-white/80 hover:text-white'
                }`}
              >
                {tab} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Grid 01..14 */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {items.map((item) => {
          const isAvailable = item.status === 'disponible';
          return (
            <div
              key={item.id}
              onClick={() => setSelected(item)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setSelected(item);
                }
              }}
              className="group text-left glass-card rounded-[24px] overflow-hidden hover:-translate-y-0.5 flex flex-col justify-between cursor-pointer"
            >
              {/* Thumbnail / Placeholder */}
              <div className="aspect-video w-full bg-slate-950/25 border-b border-white/20 relative overflow-hidden flex flex-col items-center justify-center p-4">
                {isAvailable ? (
                  <>
                    <img
                      src={item.publicUrl}
                      alt={item.repoPath}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                      <a
                        href={item.publicUrl}
                        download={item.filename}
                        onClick={(e) => e.stopPropagation()}
                        className="rounded-full glass-pill-active p-1.5 text-white"
                        title={`Descargar ${item.filename}`}
                      >
                        <Download className="h-3.5 w-3.5" />
                      </a>
                      <span className="rounded-full glass-pill-active p-1.5 text-white">
                        <Maximize2 className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="text-center space-y-2">
                    <ImageOff className="h-6 w-6 text-white/60 mx-auto" />
                    <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-white rounded-full glass-pill px-2.5 py-0.5 inline-block">
                      PENDIENTE DE CAPTURA EN VM
                    </p>
                    <p className="font-mono text-[11px] text-white/80 break-all">{item.repoPath}</p>
                  </div>
                )}

                <span className="absolute top-2.5 left-2.5 font-mono text-[11px] rounded-full glass-pill-active px-2.5 py-0.5 text-white">
                  #{item.numero}
                </span>
              </div>

              {/* Meta */}
              <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <code className="font-mono text-xs text-white truncate">{item.filename}</code>
                    {isAvailable ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-200 shrink-0" />
                    ) : (
                      <Camera className="h-3.5 w-3.5 text-white/60 shrink-0" />
                    )}
                  </div>
                  <p className="mt-1.5 text-xs text-white/85 line-clamp-2">
                    <RichText text={item.descripcion} />
                  </p>
                </div>
                <p className="pt-2 border-t border-white/20 font-mono text-[10px] text-white/75 truncate">
                  <RichText text={item.bloqueGuia} />
                </p>
              </div>
            </div>
          );
        })}

        {items.length === 0 && (
          <div className="col-span-full glass-panel rounded-[24px] p-12 text-center font-mono text-xs text-white/80">
            No hay evidencias en el filtro &quot;{filter}&quot;.
          </div>
        )}
      </div>

      {/* Lightbox Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-lg flex items-center justify-center p-4"
          onClick={() => setSelected(null)}
        >
          <div
            className="w-full max-w-4xl glass-panel rounded-[28px] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="border-b border-white/20 px-6 py-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-xs rounded-full glass-pill-active text-white px-2.5 py-0.5 font-semibold">
                  #{selected.numero}
                </span>
                <code className="font-mono text-xs text-white">{selected.repoPath}</code>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyPath(selected.repoPath)}
                  className="inline-flex items-center gap-1.5 rounded-full glass-pill px-3 py-1 font-mono text-[11px] text-white"
                >
                  {copiedPath === selected.repoPath ? <Check className="h-3 w-3 text-emerald-200" /> : <Copy className="h-3 w-3" />}
                  {copiedPath === selected.repoPath ? 'Copiado' : 'Copiar ruta'}
                </button>
                {selected.status === 'disponible' && (
                  <a
                    href={selected.publicUrl}
                    download={selected.filename}
                    className="inline-flex items-center gap-1.5 rounded-full glass-pill-active px-3 py-1 font-mono text-[11px] text-white font-semibold"
                  >
                    <Download className="h-3 w-3" />
                    Descargar PNG
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="rounded-full glass-pill p-1.5 text-white"
                  aria-label="Cerrar modal"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {selected.status === 'disponible' ? (
              <div className="bg-slate-950/35 p-4 flex items-center justify-center max-h-[72vh] overflow-auto">
                <img
                  src={selected.publicUrl}
                  alt={selected.repoPath}
                  className="max-w-full max-h-[66vh] object-contain rounded-2xl border border-white/25"
                />
              </div>
            ) : (
              <div className="p-8 bg-slate-950/20 space-y-5">
                <div className="flex items-center gap-3">
                  <ImageOff className="h-6 w-6 text-white/75" />
                  <div>
                    <p className="font-mono text-xs uppercase tracking-wider text-white">
                      PENDIENTE DE CAPTURA EN VM
                    </p>
                    <p className="text-xs text-white/85 mt-0.5">
                      Esta imagen aún no existe físicamente en <code className="font-mono text-white">{selected.repoPath}</code>.
                    </p>
                  </div>
                </div>

                <div className="rounded-2xl glass-inset p-4 space-y-2">
                  <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-white/80">
                    <BookOpen className="h-3.5 w-3.5" /> Referencia en docs/guia_laboratorio.md
                  </div>
                  <p className="text-sm text-white">
                    <RichText text={selected.bloqueGuia} />
                  </p>
                  <p className="text-xs text-white/85">
                    <RichText text={selected.descripcion} />
                  </p>
                </div>

                <p className="font-mono text-[11px] text-white/75">
                  Al guardar la captura en {selected.repoPath} y ejecutar npm run sync / npm run build, esta tarjeta mostrará la imagen con zoom completo y botón de descarga automáticamente.
                </p>
              </div>
            )}

            <div className="border-t border-white/20 px-6 py-3.5 flex items-center justify-between gap-4 text-xs text-white/85">
              <span>
                <RichText text={selected.descripcion} />
              </span>
              <span className="font-mono text-[11px] uppercase text-white shrink-0">
                {selected.status === 'disponible'
                  ? `${Math.max(1, Math.round(selected.sizeBytes / 1024))} KB`
                  : 'Pendiente'}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
