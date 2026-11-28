import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  FolderKanban,
  LayoutDashboard,
  Lock,
  Presentation,
  Scale,
  Shield
} from 'lucide-react';
import type {
  AuditControl,
  EvidencesStatus,
  MatrizRow,
  RouteId,
  SlideData,
  SnortRule
} from './types';

import matrizJson from './data/matriz.json';
import evidencesJson from './data/evidencias_status.json';
import snortRulesJson from './data/snort_rules.json';
import auditControlsJson from './data/audit_controls.json';
import slidesJson from './data/slides.json';

import { OverviewView } from './views/OverviewView';
import { ControlsView } from './views/ControlsView';
import { SimulacroView } from './views/SimulacroView';
import { ComplianceView } from './views/ComplianceView';
import { EvidencesView } from './views/EvidencesView';
import { PresentationView } from './views/PresentationView';

const NAV_ITEMS: Array<{
  route: RouteId;
  shortcut: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { route: '/', shortcut: '1', label: 'Resumen Ejecutivo', icon: LayoutDashboard },
  { route: '/controles', shortcut: '2', label: 'Controles, API e IaC', icon: Lock },
  { route: '/simulacro', shortcut: '3', label: 'Simulacro & D3FEND', icon: Activity },
  { route: '/cumplimiento', shortcut: '4', label: 'Cumplimiento', icon: Scale },
  { route: '/evidencias', shortcut: '5', label: 'Galería Evidencias', icon: FolderKanban },
  { route: '/presentacion', shortcut: '6', label: 'Presentación', icon: Presentation }
];

const VALID_ROUTES = new Set<RouteId>(NAV_ITEMS.map((i) => i.route));

function readRouteFromHash(): RouteId {
  const raw = window.location.hash.replace(/^#/, '') || '/';
  return VALID_ROUTES.has(raw as RouteId) ? (raw as RouteId) : '/';
}

export default function App() {
  const [route, setRoute] = useState<RouteId>(() => readRouteFromHash());

  const matriz = matrizJson as MatrizRow[];
  const evidences = evidencesJson as EvidencesStatus;
  const snortRules = snortRulesJson as SnortRule[];
  const auditControls = auditControlsJson as AuditControl[];
  const slides = slidesJson as SlideData[];

  const navigate = useCallback((next: RouteId) => {
    setRoute(next);
    window.location.hash = next === '/' ? '' : `#${next}`;
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  useEffect(() => {
    const onHashChange = () => setRoute(readRouteFromHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const match = NAV_ITEMS.find((item) => item.shortcut === e.key);
      if (match) {
        e.preventDefault();
        navigate(match.route);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigate]);

  return (
    <div className="min-h-screen aegis-ambient-bg text-slate-50 relative flex flex-col lg:flex-row">
      {/* Orbes decorativos suaves fijos */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden -z-10" aria-hidden="true">
        <div className="absolute -top-32 -left-24 h-96 w-96 rounded-full bg-sky-500/15 blur-[130px]" />
        <div className="absolute top-1/3 -right-24 h-[28rem] w-[28rem] rounded-full bg-indigo-500/14 blur-[140px]" />
        <div className="absolute -bottom-32 left-1/3 h-80 w-80 rounded-full bg-emerald-400/10 blur-[130px]" />
      </div>

      {/* Floating Glass Sidebar */}
      <aside className="lg:w-72 lg:shrink-0 p-3 lg:p-4 lg:sticky lg:top-0 lg:h-screen flex flex-col">
        <div className="glass-panel rounded-2xl flex-1 flex flex-col justify-between overflow-hidden">
          <div>
            <div className="px-5 py-5 border-b border-white/[0.08]">
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-xl bg-sky-400/15 border border-sky-300/30 flex items-center justify-center shadow-[0_0_20px_rgba(56,189,248,0.2)]">
                  <Shield className="h-4 w-4 text-sky-300" />
                </div>
                <div>
                  <span className="font-semibold text-sm tracking-tight text-white block">
                    Aegis Clinical SOC
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate-400">
                    LSTI2318 · 100% LOCAL
                  </span>
                </div>
              </div>
            </div>

            <nav className="p-2.5 flex lg:flex-col gap-1.5 overflow-x-auto" aria-label="Navegación principal">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = route === item.route;
                return (
                  <button
                    key={item.route}
                    type="button"
                    onClick={() => navigate(item.route)}
                    className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-left text-xs transition-all whitespace-nowrap ${
                      active
                        ? 'bg-white/[0.14] text-white font-semibold border border-white/[0.20] shadow-[inset_0_1px_0_rgba(255,255,255,0.22),0_8px_24px_-12px_rgba(56,189,248,0.45)]'
                        : 'text-slate-300 border border-transparent hover:bg-white/[0.06] hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-sky-300' : 'text-slate-400'}`} />
                      <span>{item.label}</span>
                    </span>
                    <kbd
                      className={`hidden lg:inline-block font-mono text-[10px] px-1.5 py-0.5 rounded-md border ${
                        active
                          ? 'border-sky-300/40 bg-sky-400/15 text-sky-200'
                          : 'border-white/[0.08] bg-white/[0.03] text-slate-500'
                      }`}
                    >
                      {item.shortcut}
                    </kbd>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="hidden lg:block p-4 m-2.5 rounded-xl bg-white/[0.03] border border-white/[0.07] space-y-2 font-mono text-[11px] text-slate-400">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]" />
                RED AISLADA
              </span>
              <span className="text-slate-200">192.168.56.0/24</span>
            </div>
            <div className="flex items-center justify-between">
              <span>EVIDENCIAS VM</span>
              <span className="text-sky-200 font-semibold">
                {evidences.disponibles}/{evidences.total}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>ATAJOS</span>
              <span className="text-slate-300">Teclas 1–6</span>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 px-4 py-5 md:px-8 md:py-7">
        <div className="max-w-7xl mx-auto">
          {route === '/' && <OverviewView evidences={evidences} onNavigate={navigate} />}
          {route === '/controles' && <ControlsView auditControls={auditControls} />}
          {route === '/simulacro' && <SimulacroView snortRules={snortRules} />}
          {route === '/cumplimiento' && <ComplianceView matriz={matriz} onNavigate={navigate} />}
          {route === '/evidencias' && <EvidencesView evidences={evidences} />}
          {route === '/presentacion' && <PresentationView slides={slides} evidences={evidences} />}
        </div>
      </main>
    </div>
  );
}
