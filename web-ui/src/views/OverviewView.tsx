import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Cpu,
  HardDrive,
  Network,
  Scale,
  Server,
  Shield,
  Terminal
} from 'lucide-react';
import type { EvidencesStatus, RouteId } from '../types';

interface OverviewViewProps {
  evidences: EvidencesStatus;
  onNavigate: (route: RouteId) => void;
}

interface TopologyNode {
  id: 'red-soc' | 'bridge-tap' | 'dc-clinic' | 'ws-legacy';
  label: string;
  ip: string;
  role: string;
  os: string;
  services: string[];
  scripts: string[];
  controls: string[];
}

const TOPOLOGY_NODES: TopologyNode[] = [
  {
    id: 'red-soc',
    label: 'RED-SOC-01',
    ip: '192.168.56.30',
    role: 'Estación SOC, QA y Auditoría',
    os: 'Linux (Docker + Postman + Burp + Terraform + PS 7)',
    services: ['Snort IDS (host mode)', 'Perfil ELK opcional (ES/Kibana/Filebeat)', 'Colección Postman v2.1', 'Suite Terraform offline'],
    scripts: ['soc-defensa/snort-elk/docker-compose.yml', 'api-clinica/postman/clinica_api_tests.json', 'iac/azure-policy/tests/policy_offline.tftest.hcl'],
    controls: ['C08 (Policy-as-Code)', 'C09 (Snort/ELK)', 'Validación QA v1 vs v2']
  },
  {
    id: 'bridge-tap',
    label: 'BRIDGE / TAP 192.168.56.0/24',
    ip: 'virbr0 · Air-Gapped',
    role: 'Segmento Aislado con Espejo de Tráfico',
    os: 'Hipervisor Host-Only / Red Interna (sin salida a Internet)',
    services: ['Captura promiscua para Snort (NET_ADMIN/NET_RAW)', 'Aislamiento L2/L3 sin conectividad cloud'],
    scripts: ['soc-defensa/snort-elk/snort/local.rules', 'soc-defensa/snort-elk/snort/snort.conf'],
    controls: [
      'SID 1000001 (SQLi HTTP)',
      'SID 1000002 (IDOR HTTP)',
      'SID 1000003 (SMBv1/MS17-010)',
      'SID 1000004 (HTTP texto claro)',
      'SID 1000005 (Ráfagas TCP/443)'
    ]
  },
  {
    id: 'dc-clinic',
    label: 'DC-CLINIC-01',
    ip: '192.168.56.10',
    role: 'Controlador de Dominio + API + BD + Respaldo',
    os: 'Windows Server 2019 (build 17763)',
    services: [
      'AD DS (clinica.local)',
      'IIS + URL Rewrite / ARR + Sensor L7 Post-TLS (v2_security_events.jsonl)',
      'SQL Server 2019 Express (ClinicaDB)',
      'Windows Defender Firewall + SCHANNEL TLS 1.2+',
      'Veeam Agent FREE',
      'Honeytoken D3-DF Watcher (Changed/Renamed/Deleted)'
    ],
    scripts: [
      'iac/windows-dsc/Harden-Server2019.ps1',
      'iac/compliance-local/Auditar-Politicas.ps1',
      'api-clinica/v2-hardened/src/server.js',
      'soc-defensa/innovacion-d3fend/Honeytoken-Watcher.ps1',
      'soc-defensa/playbooks/Playbook-Contencion.ps1',
      'soc-defensa/playbooks/Validar-Integridad.ps1'
    ],
    controls: ['C01–C07 (API, TLS, Firewall, Auditoría)', 'C10 (Contención NIC/FW/AD)', 'C11–C12 (Veeam + SHA-256)', 'C13 (MITRE D3FEND D3-DF)']
  },
  {
    id: 'ws-legacy',
    label: 'WS-LEGACY-01',
    ip: '192.168.56.20',
    role: 'Estación Cliente / Nodo Legado (Opcional)',
    os: 'Windows cliente unido a clinica.local',
    services: ['Cliente autorizado para SYSVOL / NETLOGON (TCP 445)', 'Contraste de parches y SMBv1 frente al DC'],
    scripts: ['iac/windows-dsc/Harden-Server2019.ps1 (-SmbAllowedIPv4)'],
    controls: ['C05 (Restricción TCP/445 preservando SYSVOL)', 'Evidencia 06 (Inventario SMBv1)']
  }
];

