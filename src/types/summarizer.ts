export type WorkspaceSection = 'documents' | 'videos';

export type AudienceLens = 'executive' | 'legal' | 'analyst';

export interface KnowledgeNode {
  id: string;
  label: string;
  category: 'core' | 'financial' | 'risk' | 'strategy' | 'technical';
  weight: number; // 1 to 10
  summary: string;
  citationRef: string;
}

export interface KnowledgeEdge {
  source: string;
  target: string;
  relation: string;
}

export interface KnowledgeGraphData {
  nodes: KnowledgeNode[];
  edges: KnowledgeEdge[];
}

export interface RedFlagItem {
  id: string;
  severity: 'high' | 'medium' | 'low';
  clauseTitle: string;
  summary: string;
  recommendation: string;
  citationRef: string;
  topicTags: string[];
}

export interface KeyTakeaway {
  id: string;
  title: string;
  detail: string;
  citationRef: string;
  topicTags: string[];
}

export interface ExtractedTable {
  id: string;
  title: string;
  subtitle: string;
  sourceRef: string;
  headers: string[];
  rows: (string | number)[][];
  chartable?: {
    labelColumnIndex: number;
    valueColumnIndices: number[];
    unit?: string;
  };
}

export interface SourceSegment {
  id: string;
  refLabel: string; // e.g., "Page 4", "Slide 7", "P&L!D14"
  title: string;
  content: string;
  highlightSnippet?: string;
}

export interface QACitation {
  label: string; // e.g., "Page 4", "Q4_P&L!D14", "08:42"
  refId: string;
  timestampSeconds?: number;
}

export interface QAMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations: QACitation[];
  createdAt: string;
}

export interface LensSnapshot {
  executiveSummary: string;
  keyTakeaways: KeyTakeaway[];
  redFlags: RedFlagItem[];
  knowledgeGraph: KnowledgeGraphData;
}

export interface DocumentAnalysisResult {
  id: string;
  fileName: string;
  fileType: 'pdf' | 'docx' | 'pptx' | 'xlsx' | 'csv';
  fileSizeLabel: string;
  lens: AudienceLens;
  analyzedAt: string;
  executiveSummary: string;
  keyTakeaways: KeyTakeaway[];
  redFlags: RedFlagItem[];
  extractedTables: ExtractedTable[];
  knowledgeGraph: KnowledgeGraphData;
  sourceSegments: SourceSegment[];
  lensCache?: Partial<Record<AudienceLens, LensSnapshot>>;
  qaHistory: QAMessage[];
  isPreset?: boolean;
  rawContextForChat?: string;
}

export interface VideoChapter {
  id: string;
  timestamp: string;
  startSeconds: number;
  title: string;
  summary: string;
  keyQuote?: string;
  topicTags: string[];
}

export interface VideoActionItem {
  id: string;
  owner: string;
  item: string;
  type: 'decision' | 'action';
  priority: 'high' | 'medium' | 'low';
  timestamp: string;
  startSeconds: number;
  topicTags: string[];
}

export interface VideoAnalysisResult {
  id: string;
  title: string;
  sourceType: 'url' | 'upload' | 'preset';
  sourceUrl?: string;
  durationLabel: string;
  durationSeconds: number;
  analyzedAt: string;
  executiveSummary: string;
  chapters: VideoChapter[];
  extractedTables: ExtractedTable[];
  actionItems: VideoActionItem[];
  knowledgeGraph: KnowledgeGraphData;
  qaHistory: QAMessage[];
  isPreset?: boolean;
  transcriptContext?: string;
}

export interface ExportSectionsConfig {
  includeSummary: boolean;
  includeTables: boolean;
  includeRedFlags: boolean;
  includeActionItems: boolean;
  includeQaLog: boolean;
}
