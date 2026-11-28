import React, { useMemo, useState } from 'react';
import { BookOpen, Camera, CheckCircle2, ImageOff, Maximize2, X } from 'lucide-react';
import type { EvidenceItem, EvidencesStatus } from '../types';

interface EvidencesViewProps {
  evidences: EvidencesStatus;
}

type StatusFilter = 'Todas' | 'Disponibles' | 'Pendientes';

export const EvidencesView: React.FC<EvidencesViewProps> = ({ evidences }) => {
  const [filter, setFilter] = useState<StatusFilter>('Todas');
  const [selected, setSelected] = useState<EvidenceItem | null>(null);

  const items = useMemo(() => {
    if (filter === 'Disponibles') return evidences.items.filter((i) => i.status === 'disponible');
    if (filter === 'Pendientes') return evidences.items.filter((i) => i.status === 'pendiente');
    return evidences.items;
  }, [evidences.items, filter]);

  return (
    <div className="space-y-7">
      <div className="glass-panel rounded-3xl p-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.2em] text-sky-300/90">
            CATÁLOGO UNIFICADO 1:1 · SINCRONIZADO CON EVIDENCIAS/
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-white">
            Galería de Evidencias ({evidences.disponibles} / {evidences.total})
          </h1>
          <p className="mt-1.5 text-xs text-slate-300">
            Al guardar cualquier archivo <code className="font-mono text-sky-200">XX_*.png</code> en{' '}
            <code className="font-mono text-sky-200">evidencias/</code> y ejecutar{' '}
            <code className="font-mono text-sky-200">npm run dev</code> o{' '}
            <code className="font-mono text-sky-200">npm run build</code>, se renderiza automáticamente aquí.
          </p>
        </div>

        <div className="flex items-center gap-1.5 self-start">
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
                className={`px-3 py-1.5 rounded-xl font-mono text-xs border transition-all ${
                  active
                    ? 'border-sky-300/45 bg-sky-400/20 text-sky-100 font-semibold'
                    : 'border-white/[0.08] bg-white/[0.04] text-slate-300 hover:text-white hover:bg-white/[0.08]'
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
            <button
              key={item.id}
              type="button"
              onClick={() => setSelected(item)}
              className="group text-left glass-card rounded-2xl overflow-hidden hover:border-sky-300/35 transition-all flex flex-col justify-between"
            >
              {/* Thumbnail / Placeholder */}
              <div className="aspect-video w-full bg-slate-950/55 border-b border-white/[0.08] relative overflow-hidden flex flex-col items-center justify-center p-4">
                {isAvailable ? (
                  <>
                    <img
                      src={item.publicUrl}
                      alt={item.repoPath}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute top-2.5 right-2.5 rounded-lg bg-slate-950/80 backdrop-blur-md border border-white/[0.15] p-1.5 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                      <Maximize2 className="h-3.5 w-3.5" />
                    </span>
                  </>
                ) : (
                  <div className="text-center space-y-2">
                    <ImageOff className="h-6 w-6 text-slate-500 mx-auto" />
                    <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-slate-300 rounded-full bg-white/[0.05] border border-white/[0.10] px-2.5 py-0.5 inline-block">
                      PENDIENTE DE CAPTURA EN VM
                    </p>
                    <p className="font-mono text-[11px] text-slate-400 break-all">{item.repoPath}</p>
                  </div>
                )}

                <span className="absolute top-2.5 left-2.5 font-mono text-[11px] rounded-lg bg-slate-950/75 backdrop-blur-md border border-white/[0.14] px-2 py-0.5 text-sky-200">
                  #{item.numero}
                </span>
              </div>

              {/* Meta */}
              <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <code className="font-mono text-xs text-white truncate">{item.filename}</code>
                    {isAvailable ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300 shrink-0" />
                    ) : (
                      <Camera className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                    )}
                  </div>
                  <p className="mt-1.5 text-xs text-slate-300 line-clamp-2">{item.descripcion}</p>
                </div>
                <p className="pt-2 border-t border-white/[0.08] font-mono text-[10px] text-slate-400 truncate">
                  {item.bloqueGuia}
                </p>
              </div>
            </button>
          );
        })}

        {items.length === 0 && (
          <div className="col-span-full glass-panel rounded-2xl p-12 text-center font-mono text-xs text-slate-400">
            No hay evidencias en el filtro &quot;{filter}&quot;.
          </div>
        )}
      </div>

      {/* Lightbox Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setSelected(null)}
        >
          <div
            className="w-full max-w-4xl glass-panel rounded-3xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="border-b border-white/[0.08] px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-xs rounded-lg bg-sky-400/20 border border-sky-300/35 text-sky-100 px-2 py-0.5 font-semibold">
                  #{selected.numero}
                </span>
                <code className="font-mono text-xs text-white">{selected.repoPath}</code>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="rounded-lg border border-white/[0.12] bg-white/[0.05] p-1.5 text-slate-300 hover:text-white hover:bg-white/[0.12]"
                aria-label="Cerrar modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {selected.status === 'disponible' ? (
              <div className="bg-slate-950/60 p-4 flex items-center justify-center max-h-[72vh] overflow-auto">
                <img
                  src={selected.publicUrl}
                  alt={selected.repoPath}
                  className="max-w-full max-h-[66vh] object-contain rounded-xl border border-white/[0.12]"
                />
              </div>
            ) : (
              <div className="p-8 bg-slate-950/45 space-y-5">
                <div className="flex items-center gap-3">
                  <ImageOff className="h-6 w-6 text-slate-400" />
                  <div>
                    <p className="font-mono text-xs uppercase tracking-wider text-white">
                      PENDIENTE DE CAPTURA EN VM
                    </p>
                    <p className="text-xs text-slate-300 mt-0.5">
                      Esta imagen aún no existe físicamente en <code className="font-mono text-sky-200">{selected.repoPath}</code>.
                    </p>
                  </div>
                </div>

                <div className="rounded-2xl border border-white/[0.10] bg-white/[0.04] p-4 space-y-2">
                  <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-sky-300">
                    <BookOpen className="h-3.5 w-3.5" /> Referencia en docs/guia_laboratorio.md
                  </div>
                  <p className="text-sm text-white">{selected.bloqueGuia}</p>
                  <p className="text-xs text-slate-300">{selected.descripcion}</p>
                </div>

                <p className="font-mono text-[11px] text-slate-400">
                  Al guardar la captura en {selected.repoPath} y ejecutar npm run sync / npm run build, esta tarjeta mostrará la imagen con zoom completo automáticamente.
                </p>
              </div>
            )}

            <div className="border-t border-white/[0.08] px-6 py-3.5 flex items-center justify-between text-xs text-slate-300">
              <span>{selected.descripcion}</span>
              <span className="font-mono text-[11px] uppercase text-sky-200">
                {selected.status === 'disponible'
                  ? `${Math.round(selected.sizeBytes / 1024)} KB`
                  : 'Pendiente'}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
