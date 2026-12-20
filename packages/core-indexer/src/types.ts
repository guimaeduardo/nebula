import type { ProjectFileKind } from '@nebula/shared';

export type IndexedFileKind = ProjectFileKind;

export interface IndexSourceFile {
  /** Caminho relativo ao projecto, por exemplo `notas/ideia.md`. */
  path: string;
  kind: IndexedFileKind;
  /** Conteúdo em bruto: Markdown ou JSON. */
  content: string;
  modifiedAt?: string;
}

export type LinkStatus = 'resolved' | 'unresolved' | 'ambiguous';

export interface IndexedOutgoingLink {
  raw: string;
  target: string;
  heading: string | null;
  alias: string | null;
  /** Posição dentro do texto onde a ocorrência foi encontrada. */
  start: number;
  end: number;
  /** Campo de origem em artefactos JSON; null em notas. */
  context: string | null;
  status: LinkStatus;
  targetPath: string | null;
  candidates: string[];
}

export interface IndexedBacklink {
  sourcePath: string;
  sourceTitle: string;
  raw: string;
  target: string;
  heading: string | null;
  alias: string | null;
  excerpt: string;
  context: string | null;
}

export type FileIssueCode = 'invalid_json' | 'invalid_schema';

export interface IndexedFileIssue {
  code: FileIssueCode;
  message: string;
}

export interface IndexedFile {
  path: string;
  kind: IndexedFileKind;
  title: string;
  tags: string[];
  outgoing: IndexedOutgoingLink[];
  backlinks: IndexedBacklink[];
  issue: IndexedFileIssue | null;
  modifiedAt?: string;
}

export interface TagSummary {
  tag: string;
  /** Caminhos de ficheiro que contêm a tag, ordenados. */
  filePaths: string[];
  /** Número de ficheiros que contêm a tag. */
  count: number;
}

export interface IndexedCalendarEntry {
  /** Data civil local no formato YYYY-MM-DD. */
  date: string;
  kind: 'note' | 'kanban-card';
  /** Caminho da nota diária ou do `.kanban.json`. */
  sourcePath: string;
  title: string;
  cardId: string | null;
  tags: string[];
}

export type GraphNodeKind = IndexedFileKind;
export type GraphEdgeKind = 'wikilink' | 'note-ref' | 'linked-note';

export interface GraphNode {
  /** Caminho relativo ao projeto, usado como identidade estável. */
  id: string;
  path: string;
  title: string;
  kind: GraphNodeKind;
  tags: string[];
  /** Número de vizinhos únicos no grafo completo. */
  degree: number;
}

/**
 * Conexão não direcionada entre dois ficheiros. Referências mútuas ou
 * repetidas são agregadas neste mesmo registo.
 */
export interface GraphEdge {
  id: string;
  a: string;
  b: string;
  kinds: GraphEdgeKind[];
  count: number;
}

export interface ProjectGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface ProjectIndexSnapshot {
  files: IndexedFile[];
  tags: TagSummary[];
  calendarEntries: IndexedCalendarEntry[];
  graph: ProjectGraph;
}