const RUBRIC_ITEMS: Array<{
  id: string;
  title: string;
  points: number;
  evidences: string;
  route: RouteId;
  routeLabel: string;
}> = [
  {
    id: '01',
    title: 'Arquitectura segura, Hardening Windows e API REST v1/v2',
    points: 30,
    evidences: '01–06',
    route: '/controles',
    routeLabel: 'Ver Controles'
  },
  {
    id: '02',
    title: 'Monitoreo SOC (Snort/ELK), Contención y Recuperación SHA-256',
    points: 25,
    evidences: '07, 08, 10–12',
    route: '/simulacro',
    routeLabel: 'Ver Simulacro'
  },
  {
    id: '03',
    title: 'Cumplimiento multi-marco e IaC / Auditoría local',
    points: 20,
    evidences: '13, 14',
    route: '/cumplimiento',
    routeLabel: 'Ver Cumplimiento'
  },
  {
    id: '04',
    title: 'Innovación defensiva MITRE D3FEND (D3-DF + SOAR ligero)',
    points: 15,
    evidences: '09–11',
    route: '/simulacro',
    routeLabel: 'Ver D3FEND'
  },
  {
    id: '05',
    title: 'Documentación técnica, Guía Operativa y Presentación Ejecutiva',
    points: 10,
    evidences: 'Todas (14)',
    route: '/presentacion',
    routeLabel: 'Abrir Slides'
  }
];

