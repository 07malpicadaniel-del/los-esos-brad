import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize, Minimize, StickyNote } from 'lucide-react';
import type { EvidencesStatus, SlideData } from '../types';
import { RichText } from '../components/RichText';

interface PresentationViewProps {
  slides: SlideData[];
  evidences: EvidencesStatus;
}

export const PresentationView: React.FC<PresentationViewProps> = ({ slides, evidences }) => {
  const [current, setCurrent] = useState<number>(0);
  const [showNotes, setShowNotes] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const total = slides.length;
  const slide = slides[current] ?? slides[0];

  const goPrev = useCallback(() => {
    setCurrent((prev) => Math.max(0, prev - 1));
  }, []);

  const goNext = useCallback(() => {
    setCurrent((prev) => Math.min(total - 1, prev + 1));
  }, [total]);

  const toggleFullscreen = useCallback(async () => {
    if (!document.fullscreenElement) {
      if (stageRef.current?.requestFullscreen) {
        await stageRef.current.requestFullscreen();
      }
    } else if (document.exitFullscreen) {
      await document.exitFullscreen();
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      } else if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        setShowNotes((v) => !v);
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        void toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goNext, goPrev, toggleFullscreen]);

  const evidenceLookup = new Map(evidences.items.map((e) => [e.repoPath, e]));

  return (
    <div ref={stageRef} className={`flex flex-col gap-4 ${isFullscreen ? 'bg-[#09090B] p-6 h-screen' : ''}`}>
      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#27272A] pb-4">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-[#71717A]">
            PRESENTACIÓN EJECUTIVA · MARP SYNCHRONIZED
          </p>
          <h1 className="mt-1 text-lg font-semibold text-[#FAFAFA]">
            Diapositiva {slide.index} de {total} · {slide.notes.duration}
          </h1>
        </div>

        <div className="flex items-center gap-2 font-mono text-xs">
          <button
            type="button"
            onClick={goPrev}
            disabled={current === 0}
            className="border border-[#27272A] bg-[#111113] px-2.5 py-1.5 text-[#FAFAFA] hover:border-[#52525B] disabled:opacity-35"
            aria-label="Diapositiva anterior"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="px-2 text-[#A1A1AA]">
            {String(slide.index).padStart(2, '0')} / {String(total).padStart(2, '0')}
          </span>
          <button
            type="button"
            onClick={goNext}
            disabled={current === total - 1}
            className="border border-[#27272A] bg-[#111113] px-2.5 py-1.5 text-[#FAFAFA] hover:border-[#52525B] disabled:opacity-35"
            aria-label="Diapositiva siguiente"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setShowNotes((v) => !v)}
            className={`inline-flex items-center gap-1.5 border px-3 py-1.5 transition-colors ${
              showNotes
                ? 'border-[#FAFAFA] bg-[#FAFAFA] text-[#09090B] font-semibold'
                : 'border-[#27272A] bg-[#111113] text-[#A1A1AA] hover:text-[#FAFAFA]'
            }`}
          >
            <StickyNote className="h-3.5 w-3.5" />
            Notas [N]
          </button>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="inline-flex items-center gap-1.5 border border-[#27272A] bg-[#111113] px-3 py-1.5 text-[#FAFAFA] hover:border-[#52525B]"
          >
            {isFullscreen ? <Minimize className="h-3.5 w-3.5" /> : <Maximize className="h-3.5 w-3.5" />}
            Fullscreen [F]
          </button>
        </div>
      </div>

      {/* 16:9 Slide Canvas */}
      <div className="w-full max-w-6xl mx-auto flex-1 flex items-center justify-center">
        <article className="w-full aspect-video border border-[#3F3F46] bg-[#111113] p-8 md:p-12 flex flex-col justify-between overflow-y-auto">
          <div className="space-y-5">
            <div className="flex items-center justify-between border-b border-[#27272A] pb-3">
              <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-[#71717A]">
                AEGIS CLINICAL SOC · LSTI2318
              </span>
              <span className="font-mono text-xs text-[#71717A]">
                {String(slide.index).padStart(2, '0')} / {String(total).padStart(2, '0')}
              </span>
            </div>

            <div>
              <h2 className="text-2xl md:text-3xl font-semibold tracking-tight text-[#FAFAFA]">
                <RichText text={slide.title} />
              </h2>
              {slide.subtitle && (
                <p className="mt-2 text-sm md:text-base text-[#A1A1AA]">
                  <RichText text={slide.subtitle} />
                </p>
              )}
            </div>

            {slide.bullets.length > 0 && (
              <ul className="space-y-2.5 text-sm md:text-base text-[#D4D4D8]">
                {slide.bullets.map((b, i) => (
                  <li key={i} className="flex items-start gap-3">
                    <span className="font-mono text-xs text-[#71717A] pt-1">▸</span>
                    <span>
                      <RichText text={b} />
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {slide.table && (
              <div className="overflow-x-auto border border-[#27272A]">
                <table className="w-full text-left border-collapse text-xs md:text-sm">
                  <thead>
                    <tr className="border-b border-[#27272A] bg-[#09090B] font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]">
                      {slide.table.headers.map((h, i) => (
                        <th key={i} className="py-2.5 px-3">
                          <RichText text={h} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#27272A]">
                    {slide.table.rows.map((r, ri) => (
                      <tr key={ri} className="bg-[#09090B]/60">
                        {r.map((cell, ci) => (
                          <td key={ci} className="py-2.5 px-3 text-[#D4D4D8]">
                            <RichText text={cell} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {slide.paragraphs.map((p, idx) => (
              <p key={idx} className="text-sm text-[#D4D4D8] border-l-2 border-[#FAFAFA] pl-3">
                <RichText text={p} />
              </p>
            ))}
          </div>

          {/* Evidence Footer */}
          <div className="pt-4 border-t border-[#27272A] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              {slide.evidenceRefs.map((refPath) => {
                const ev = evidenceLookup.get(refPath);
                const ready = ev?.status === 'disponible';
                return (
                  <span
                    key={refPath}
                    className={`font-mono text-[11px] px-2 py-0.5 border ${
                      ready
                        ? 'border-[#FAFAFA] bg-[#FAFAFA] text-[#09090B] font-semibold'
                        : 'border-[#27272A] bg-[#09090B] text-[#71717A]'
                    }`}
                  >
                    {refPath} {ready ? '· OK' : '· PENDIENTE VM'}
                  </span>
                );
              })}
            </div>
            <span className="font-mono text-[11px] text-[#71717A]">
              Navegar: ← / → · Notas: N · Pantalla completa: F
            </span>
          </div>
        </article>
      </div>

      {/* Presenter Notes Drawer */}
      {showNotes && (
        <aside className="w-full max-w-6xl mx-auto border border-[#27272A] bg-[#111113] p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1">
            <p className="font-mono text-[11px] uppercase tracking-wider text-[#FAFAFA]">
              Presentador A · Negocio, Riesgo y Cumplimiento
            </p>
            <p className="text-xs text-[#A1A1AA] leading-relaxed">
              {slide.notes.presenterA || 'Sin notas asignadas para esta lámina.'}
            </p>
          </div>
          <div className="space-y-1 md:border-l md:border-[#27272A] md:pl-4">
            <p className="font-mono text-[11px] uppercase tracking-wider text-[#FAFAFA]">
              Presentador B · Arquitectura, Controles y Demo Técnica
            </p>
            <p className="text-xs text-[#A1A1AA] leading-relaxed">
              {slide.notes.presenterB || 'Sin notas asignadas para esta lámina.'}
            </p>
          </div>
        </aside>
      )}
    </div>
  );
};
