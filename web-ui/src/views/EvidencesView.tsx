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
    <div className="space-y-8">
      <div className="border-b border-[#27272A] pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-[#71717A]">
            CATÁLOGO UNIFICADO 1:1 · SINCRONIZADO CON EVIDENCIAS/
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[#FAFAFA]">
            Galería de Evidencias ({evidences.disponibles} / {evidences.total})
          </h1>
          <p className="mt-1 text-xs text-[#A1A1AA]">
            Al guardar cualquier archivo <code className="font-mono text-[#FAFAFA]">XX_*.png</code> en{' '}
            <code className="font-mono text-[#FAFAFA]">evidencias/</code> y ejecutar{' '}
            <code className="font-mono text-[#FAFAFA]">npm run dev</code> o{' '}
            <code className="font-mono text-[#FAFAFA]">npm run build</code>, se renderiza automáticamente aquí.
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
                className={`px-3 py-1.5 font-mono text-xs border transition-colors ${
                  active
                    ? 'border-[#FAFAFA] bg-[#FAFAFA] text-[#09090B] font-semibold'
                    : 'border-[#27272A] bg-[#111113] text-[#A1A1AA] hover:text-[#FAFAFA]'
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
              className="group text-left border border-[#27272A] bg-[#111113] hover:border-[#52525B] transition-colors flex flex-col justify-between"
            >
              {/* Thumbnail / Placeholder */}
              <div className="aspect-video w-full bg-[#09090B] border-b border-[#27272A] relative overflow-hidden flex flex-col items-center justify-center p-4">
                {isAvailable ? (
                  <>
                    <img
                      src={item.publicUrl}
                      alt={item.repoPath}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute top-2 right-2 bg-[#09090B]/90 border border-[#3F3F46] p-1 text-[#FAFAFA] opacity-0 group-hover:opacity-100 transition-opacity">
                      <Maximize2 className="h-3.5 w-3.5" />
                    </span>
                  </>
                ) : (
                  <div className="text-center space-y-2">
                    <ImageOff className="h-6 w-6 text-[#52525B] mx-auto" />
                    <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#71717A] border border-[#27272A] px-2 py-0.5 inline-block">
                      PENDIENTE DE CAPTURA EN VM
                    </p>
                    <p className="font-mono text-[11px] text-[#A1A1AA] break-all">{item.repoPath}</p>
                  </div>
                )}

                <span className="absolute top-2 left-2 font-mono text-[11px] bg-[#111113] border border-[#27272A] px-2 py-0.5 text-[#FAFAFA]">
                  #{item.numero}
                </span>
              </div>

              {/* Meta */}
              <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <code className="font-mono text-xs text-[#FAFAFA] truncate">{item.filename}</code>
                    {isAvailable ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-[#FAFAFA] shrink-0" />
                    ) : (
                      <Camera className="h-3.5 w-3.5 text-[#52525B] shrink-0" />
                    )}
                  </div>
                  <p className="mt-1.5 text-xs text-[#A1A1AA] line-clamp-2">{item.descripcion}</p>
                </div>
                <p className="pt-2 border-t border-[#27272A] font-mono text-[10px] text-[#71717A] truncate">
                  {item.bloqueGuia}
                </p>
              </div>
            </button>
          );
        })}

        {items.length === 0 && (
          <div className="col-span-full border border-[#27272A] bg-[#111113] p-12 text-center font-mono text-xs text-[#71717A]">
            No hay evidencias en el filtro &quot;{filter}&quot;.
          </div>
        )}
      </div>

      {/* Lightbox Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 bg-[#09090B]/90 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelected(null)}
        >
          <div
            className="w-full max-w-4xl border border-[#3F3F46] bg-[#111113] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="border-b border-[#27272A] px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-xs bg-[#FAFAFA] text-[#09090B] px-2 py-0.5 font-semibold">
                  #{selected.numero}
                </span>
                <code className="font-mono text-xs text-[#FAFAFA]">{selected.repoPath}</code>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="border border-[#27272A] p-1 text-[#A1A1AA] hover:text-[#FAFAFA] hover:border-[#52525B]"
                aria-label="Cerrar modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {selected.status === 'disponible' ? (
              <div className="bg-[#09090B] p-4 flex items-center justify-center max-h-[72vh] overflow-auto">
                <img
                  src={selected.publicUrl}
                  alt={selected.repoPath}
                  className="max-w-full max-h-[66vh] object-contain border border-[#27272A]"
                />
              </div>
            ) : (
              <div className="p-8 bg-[#09090B] space-y-5">
                <div className="flex items-center gap-3">
                  <ImageOff className="h-6 w-6 text-[#71717A]" />
                  <div>
                    <p className="font-mono text-xs uppercase tracking-wider text-[#FAFAFA]">
                      PENDIENTE DE CAPTURA EN VM
                    </p>
                    <p className="text-xs text-[#A1A1AA] mt-0.5">
                      Esta imagen aún no existe físicamente en <code className="font-mono text-[#FAFAFA]">{selected.repoPath}</code>.
                    </p>
                  </div>
                </div>

                <div className="border border-[#27272A] bg-[#111113] p-4 space-y-2">
                  <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-[#71717A]">
                    <BookOpen className="h-3.5 w-3.5" /> Referencia en docs/guia_laboratorio.md
                  </div>
                  <p className="text-sm text-[#FAFAFA]">{selected.bloqueGuia}</p>
                  <p className="text-xs text-[#A1A1AA]">{selected.descripcion}</p>
                </div>

                <p className="font-mono text-[11px] text-[#71717A]">
                  Al guardar la captura en {selected.repoPath} y ejecutar npm run sync / npm run build, esta tarjeta mostrará la imagen con zoom completo automáticamente.
                </p>
              </div>
            )}

            <div className="border-t border-[#27272A] px-5 py-3 flex items-center justify-between text-xs text-[#A1A1AA]">
              <span>{selected.descripcion}</span>
              <span className="font-mono text-[11px] uppercase">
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
