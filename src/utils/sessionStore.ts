import type {
  DocumentAnalysisResult,
  ExportSectionsConfig,
  VideoAnalysisResult,
} from '../types/summarizer';

const DOC_HISTORY_KEY = 'ai_summarizer_doc_history_v1';
const VIDEO_HISTORY_KEY = 'ai_summarizer_video_history_v1';
const EXPORT_PREFS_KEY = 'ai_summarizer_export_prefs_v1';

export const DEFAULT_EXPORT_SECTIONS: ExportSectionsConfig = {
  includeSummary: true,
  includeTables: true,
  includeRedFlags: true,
  includeActionItems: true,
  includeQaLog: true,
};

export function loadDocHistory(): DocumentAnalysisResult[] {
  try {
    const raw = localStorage.getItem(DOC_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveDocHistory(items: DocumentAnalysisResult[]): void {
  try {
    // Strip oversized rawContextForChat on older items to stay safely inside quota
    const trimmed = items.slice(0, 8).map((item, idx) => ({
      ...item,
      rawContextForChat: idx < 3 ? item.rawContextForChat?.slice(0, 32000) : undefined,
    }));
    localStorage.setItem(DOC_HISTORY_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadVideoHistory(): VideoAnalysisResult[] {
  try {
    const raw = localStorage.getItem(VIDEO_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveVideoHistory(items: VideoAnalysisResult[]): void {
  try {
    const trimmed = items.slice(0, 8).map((item, idx) => ({
      ...item,
      transcriptContext: idx < 3 ? item.transcriptContext?.slice(0, 20000) : undefined,
    }));
    localStorage.setItem(VIDEO_HISTORY_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadExportPrefs(): ExportSectionsConfig {
  try {
    const raw = localStorage.getItem(EXPORT_PREFS_KEY);
    if (!raw) return DEFAULT_EXPORT_SECTIONS;
    return { ...DEFAULT_EXPORT_SECTIONS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_EXPORT_SECTIONS;
  }
}

export function saveExportPrefs(prefs: ExportSectionsConfig): void {
  try {
    localStorage.setItem(EXPORT_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore
  }
}
