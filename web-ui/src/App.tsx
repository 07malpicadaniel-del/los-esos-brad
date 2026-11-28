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
    <div className="min-h-screen bg-[#09090B] text-[#FAFAFA] flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="lg:w-64 lg:shrink-0 border-b lg:border-b-0 lg:border-r border-[#27272A] bg-[#111113] flex flex-col justify-between">
        <div>
          <div className="px-5 py-5 border-b border-[#27272A]">
            <div className="flex items-center gap-2.5">
              <Shield className="h-4 w-4 text-[#FAFAFA]" />
              <span className="font-mono text-sm font-semibold tracking-tight text-[#FAFAFA]">
                Aegis Clinical SOC
              </span>
            </div>
            <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.18em] text-[#71717A]">
              LSTI2318 · 100% LOCAL
            </p>
          </div>

          <nav className="p-2 flex lg:flex-col gap-1 overflow-x-auto" aria-label="Navegación principal">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = route === item.route;
              return (
                <button
                  key={item.route}
                  type="button"
                  onClick={() => navigate(item.route)}
                  className={`flex items-center justify-between gap-3 px-3 py-2.5 text-left text-xs transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#FAFAFA] text-[#09090B] font-semibold'
                      : 'text-[#A1A1AA] hover:bg-[#18181B] hover:text-[#FAFAFA]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{item.label}</span>
                  </span>
                  <kbd
                    className={`hidden lg:inline-block font-mono text-[10px] px-1.5 py-0.5 border ${
                      active
                        ? 'border-[#27272A] text-[#09090B]'
                        : 'border-[#27272A] text-[#71717A]'
                    }`}
                  >
                    {item.shortcut}
                  </kbd>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="hidden lg:block p-4 border-t border-[#27272A] space-y-1.5 font-mono text-[11px] text-[#71717A]">
          <div className="flex items-center justify-between">
            <span>RED AISLADA</span>
            <span className="text-[#D4D4D8]">192.168.56.0/24</span>
          </div>
          <div className="flex items-center justify-between">
            <span>EVIDENCIAS VM</span>
            <span className="text-[#FAFAFA]">
              {evidences.disponibles}/{evidences.total}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>ATAJOS</span>
            <span className="text-[#D4D4D8]">Teclas 1–6</span>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 px-5 py-6 md:px-10 md:py-8">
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
