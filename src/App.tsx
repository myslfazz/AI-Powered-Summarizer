import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, FileText, Film, X } from 'lucide-react';
import { DOCUMENT_PRESETS, VIDEO_PRESETS } from './data/presets';
import type {
  DocumentAnalysisResult,
  ExportSectionsConfig,
  VideoAnalysisResult,
  WorkspaceSection,
} from './types/summarizer';
import {
  loadDocHistory,
  loadExportPrefs,
  loadVideoHistory,
  saveDocHistory,
  saveExportPrefs,
  saveVideoHistory,
} from './utils/sessionStore';
import { DocumentAnalyzerSection } from './components/DocumentAnalyzerSection';
import { VideoIntelligenceSection } from './components/VideoIntelligenceSection';
import { ExecutiveBriefModal } from './components/DownloadCenter';

export default function App() {
  const [section, setSection] = useState<WorkspaceSection>('documents');

  const [recentDocs, setRecentDocs] = useState<DocumentAnalysisResult[]>(() => {
    const stored = loadDocHistory();
    return stored.length > 0 ? stored : DOCUMENT_PRESETS;
  });
  const [activeDoc, setActiveDoc] = useState<DocumentAnalysisResult>(() => {
    const stored = loadDocHistory();
    return stored[0] || DOCUMENT_PRESETS[0];
  });

  const [recentVideos, setRecentVideos] = useState<VideoAnalysisResult[]>(() => {
    const stored = loadVideoHistory();
    return stored.length > 0 ? stored : VIDEO_PRESETS;
  });
  const [activeVideo, setActiveVideo] = useState<VideoAnalysisResult>(() => {
    const stored = loadVideoHistory();
    return stored[0] || VIDEO_PRESETS[0];
  });

  const [exportSections, setExportSections] = useState<ExportSectionsConfig>(() =>
    loadExportPrefs()
  );
  const [briefModalOpen, setBriefModalOpen] = useState(false);
  const [toastFilename, setToastFilename] = useState<string | null>(null);

  useEffect(() => {
    saveDocHistory(recentDocs);
  }, [recentDocs]);

  useEffect(() => {
    saveVideoHistory(recentVideos);
  }, [recentVideos]);

  useEffect(() => {
    saveExportPrefs(exportSections);
  }, [exportSections]);

  useEffect(() => {
    if (!toastFilename) return;
    const t = window.setTimeout(() => setToastFilename(null), 4200);
    return () => window.clearTimeout(t);
  }, [toastFilename]);

  const handleSelectDoc = (doc: DocumentAnalysisResult) => {
    setActiveDoc(doc);
    setRecentDocs((prev) => {
      const filtered = prev.filter((item) => item.id !== doc.id);
      return [doc, ...filtered];
    });
  };

  const handleUpdateDoc = (updated: DocumentAnalysisResult) => {
    setActiveDoc(updated);
    setRecentDocs((prev) => {
      const exists = prev.some((item) => item.id === updated.id);
      if (!exists) return [updated, ...prev];
      return prev.map((item) => (item.id === updated.id ? updated : item));
    });
  };

  const handleSelectVideo = (video: VideoAnalysisResult) => {
    setActiveVideo(video);
    setRecentVideos((prev) => {
      const filtered = prev.filter((item) => item.id !== video.id);
      return [video, ...filtered];
    });
  };

  const handleUpdateVideo = (updated: VideoAnalysisResult) => {
    setActiveVideo(updated);
    setRecentVideos((prev) => {
      const exists = prev.some((item) => item.id === updated.id);
      if (!exists) return [updated, ...prev];
      return prev.map((item) => (item.id === updated.id ? updated : item));
    });
  };

  return (
    <div className="min-h-screen bg-[#070B12] text-slate-100 flex flex-col">
      {/* Subtle Ambient Background Gradient */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden -z-10"
      >
        <div className="absolute -top-40 left-1/4 w-[620px] h-[420px] rounded-full bg-cyan-500/[0.06] blur-3xl" />
        <div className="absolute top-1/3 right-1/6 w-[520px] h-[380px] rounded-full bg-slate-600/[0.08] blur-3xl" />
      </div>

      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#070B12]/85 backdrop-blur-md">
        <div className="max-w-[1380px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#workspace"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="font-display text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0"
          >
            AI Summarizer
          </a>

          {/* Zone 2: Concise Single-Line Navigation Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-400">
            <button
              type="button"
              onClick={() => setSection('documents')}
              className={`hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 ${
                section === 'documents' ? 'text-cyan-300 underline underline-offset-8 decoration-cyan-400' : ''
              }`}
            >
              Documents
            </button>
            <button
              type="button"
              onClick={() => setSection('videos')}
              className={`hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 ${
                section === 'videos' ? 'text-cyan-300 underline underline-offset-8 decoration-cyan-400' : ''
              }`}
            >
              Video Studio
            </button>
            <button
              type="button"
              onClick={() => setBriefModalOpen(true)}
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Brief Preview
            </button>
            <button
              type="button"
              onClick={() => setBriefModalOpen(true)}
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Export Center
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setBriefModalOpen(true)}
              className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              Executive Brief
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main id="workspace" className="flex-1 max-w-[1380px] w-full mx-auto px-6 py-8 space-y-7">
        {/* Workspace Hero & Primary Section Switcher */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-slate-800/80">
          <div className="space-y-2 max-w-2xl">
            <h1 className="font-display text-3xl sm:text-4xl font-semibold text-slate-50 tracking-tight text-balance">
              Distill complex files and long videos into verifiable briefs.
            </h1>
            <p className="text-sm text-slate-400 leading-relaxed">
              Analyze PDFs, Word agreements, slide decks, multi-sheet Excel workbooks, or recorded briefings with citation-linked Q&amp;A, 3D topic exploration, and instant Word, PDF, and text exports.
            </p>
          </div>

          {/* Two Cleanly Separated Workspace Sections Switcher */}
          <div
            role="tablist"
            aria-label="Workspace Sections"
            className="inline-flex p-1.5 rounded-xl bg-slate-900/90 border border-slate-800 shrink-0 self-start lg:self-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={section === 'documents'}
              onClick={() => setSection('documents')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                section === 'documents'
                  ? 'bg-cyan-500 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <FileText className="w-4 h-4 shrink-0" />
              <span>Document &amp; Spreadsheet Analyzer</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={section === 'videos'}
              onClick={() => setSection('videos')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 ${
                section === 'videos'
                  ? 'bg-cyan-500 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Film className="w-4 h-4 shrink-0" />
              <span>Video Link &amp; Upload Intelligence</span>
            </button>
          </div>
        </div>

        {/* Animated Section Switch */}
        <AnimatePresence mode="wait">
          {section === 'documents' ? (
            <motion.div
              key="documents"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ type: 'spring', stiffness: 320, damping: 30 }}
            >
              <DocumentAnalyzerSection
                activeDoc={activeDoc}
                presets={DOCUMENT_PRESETS}
                recentDocs={recentDocs}
                exportSections={exportSections}
                onSelectDoc={handleSelectDoc}
                onUpdateDoc={handleUpdateDoc}
                onUpdateExportSections={setExportSections}
                onOpenPreviewModal={() => setBriefModalOpen(true)}
                onDownloaded={(name) => setToastFilename(name)}
              />
            </motion.div>
          ) : (
            <motion.div
              key="videos"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ type: 'spring', stiffness: 320, damping: 30 }}
            >
              <VideoIntelligenceSection
                activeVideo={activeVideo}
                presets={VIDEO_PRESETS}
                recentVideos={recentVideos}
                exportSections={exportSections}
                onSelectVideo={handleSelectVideo}
                onUpdateVideo={handleUpdateVideo}
                onUpdateExportSections={setExportSections}
                onOpenPreviewModal={() => setBriefModalOpen(true)}
                onDownloaded={(name) => setToastFilename(name)}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Executive Brief Preview & Multi-Format Export Modal */}
      <ExecutiveBriefModal
        isOpen={briefModalOpen}
        onClose={() => setBriefModalOpen(false)}
        mode={section === 'documents' ? 'document' : 'video'}
        docResult={activeDoc}
        videoResult={activeVideo}
        sections={exportSections}
        onUpdateSections={setExportSections}
        onDownloaded={(name) => setToastFilename(name)}
      />

      {/* Quiet Footer */}
      <footer className="border-t border-slate-800/80 py-5 px-6 mt-10">
        <div className="max-w-[1380px] mx-auto flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>AI Summarizer · Enterprise Document &amp; Video Intelligence</span>
          <span>Session history stored locally in your browser</span>
        </div>
      </footer>

      {/* Download Confirmation Toast */}
      <AnimatePresence>
        {toastFilename && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.18 }}
            className="fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl bg-[#0D1526] border border-cyan-500/50 shadow-2xl flex items-center gap-3 max-w-md"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-100">Brief Downloaded</div>
              <div className="text-[11px] font-mono text-cyan-300 truncate">{toastFilename}</div>
            </div>
            <button
              type="button"
              onClick={() => setToastFilename(null)}
              className="text-slate-400 hover:text-white ml-1"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
