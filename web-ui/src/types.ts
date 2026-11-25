export type RouteId =
  | '/'
  | '/controles'
  | '/simulacro'
  | '/cumplimiento'
  | '/evidencias'
  | '/presentacion';

export interface MatrizRow {
  id: string;
  control: string;
  entrega: string;
  iso27001: string;
  nist80053: string;
  hipaa: string;
  lfpdppp: string;
  criterio: string;
  evidencias: string[];
  resultado: string;
}

export interface EvidenceItem {
  id: string;
  numero: string;
  filename: string;
  repoPath: string;
  publicUrl: string;
  descripcion: string;
  bloqueGuia: string;
  status: 'disponible' | 'pendiente';
  sizeBytes: number;
}

export interface EvidencesStatus {
  generatedAt: string;
  total: number;
  disponibles: number;
  pendientes: number;
  items: EvidenceItem[];
}

export interface SnortRule {
  sid: number;
  msg: string;
  classtype: string;
  metadata: string;
  header: string;
  raw: string;
}

export interface AuditControl {
  id: string;
  control: string;
  iso27001: string;
  nist80053: string;
}

export interface SlideData {
  index: number;
  title: string;
  subtitle: string;
  bullets: string[];
  table: {
    headers: string[];
    rows: string[][];
  } | null;
  paragraphs: string[];
  evidenceRefs: string[];
  notes: {
    duration: string;
    presenterA: string;
    presenterB: string;
  };
}
