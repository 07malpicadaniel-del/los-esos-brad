import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Image as ImageIcon,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  StickyNote,
  Users
} from 'lucide-react';
import type { EvidencesStatus, SlideData } from '../types';
import { RichText } from '../components/RichText';

interface PresentationViewProps {
  slides: SlideData[];
  evidences: EvidencesStatus;
}

const SLIDE_SECTION_LABELS = [
  '01 · Portada y Contexto',
  '02 · Amenaza APT29',
  '03 · Hardening e IaC',
  '04 · Blindaje API',
  '05 · Detección Dual',
  '06 · MITRE D3FEND',
  '07 · Recuperación',
  '08 · Cumplimiento',
  '09 · Comparativa'
];

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const PresentationView: React.FC<PresentationViewProps> = ({ slides, evidences }) => {
  const [current, setCurrent] = useState<number>(0);
  const [showNotes, setShowNotes] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [timerRunning, setTimerRunning] = useState<boolean>(false);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const total = slides.length;
  const slide = slides[current] ?? slides[0];
  const progressPct = Math.round(((current + 1) / total) * 100);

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
    if (!timerRunning) return;
    const id = window.setInterval(() => setElapsedSec((prev) => prev + 1), 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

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
      } else if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        setTimerRunning((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [goNext, goPrev, toggleFullscreen]);

  const evidenceLookup = new Map(evidences.items.map((e) => [e.repoPath, e]));
  const isCover = slide.index === 1;

  return (
    <div
      ref={stageRef}
      className={`flex flex-col gap-4 ${isFullscreen ? 'aegis-ambient-bg p-6 md:p-8 h-screen overflow-y-auto' : ''}`}
    >
      {/* Glass Top Toolbar */}
      <div className="glass-panel rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-sky-400/15 border border-sky-300/30 flex items-center justify-center">
            <Sparkles className="h-4 w-4 text-sky-300" />
          </div>
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-sky-300/80">
              PRESENTACIÓN EJECUTIVA · AEGIS CLINICAL SOC
            </p>
            <h1 className="text-sm md:text-base font-semibold text-white">
              Lámina {slide.index} de {total} · <span className="text-slate-300 font-normal">{slide.notes.duration}</span>
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
          {/* Live Presentation Timer */}
          <div className="flex items-center gap-1.5 rounded-xl bg-white/[0.04] border border-white/[0.10] px-2.5 py-1.5 text-slate-200">
            <Clock className="h-3.5 w-3.5 text-sky-300" />
            <span className="min-w-[44px] text-center">{formatTimer(elapsedSec)}</span>
            <button
              type="button"
              onClick={() => setTimerRunning((v) => !v)}
              className="p-0.5 text-slate-300 hover:text-white"
              title="Iniciar / pausar cronómetro [T]"
            >
              {timerRunning ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setTimerRunning(false);
                setElapsedSec(0);
              }}
              className="p-0.5 text-slate-400 hover:text-white"
              title="Reiniciar cronómetro"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          </div>

          {/* Prev / Next */}
          <div className="flex items-center rounded-xl bg-white/[0.04] border border-white/[0.10] overflow-hidden">
            <button
              type="button"
              onClick={goPrev}
              disabled={current === 0}
              className="px-2.5 py-1.5 text-white hover:bg-white/[0.08] disabled:opacity-30 transition-colors"
              aria-label="Diapositiva anterior"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-2.5 text-slate-300 border-x border-white/[0.08]">
              {String(slide.index).padStart(2, '0')} / {String(total).padStart(2, '0')}
            </span>
            <button
              type="button"
              onClick={goNext}
              disabled={current === total - 1}
              className="px-2.5 py-1.5 text-white hover:bg-white/[0.08] disabled:opacity-30 transition-colors"
              aria-label="Diapositiva siguiente"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowNotes((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 transition-all ${
              showNotes
                ? 'border-sky-300/40 bg-sky-400/20 text-sky-100 font-semibold shadow-[0_0_20px_-6px_rgba(56,189,248,0.6)]'
                : 'border-white/[0.10] bg-white/[0.04] text-slate-300 hover:text-white hover:bg-white/[0.08]'
            }`}
          >
            <StickyNote className="h-3.5 w-3.5" />
            Notas [N]
          </button>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.14] bg-white/[0.08] px-3 py-1.5 text-white hover:bg-white/[0.15] transition-colors"
          >
            {isFullscreen ? <Minimize className="h-3.5 w-3.5" /> : <Maximize className="h-3.5 w-3.5" />}
            {isFullscreen ? 'Salir [F]' : 'Fullscreen [F]'}
          </button>
        </div>
      </div>

      {/* 16:9 Glass Slide Stage */}
      <div className="w-full max-w-6xl mx-auto flex-1 flex flex-col justify-center">
        <article
          key={slide.index}
          className="animate-slide-enter glass-slide rounded-3xl w-full min-h-[500px] lg:aspect-video relative overflow-hidden flex flex-col justify-between p-7 md:p-11"
        >
          {/* Top Progress Bar */}
          <div className="absolute top-0 left-0 right-0 h-1 bg-white/[0.06]">
            <div
              className="h-full bg-gradient-to-r from-sky-400 via-indigo-400 to-emerald-400 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          {/* Slide Header Meta */}
          <div className="flex items-center justify-between gap-4 border-b border-white/[0.09] pb-3.5">
            <div className="flex items-center gap-2.5">
              <Shield className="h-4 w-4 text-sky-300" />
              <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-slate-300">
                AEGIS CLINICAL SOC · LSTI2318
              </span>
            </div>
            <span className="font-mono text-[11px] rounded-full bg-white/[0.06] border border-white/[0.12] px-3 py-0.5 text-sky-200">
              {SLIDE_SECTION_LABELS[current] ?? `Lámina ${slide.index}`}
            </span>
          </div>

          {/* Slide Body */}
          {isCover ? (
            <div className="my-auto py-6 grid grid-cols-1 lg:grid-cols-12 gap-7 items-center">
              <div className="lg:col-span-7 space-y-5">
                <div className="inline-flex items-center gap-2 rounded-full bg-sky-400/12 border border-sky-300/30 px-3.5 py-1 font-mono text-[11px] text-sky-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  LABORATORIO 100% LOCAL · RED AISLADA 192.168.56.0/24
                </div>
                <h2 className="text-4xl md:text-5xl font-bold tracking-tight bg-gradient-to-br from-white via-sky-100 to-indigo-200 bg-clip-text text-transparent leading-tight">
                  <RichText text={slide.title} />
                </h2>
                {slide.subtitle && (
                  <p className="text-base md:text-lg text-slate-300 leading-relaxed">
                    <RichText text={slide.subtitle} />
                  </p>
                )}
                <div className="grid grid-cols-3 gap-3 pt-2">
                  <div className="rounded-2xl bg-white/[0.05] border border-white/[0.10] p-3.5">
                    <p className="font-mono text-xl font-bold text-white">27 / 27</p>
                    <p className="font-mono text-[10px] uppercase tracking-wider text-slate-400 mt-0.5">Tests PASS</p>
                  </div>
                  <div className="rounded-2xl bg-white/[0.05] border border-white/[0.10] p-3.5">
                    <p className="font-mono text-xl font-bold text-sky-200">&lt; 300 ms</p>
                    <p className="font-mono text-[10px] uppercase tracking-wider text-slate-400 mt-0.5">D3FEND Sandbox</p>
                  </div>
                  <div className="rounded-2xl bg-white/[0.05] border border-white/[0.10] p-3.5">
                    <p className="font-mono text-xl font-bold text-emerald-200">4 Marcos</p>
                    <p className="font-mono text-[10px] uppercase tracking-wider text-slate-400 mt-0.5">ISO · NIST · HIPAA · MX</p>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 space-y-2.5">
                {slide.bullets.map((b, i) => (
                  <div
                    key={i}
                    className="rounded-2xl bg-white/[0.05] border border-white/[0.10] px-4 py-3 text-xs md:text-sm text-slate-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.10)]"
                  >
                    <RichText text={b} />
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="my-auto py-4 space-y-5">
              <div>
                <h2 className="text-2xl md:text-3xl font-semibold tracking-tight text-white">
                  <RichText text={slide.title} />
                </h2>
                {slide.subtitle && (
                  <p className="mt-1.5 text-sm md:text-base text-slate-300">
                    <RichText text={slide.subtitle} />
                  </p>
                )}
              </div>

              {slide.table && (
                <div className="overflow-x-auto rounded-2xl border border-white/[0.12] bg-slate-950/45 backdrop-blur-md">
                  <table className="w-full text-left border-collapse text-xs md:text-sm">
                    <thead>
                      <tr className="border-b border-white/[0.10] bg-white/[0.06] font-mono text-[11px] uppercase tracking-wider text-sky-200">
                        {slide.table.headers.map((h, i) => (
                          <th key={i} className="py-3 px-4">
                            <RichText text={h} />
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.07]">
                      {slide.table.rows.map((r, ri) => (
                        <tr key={ri} className="hover:bg-white/[0.03] transition-colors">
                          {r.map((cell, ci) => (
                            <td key={ci} className="py-2.5 px-4 text-slate-200">
                              <RichText text={cell} />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {slide.bullets.length > 0 && (
                <div
                  className={`grid gap-2.5 ${
                    !slide.table && slide.bullets.length >= 4 ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'
                  }`}
                >
                  {slide.bullets.map((b, i) => {
                    const [head, ...subItems] = b.split('\n• ');
                    return (
                      <div
                        key={i}
                        className="rounded-2xl bg-white/[0.045] border border-white/[0.10] px-4 py-3 flex items-start gap-3 text-xs md:text-sm text-slate-200 leading-relaxed"
                      >
                        <span className="mt-0.5 h-5 w-5 rounded-lg bg-sky-400/15 border border-sky-300/30 text-sky-200 font-mono text-[10px] flex items-center justify-center shrink-0">
                          {i + 1}
                        </span>
                        <div className="space-y-1.5 flex-1">
                          <div>
                            <RichText text={head} />
                          </div>
                          {subItems.length > 0 && (
                            <ul className="space-y-1 pl-2 border-l border-sky-300/25 text-xs text-slate-300">
                              {subItems.map((sub, si) => (
                                <li key={si} className="pl-2">
                                  <RichText text={sub} />
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {slide.paragraphs.map((p, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl bg-sky-400/10 border border-sky-300/25 px-4 py-3 text-xs md:text-sm text-slate-100 leading-relaxed"
                >
                  <RichText text={p} />
                </div>
              ))}
            </div>
          )}

          {/* Evidence & Shortcut Footer */}
          <div className="pt-3.5 border-t border-white/[0.09] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              {slide.evidenceRefs.map((refPath) => {
                const ev = evidenceLookup.get(refPath);
                const ready = ev?.status === 'disponible';
                return (
                  <span
                    key={refPath}
                    className={`inline-flex items-center gap-1.5 font-mono text-[11px] px-2.5 py-1 rounded-lg border ${
                      ready
                        ? 'border-emerald-300/35 bg-emerald-400/15 text-emerald-100'
                        : 'border-white/[0.10] bg-white/[0.04] text-slate-300'
                    }`}
                  >
                    {ready ? <CheckCircle2 className="h-3 w-3 text-emerald-300" /> : <ImageIcon className="h-3 w-3 text-slate-400" />}
                    {refPath.replace('evidencias/', '')}
                    <span className="text-[10px] opacity-75">{ready ? 'OK' : 'VM'}</span>
                  </span>
                );
              })}
            </div>
            <span className="font-mono text-[11px] text-slate-400">
              ← / → Navegar · N Notas · F Fullscreen · T Cronómetro
            </span>
          </div>
        </article>

        {/* Interactive Slide Filmstrip / Quick Jump */}
        <div className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-1">
          {slides.map((s, idx) => {
            const active = idx === current;
            return (
              <button
                key={s.index}
                type="button"
                onClick={() => setCurrent(idx)}
                className={`flex-1 min-w-[92px] rounded-xl px-2.5 py-2 text-left transition-all border ${
                  active
                    ? 'bg-sky-400/18 border-sky-300/40 text-white shadow-[0_0_18px_-8px_rgba(56,189,248,0.8)]'
                    : 'bg-white/[0.03] border-white/[0.08] text-slate-400 hover:bg-white/[0.07] hover:text-slate-200'
                }`}
              >
                <p className="font-mono text-[10px] uppercase tracking-wider">
                  {String(s.index).padStart(2, '0')}
                </p>
                <p className="text-[11px] font-medium truncate mt-0.5">{s.title}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Presenter Notes Glass Drawer */}
      {showNotes && (
        <aside className="w-full max-w-6xl mx-auto glass-panel rounded-2xl p-4 md:p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl bg-white/[0.035] border border-white/[0.08] p-3.5 space-y-1.5">
            <p className="font-mono text-[11px] uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5" />
              Presentador A · Negocio, Riesgo y Cumplimiento
            </p>
            <p className="text-xs text-slate-200 leading-relaxed">
              {slide.notes.presenterA || 'Sin notas asignadas para esta lámina.'}
            </p>
          </div>
          <div className="rounded-xl bg-white/[0.035] border border-white/[0.08] p-3.5 space-y-1.5">
            <p className="font-mono text-[11px] uppercase tracking-wider text-indigo-300 flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5" />
              Presentador B · Arquitectura, Controles y Demo Técnica
            </p>
            <p className="text-xs text-slate-200 leading-relaxed">
              {slide.notes.presenterB || 'Sin notas asignadas para esta lámina.'}
            </p>
          </div>
        </aside>
      )}
    </div>
  );
};