export const OverviewView: React.FC<OverviewViewProps> = ({ evidences, onNavigate }) => {
  const [selectedNodeId, setSelectedNodeId] = useState<TopologyNode['id']>('dc-clinic');
  const selectedNode = TOPOLOGY_NODES.find((n) => n.id === selectedNodeId) ?? TOPOLOGY_NODES[2];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="border-b border-[#27272A] pb-6 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-[#71717A]">
            LSTI2318 · LABORATORIO 100% LOCAL (AIR-GAPPED)
          </p>
          <h1 className="mt-2 text-2xl md:text-3xl font-semibold tracking-tight text-[#FAFAFA]">
            Aegis Clinical SOC
          </h1>
          <p className="mt-2 text-sm text-[#A1A1AA] max-w-2xl">
            Arquitectura Defensiva, Respuesta a Incidentes y Cumplimiento Clínico — Windows Server 2019,
            API endurecida con telemetría L7 post-TLS, Snort/ELK, MITRE D3FEND y cumplimiento multi-marco.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/presentacion')}
          className="inline-flex items-center gap-2 border border-[#FAFAFA] bg-[#FAFAFA] px-4 py-2 text-xs font-mono uppercase tracking-wider text-[#09090B] hover:bg-[#D4D4D8] transition-colors self-start"
        >
          Modo Presentación
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="border border-[#27272A] bg-[#111113] p-5">
          <div className="flex items-center justify-between text-[#A1A1AA]">
            <span className="font-mono text-xs uppercase tracking-wider">Pruebas Automatizadas</span>
            <CheckCircle2 className="h-4 w-4 text-[#FAFAFA]" />
          </div>
          <p className="mt-3 font-mono text-3xl font-semibold text-[#FAFAFA]">27 / 27</p>
          <p className="mt-2 text-xs text-[#A1A1AA]">
            Terraform (4) · PS 5.1/7+ (15) · Node QA (8)
          </p>
        </div>

        <div className="border border-[#27272A] bg-[#111113] p-5">
          <div className="flex items-center justify-between text-[#A1A1AA]">
            <span className="font-mono text-xs uppercase tracking-wider">Contención D3FEND</span>
            <Clock className="h-4 w-4 text-[#FAFAFA]" />
          </div>
          <p className="mt-3 font-mono text-3xl font-semibold text-[#FAFAFA]">&lt; 300 ms</p>
          <p className="mt-2 font-mono text-[11px] text-[#A1A1AA]">
            Benchmark Sandbox (3 eventos) · VM: Pendiente
          </p>
        </div>

        <div className="border border-[#27272A] bg-[#111113] p-5">
          <div className="flex items-center justify-between text-[#A1A1AA]">
            <span className="font-mono text-xs uppercase tracking-wider">Marcos Normativos</span>
            <Scale className="h-4 w-4 text-[#FAFAFA]" />
          </div>
          <p className="mt-3 font-mono text-3xl font-semibold text-[#FAFAFA]">4</p>
          <p className="mt-2 text-xs text-[#A1A1AA]">
            ISO 27001 · NIST 800-53 · HIPAA · LFPDPPP
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigate('/evidencias')}
          className="text-left border border-[#27272A] bg-[#111113] p-5 hover:border-[#52525B] transition-colors"
        >
          <div className="flex items-center justify-between text-[#A1A1AA]">
            <span className="font-mono text-xs uppercase tracking-wider">Evidencias de VM</span>
            <HardDrive className="h-4 w-4 text-[#FAFAFA]" />
          </div>
          <p className="mt-3 font-mono text-3xl font-semibold text-[#FAFAFA]">
            {evidences.disponibles} / {evidences.total}
          </p>
          <p className="mt-2 font-mono text-xs text-[#A1A1AA]">
            {evidences.disponibles === 0
              ? 'Sincronizado en vivo · Pendiente captura en VM'
              : `${evidences.pendientes} pendientes de captura`}
          </p>
        </button>
      </div>

      {/* Interactive Topology Diagram */}
      <section className="border border-[#27272A] bg-[#111113]">
        <div className="border-b border-[#27272A] px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-2">
            <Network className="h-4 w-4 text-[#FAFAFA]" />
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[#FAFAFA]">
              Topología Interactiva · Red Aislada 192.168.56.0/24
            </h2>
          </div>
          <span className="font-mono text-xs text-[#71717A]">
            Haz clic en cada nodo para inspeccionar servicios, scripts IaC y controles
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* SVG Diagram */}
          <div className="lg:col-span-7 p-6 border-b lg:border-b-0 lg:border-r border-[#27272A] bg-[#09090B]">
            <svg
              viewBox="0 0 680 320"
              className="w-full h-auto"
              role="img"
              aria-label="Diagrama interactivo de la red aislada 192.168.56.0/24"
            >
              {/* Outer air-gapped boundary */}
              <rect
                x="12"
                y="12"
                width="656"
                height="296"
                fill="none"
                stroke="#27272A"
                strokeDasharray="6 4"
              />
              <text x="26" y="34" fill="#71717A" fontSize="11" fontFamily="monospace">
                RED VIRTUAL AISLADA (AIR-GAPPED) · 192.168.56.0/24 · SIN SALIDA CLOUD
              </text>

              {/* Connecting lines */}
              <line x1="185" y1="160" x2="255" y2="160" stroke="#52525B" strokeWidth="1.5" />
              <line x1="425" y1="130" x2="480" y2="105" stroke="#52525B" strokeWidth="1.5" />
              <line x1="425" y1="190" x2="480" y2="225" stroke="#52525B" strokeWidth="1.5" />

              {/* Node: RED-SOC-01 */}
              <g
                onClick={() => setSelectedNodeId('red-soc')}
                className="cursor-pointer"
              >
                <rect
                  x="30"
                  y="112"
                  width="155"
                  height="96"
                  fill={selectedNodeId === 'red-soc' ? '#FAFAFA' : '#111113'}
                  stroke={selectedNodeId === 'red-soc' ? '#FAFAFA' : '#3F3F46'}
                  strokeWidth="1.5"
                />
                <text
                  x="44"
                  y="138"
                  fill={selectedNodeId === 'red-soc' ? '#09090B' : '#FAFAFA'}
                  fontSize="12"
                  fontWeight="600"
                  fontFamily="monospace"
                >
                  RED-SOC-01
                </text>
                <text
                  x="44"
                  y="156"
                  fill={selectedNodeId === 'red-soc' ? '#27272A' : '#A1A1AA'}
                  fontSize="10"
                  fontFamily="monospace"
                >
                  192.168.56.30
                </text>
                <text
                  x="44"
                  y="176"
                  fill={selectedNodeId === 'red-soc' ? '#3F3F46' : '#71717A'}
                  fontSize="10"
                >
                  Snort · ELK · QA
                </text>
                <text
                  x="44"
                  y="192"
                  fill={selectedNodeId === 'red-soc' ? '#3F3F46' : '#71717A'}
                  fontSize="10"
                >
                  Postman · Terraform
                </text>
              </g>

              {/* Node: Bridge / TAP */}
              <g
                onClick={() => setSelectedNodeId('bridge-tap')}
                className="cursor-pointer"
              >
                <rect
                  x="255"
                  y="112"
                  width="170"
                  height="96"
                  fill={selectedNodeId === 'bridge-tap' ? '#FAFAFA' : '#111113'}
                  stroke={selectedNodeId === 'bridge-tap' ? '#FAFAFA' : '#3F3F46'}
                  strokeWidth="1.5"
                />
                <text
                  x="269"
                  y="138"
                  fill={selectedNodeId === 'bridge-tap' ? '#09090B' : '#FAFAFA'}
                  fontSize="11.5"
                  fontWeight="600"
                  fontFamily="monospace"
                >
                  BRIDGE / TAP
                </text>
                <text
                  x="269"
                  y="156"
                  fill={selectedNodeId === 'bridge-tap' ? '#27272A' : '#A1A1AA'}
                  fontSize="10"
                  fontFamily="monospace"
                >
                  virbr0 (promisc)
                </text>
                <text
                  x="269"
                  y="176"
                  fill={selectedNodeId === 'bridge-tap' ? '#3F3F46' : '#71717A'}
                  fontSize="10"
                >
                  Espejo L2 · Snort IDS
                </text>
                <text
                  x="269"
                  y="192"
                  fill={selectedNodeId === 'bridge-tap' ? '#3F3F46' : '#71717A'}
                  fontSize="10"
                >
                  SID 1000001–1000005
                </text>
              </g>

              {/* Node: DC-CLINIC-01 */}
              <g
                onClick={() => setSelectedNodeId('dc-clinic')}
                className="cursor-pointer"
              >
                <rect
                  x="480"
                  y="54"
                  width="170"
                  height="112"
                  fill={selectedNodeId === 'dc-clinic' ? '#FAFAFA' : '#111113'}
                  stroke={selectedNodeId === 'dc-clinic' ? '#FAFAFA' : '#3F3F46'}
                  strokeWidth="1.5"
                />
                <text
                  x="494"
                  y="78"
                  fill={selectedNodeId === 'dc-clinic' ? '#09090B' : '#FAFAFA'}
                  fontSize="12"
                  fontWeight="600"
                  fontFamily="monospace"
                >
                  DC-CLINIC-01
                </text>
                <text
                  x="494"
                  y="95"
                  fill={selectedNodeId === 'dc-clinic' ? '#27272A' : '#A1A1AA'}
                  fontSize="10"
                  fontFamily="monospace"
                >
                  192.168.56.10
                </text>
                <text
                  x="494"
                  y="115"
                  fill={selectedNodeId === 'dc-clinic' ? '#3F3F46' : '#71717A'}
                  fontSize="10"
                >
                  AD DS · IIS · SQL Expr
                </text>
                <text
                  x="494"
                  y="131"
                  fill={selectedNodeId === 'dc-clinic' ? '#3F3F46' : '#71717A'}
                  fontSize="10"
                >
                  Firewall · TLS 1.2+
                </text>
                <text
                  x="494"
                  y="147"
                  fill={selectedNodeId === 'dc-clinic' ? '#3F3F46' : '#71717A'}
                  fontSize="10"
                >
                  Veeam · Honeytoken
                </text>
              </g>

              {/* Node: WS-LEGACY-01 */}
              <g
                onClick={() => setSelectedNodeId('ws-legacy')}
                className="cursor-pointer"
              >
                <rect
                  x="480"
                  y="192"
                  width="170"
                  height="88"
                  fill={selectedNodeId === 'ws-legacy' ? '#FAFAFA' : '#111113'}
                  stroke={selectedNodeId === 'ws-legacy' ? '#FAFAFA' : '#3F3F46'}
                  strokeWidth="1.5"
                />
                <text
                  x="494"
                  y="216"
                  fill={selectedNodeId === 'ws-legacy' ? '#09090B' : '#FAFAFA'}
                  fontSize="12"
                  fontWeight="600"
                  fontFamily="monospace"
                >
                  WS-LEGACY-01
                </text>
                <text
                  x="494"
                  y="234"
                  fill={selectedNodeId === 'ws-legacy' ? '#27272A' : '#A1A1AA'}
                  fontSize="10"
                  fontFamily="monospace"
                >
                  192.168.56.20
                </text>
                <text
                  x="494"
                  y="254"
                  fill={selectedNodeId === 'ws-legacy' ? '#3F3F46' : '#71717A'}
                  fontSize="10"
                >
                  SYSVOL SMB permitido
                </text>
              </g>
            </svg>
          </div>

          {/* Inspector Panel */}
          <div className="lg:col-span-5 p-5 space-y-4">
            <div className="flex items-start justify-between border-b border-[#27272A] pb-3">
              <div>
                <p className="font-mono text-xs text-[#71717A]">{selectedNode.ip}</p>
                <h3 className="text-base font-semibold text-[#FAFAFA]">{selectedNode.label}</h3>
                <p className="text-xs text-[#A1A1AA] mt-0.5">{selectedNode.role}</p>
              </div>
              <Server className="h-4 w-4 text-[#A1A1AA]" />
            </div>

            <div>
              <p className="font-mono text-[11px] uppercase tracking-wider text-[#71717A] mb-1.5">
                Sistema / Plataforma
              </p>
              <p className="text-xs text-[#D4D4D8]">{selectedNode.os}</p>
            </div>

            <div>
              <p className="font-mono text-[11px] uppercase tracking-wider text-[#71717A] mb-1.5 flex items-center gap-1.5">
                <Cpu className="h-3 w-3" /> Servicios Activos
              </p>
              <ul className="space-y-1 text-xs text-[#D4D4D8]">
                {selectedNode.services.map((s) => (
                  <li key={s} className="flex items-start gap-2">
                    <span className="text-[#71717A]">—</span>
                    <span>{s}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <p className="font-mono text-[11px] uppercase tracking-wider text-[#71717A] mb-1.5 flex items-center gap-1.5">
                <Terminal className="h-3 w-3" /> Scripts / Artefactos IaC
              </p>
              <div className="flex flex-wrap gap-1.5">
                {selectedNode.scripts.map((sc) => (
                  <code
                    key={sc}
                    className="font-mono text-[11px] bg-[#09090B] border border-[#27272A] px-2 py-0.5 text-[#D4D4D8]"
                  >
                    {sc}
                  </code>
                ))}
              </div>
            </div>

            <div>
              <p className="font-mono text-[11px] uppercase tracking-wider text-[#71717A] mb-1.5 flex items-center gap-1.5">
                <Shield className="h-3 w-3" /> Controles Asociados
              </p>
              <div className="flex flex-wrap gap-1.5">
                {selectedNode.controls.map((c) => (
                  <span
                    key={c}
                    className="text-[11px] border border-[#3F3F46] px-2 py-0.5 text-[#FAFAFA]"
                  >
                    {c}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Rubric Coverage Map */}
      <section className="border border-[#27272A] bg-[#111113]">
        <div className="border-b border-[#27272A] px-5 py-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[#FAFAFA]">
            Mapa de Cobertura de Rúbrica
          </h2>
          <span className="font-mono text-xs text-[#FAFAFA] border border-[#3F3F46] px-2 py-0.5">
            TOTAL: 100 PTS
          </span>
        </div>

        <div className="divide-y divide-[#27272A]">
          {RUBRIC_ITEMS.map((item) => (
            <div
              key={item.id}
              className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#18181B] transition-colors"
            >
              <div className="flex items-start gap-4">
                <span className="font-mono text-xs text-[#71717A] pt-0.5">{item.id}</span>
                <div>
                  <p className="text-sm text-[#FAFAFA] font-medium">{item.title}</p>
                  <p className="font-mono text-xs text-[#71717A] mt-0.5">
                    Evidencias vinculadas: {item.evidences}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-4 self-end sm:self-center">
                <span className="font-mono text-sm font-semibold text-[#FAFAFA]">
                  {item.points} pts
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate(item.route)}
                  className="inline-flex items-center gap-1.5 border border-[#3F3F46] px-3 py-1 font-mono text-xs text-[#FAFAFA] hover:bg-[#FAFAFA] hover:text-[#09090B] transition-colors"
                >
                  {item.routeLabel}
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
