import React, { useEffect, useRef, useState } from 'react';
import {
  CheckSquare,
  Clock,
  ExternalLink,
  Film,
  Link2,
  Pause,
  Play,
  UploadCloud,
  X,
} from 'lucide-react';
import type {
  ExportSectionsConfig,
  QACitation,
  QAMessage,
  VideoAnalysisResult,
} from '../types/summarizer';
import { KnowledgeGraph3D } from './KnowledgeGraph3D';
import { ExtractedTableView } from './ExtractedTableView';
import { CitationChatPanel } from './CitationChatPanel';
import { DownloadSummaryButton } from './DownloadCenter';

interface VideoIntelligenceSectionProps {
  activeVideo: VideoAnalysisResult;
  presets: VideoAnalysisResult[];
  recentVideos: VideoAnalysisResult[];
  exportSections: ExportSectionsConfig;
  onSelectVideo: (video: VideoAnalysisResult) => void;
  onUpdateVideo: (updated: VideoAnalysisResult) => void;
  onUpdateExportSections: (next: ExportSectionsConfig) => void;
  onOpenPreviewModal: () => void;
  onDownloaded: (filename: string) => void;
}

function formatSeconds(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const VideoIntelligenceSection: React.FC<VideoIntelligenceSectionProps> = ({
  activeVideo,
  presets,
  recentVideos,
  exportSections,
  onSelectVideo,
  onUpdateVideo,
  onUpdateExportSections,
  onOpenPreviewModal,
  onDownloaded,
}) => {
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const htmlVideoRef = useRef<HTMLVideoElement | null>(null);

  const [videoUrlInput, setVideoUrlInput] = useState('');
  const [localVideoUrl, setLocalVideoUrl] = useState<string | null>(null);
  const [currentSeconds, setCurrentSeconds] = useState(0);
  const [isPlayingSim, setIsPlayingSim] = useState(false);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedTopic, setSelectedTopic] = useState<string | null>(null);

  // Clean up object URL on unmount or replacement
  useEffect(() => {
    return () => {
      if (localVideoUrl) {
        URL.revokeObjectURL(localVideoUrl);
      }
    };
  }, [localVideoUrl]);

  // Simulated player clock for URL / Preset videos
  useEffect(() => {
    if (!isPlayingSim || localVideoUrl) return;
    const timer = window.setInterval(() => {
      setCurrentSeconds((prev) => {
        if (prev + 1 >= activeVideo.durationSeconds) {
          setIsPlayingSim(false);
          return activeVideo.durationSeconds;
        }
        return prev + 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isPlayingSim, localVideoUrl, activeVideo.durationSeconds]);

  const jumpToTimestamp = (seconds: number) => {
    const clamped = Math.max(0, Math.min(seconds, activeVideo.durationSeconds || seconds));
    setCurrentSeconds(clamped);
    if (localVideoUrl && htmlVideoRef.current) {
      htmlVideoRef.current.currentTime = clamped;
      htmlVideoRef.current.play().catch(() => {});
    } else {
      setIsPlayingSim(true);
    }
  };

  const handleAnalyzeUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = videoUrlInput.trim();
    if (!url || isAnalyzing) return;

    setErrorMsg(null);
    setSelectedTopic(null);
    setIsAnalyzing(true);
    if (localVideoUrl) {
      URL.revokeObjectURL(localVideoUrl);
      setLocalVideoUrl(null);
    }

    try {
      const res = await fetch('/api/analyze/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ videoUrl: url }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to analyze video URL.');
      }
      setCurrentSeconds(0);
      setIsPlayingSim(false);
      onSelectVideo(data as VideoAnalysisResult);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to process video link.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleUploadVideoFile = async (file: File) => {
    setErrorMsg(null);
    setSelectedTopic(null);
    setIsAnalyzing(true);
    setIsPlayingSim(false);

    if (localVideoUrl) {
      URL.revokeObjectURL(localVideoUrl);
    }
    const objUrl = URL.createObjectURL(file);
    setLocalVideoUrl(objUrl);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch('/api/analyze/video', {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Failed to analyze uploaded video.');
      }
      setCurrentSeconds(0);
      onSelectVideo(data as VideoAnalysisResult);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Video analysis failed.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleAskQuestion = async (question: string) => {
    setErrorMsg(null);
    const userMsg: QAMessage = {
      id: `vq-${Date.now()}`,
      role: 'user',
      content: question,
      citations: [],
      createdAt: new Date().toISOString(),
    };
    const updatedHistory = [...activeVideo.qaHistory, userMsg];
    onUpdateVideo({ ...activeVideo, qaHistory: updatedHistory });
    setIsAsking(true);

    try {
      const context = [
        `Video Title: ${activeVideo.title}`,
        `Executive Summary: ${activeVideo.executiveSummary}`,
        ...activeVideo.chapters.map(
          (ch) => `[${ch.timestamp}] ${ch.title}: ${ch.summary} ${ch.keyQuote ?? ''}`
        ),
        ...activeVideo.actionItems.map(
          (a) => `[${a.timestamp}] ${a.type.toUpperCase()} (${a.owner}): ${a.item}`
        ),
        activeVideo.transcriptContext ? `Transcript Context:\n${activeVideo.transcriptContext}` : '',
      ].join('\n\n');

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'video',
          question,
          context,
          history: updatedHistory,
          availableRefs: activeVideo.chapters.map((ch) => ({
            id: ch.id,
            label: ch.timestamp,
            timestampSeconds: ch.startSeconds,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'Video Q&A failed.');
      }

      const assistantMsg: QAMessage = {
        id: `va-${Date.now()}`,
        role: 'assistant',
        content: data.answer,
        citations: Array.isArray(data.citations) ? data.citations : [],
        createdAt: new Date().toISOString(),
      };
      onUpdateVideo({
        ...activeVideo,
        qaHistory: [...updatedHistory, assistantMsg],
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Q&A request failed.');
    } finally {
      setIsAsking(false);
    }
  };

  // Determine current active chapter based on player timecode
  const activeChapter =
    [...activeVideo.chapters]
      .reverse()
      .find((ch) => currentSeconds >= ch.startSeconds) || activeVideo.chapters[0];

  const filteredChapters = selectedTopic
    ? activeVideo.chapters.filter((ch) =>
        ch.topicTags.some((t) => t.toLowerCase() === selectedTopic.toLowerCase())
      )
    : activeVideo.chapters;

  const filteredActions = selectedTopic
    ? activeVideo.actionItems.filter((a) =>
        a.topicTags.some((t) => t.toLowerCase() === selectedTopic.toLowerCase())
      )
    : activeVideo.actionItems;

  return (
    <div className="space-y-6">
      {/* Intake Row: URL Input + Local Upload + Demo Presets */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-6 rounded-2xl border border-slate-800/90 bg-slate-900/50 p-5 flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Analyze Video Link or Local Recording
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Paste a YouTube, lecture, or webinar link—or upload an MP4/WebM/MOV file to extract timestamped chapters, metrics, and decisions.
            </p>
          </div>

          <form onSubmit={handleAnalyzeUrl} className="flex items-center gap-2">
            <div className="relative flex-1">
              <Link2 className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="url"
                value={videoUrlInput}
                onChange={(e) => setVideoUrlInput(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-slate-950/85 border border-slate-800 focus:border-cyan-500/70 text-xs text-slate-100 placeholder:text-slate-500 outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={!videoUrlInput.trim() || isAnalyzing}
              className="px-3.5 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 font-semibold text-xs transition-colors whitespace-nowrap shrink-0"
            >
              {isAnalyzing ? 'Analyzing...' : 'Analyze Link'}
            </button>
          </form>

          <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between gap-3">
            <input
              ref={videoInputRef}
              type="file"
              accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleUploadVideoFile(f);
                e.target.value = '';
              }}
            />
            <span className="text-xs text-slate-400 font-mono">MP4 · WEBM · MOV (up to 50 MB)</span>
            <button
              type="button"
              disabled={isAnalyzing}
              onClick={() => videoInputRef.current?.click()}
              className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-100 flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <UploadCloud className="w-3.5 h-3.5 text-cyan-400" />
              <span>Upload Video File</span>
            </button>
          </div>
        </div>

        {/* Video Presets & Session History */}
        <div className="lg:col-span-6 rounded-2xl border border-slate-800/90 bg-slate-900/45 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-sm font-semibold text-slate-100">
                Instant Video Intelligence Presets
              </h3>
              <span className="text-xs text-slate-400">One-click demo</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {presets.map((preset) => {
                const isActive = activeVideo.id === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={isAnalyzing}
                    onClick={() => {
                      if (localVideoUrl) {
                        URL.revokeObjectURL(localVideoUrl);
                        setLocalVideoUrl(null);
                      }
                      setSelectedTopic(null);
                      setErrorMsg(null);
                      setCurrentSeconds(0);
                      setIsPlayingSim(false);
                      onSelectVideo(preset);
                    }}
                    className={`p-3.5 rounded-xl border text-left transition-colors space-y-2 ${
                      isActive
                        ? 'border-cyan-500/60 bg-cyan-500/10'
                        : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Film
                        className={`w-4 h-4 shrink-0 ${
                          isActive ? 'text-cyan-400' : 'text-slate-400'
                        }`}
                      />
                      <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                        {preset.durationLabel}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-slate-100 leading-snug">
                      {preset.title}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {recentVideos.filter((v) => !v.isPreset).length > 0 && (
            <div className="mt-3 pt-3 border-t border-slate-800/80 flex items-center gap-2 overflow-x-auto">
              <span className="text-xs text-slate-400 shrink-0">Session History:</span>
              {recentVideos
                .filter((v) => !v.isPreset)
                .map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSelectedTopic(null);
                      setCurrentSeconds(0);
                      onSelectVideo(item);
                    }}
                    className={`px-2.5 py-1 rounded-md text-xs border whitespace-nowrap shrink-0 transition-colors ${
                      activeVideo.id === item.id
                        ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-200'
                        : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {item.title}
                  </button>
                ))}
            </div>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="px-4 py-3 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-200 text-xs flex items-center justify-between gap-3">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-300 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Active Video Toolbar */}
      <div className="rounded-2xl border border-slate-800/90 bg-slate-900/55 px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span className="font-mono text-cyan-300 uppercase">{activeVideo.sourceType}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{activeVideo.durationLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{activeVideo.chapters.length} chapters extracted</span>
            {activeVideo.sourceUrl && (
              <>
                <span aria-hidden="true">·</span>
                <a
                  href={activeVideo.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1"
                >
                  <span>Source Link</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </>
            )}
          </div>
          <h2 className="text-lg font-semibold text-slate-100 truncate mt-0.5">
            {activeVideo.title}
          </h2>
        </div>

        <DownloadSummaryButton
          mode="video"
          videoResult={activeVideo}
          sections={exportSections}
          onUpdateSections={onUpdateExportSections}
          onOpenPreviewModal={onOpenPreviewModal}
          onDownloaded={onDownloaded}
        />
      </div>

      {/* Player / Interactive Timeline + 3D Knowledge Graph */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Left: Interactive Player + Executive Summary + Chapters */}
        <div className="xl:col-span-7 space-y-6">
          {/* Interactive Player & Chapter Timeline */}
          <div className="rounded-2xl border border-slate-800/90 bg-slate-900/55 overflow-hidden">
            {localVideoUrl ? (
              <video
                ref={htmlVideoRef}
                src={localVideoUrl}
                controls
                onTimeUpdate={(e) => setCurrentSeconds(e.currentTarget.currentTime)}
                className="w-full aspect-video bg-black"
              />
            ) : (
              <div className="p-5 bg-gradient-to-br from-[#0A1324] via-[#0B1120] to-[#08101C] border-b border-slate-800/80 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-cyan-300">
                    Interactive Timeline Stage
                  </span>
                  <span className="font-mono text-xs text-slate-300 tabular-nums">
                    {formatSeconds(currentSeconds)} / {activeVideo.durationLabel}
                  </span>
                </div>

                {activeChapter && (
                  <div className="p-4 rounded-xl bg-slate-950/75 border border-slate-800/90 space-y-1.5">
                    <div className="flex items-center gap-2 text-xs font-mono text-cyan-300 tabular-nums">
                      <Clock className="w-3.5 h-3.5" />
                      <span>Active Moment: {activeChapter.timestamp}</span>
                    </div>
                    <div className="text-sm font-semibold text-slate-100">
                      {activeChapter.title}
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      {activeChapter.summary}
                    </p>
                  </div>
                )}

                {/* Scrubber Controls */}
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setIsPlayingSim((p) => !p)}
                    className="w-9 h-9 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 flex items-center justify-center transition-colors shrink-0"
                    aria-label={isPlayingSim ? 'Pause timeline' : 'Play timeline'}
                  >
                    {isPlayingSim ? (
                      <Pause className="w-4 h-4" />
                    ) : (
                      <Play className="w-4 h-4 ml-0.5" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(activeVideo.durationSeconds, 60)}
                    value={Math.min(currentSeconds, Math.max(activeVideo.durationSeconds, 60))}
                    onChange={(e) => jumpToTimestamp(Number(e.target.value))}
                    className="flex-1 accent-cyan-400 cursor-pointer"
                    aria-label="Video timeline scrubber"
                  />
                </div>
              </div>
            )}

            {/* Executive Summary */}
            <div className="p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-slate-100">Executive Summary</h3>
                {selectedTopic && (
                  <button
                    type="button"
                    onClick={() => setSelectedTopic(null)}
                    className="text-xs text-cyan-300 hover:text-cyan-200 flex items-center gap-1"
                  >
                    <span>Filtered: {selectedTopic}</span>
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              {isAnalyzing ? (
                <div className="space-y-2 animate-pulse">
                  <div className="h-4 bg-slate-800 rounded w-full" />
                  <div className="h-4 bg-slate-800 rounded w-10/12" />
                </div>
              ) : (
                <p className="text-sm text-slate-300 leading-relaxed">
                  {activeVideo.executiveSummary}
                </p>
              )}
            </div>
          </div>

          {/* Interactive Timestamped Chapters */}
          <section className="rounded-2xl border border-slate-800/90 bg-slate-900/55 p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-slate-100">
                Interactive Timestamped Chapters
              </h3>
              <span className="text-xs text-slate-400">Click timestamp to seek</span>
            </div>

            {isAnalyzing ? (
              <div className="space-y-2.5 animate-pulse">
                <div className="h-16 bg-slate-800/70 rounded-xl" />
                <div className="h-16 bg-slate-800/70 rounded-xl" />
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredChapters.map((ch) => {
                  const isCurrent = activeChapter?.id === ch.id;
                  return (
                    <div
                      key={ch.id}
                      className={`p-3.5 rounded-xl border transition-colors ${
                        isCurrent
                          ? 'border-cyan-500/55 bg-cyan-500/10'
                          : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <button
                          type="button"
                          onClick={() => jumpToTimestamp(ch.startSeconds)}
                          className="px-2.5 py-1 rounded-md bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 hover:bg-cyan-500/25 font-mono text-xs tabular-nums transition-colors shrink-0"
                        >
                          {ch.timestamp}
                        </button>
                        <div className="space-y-1 min-w-0">
                          <h4 className="text-sm font-semibold text-slate-100">{ch.title}</h4>
                          <p className="text-xs text-slate-300 leading-relaxed">{ch.summary}</p>
                          {ch.keyQuote && (
                            <p className="text-xs text-slate-400 italic pt-0.5">
                              “{ch.keyQuote}”
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Right: 3D Knowledge Graph + Action Items / Decisions */}
        <div className="xl:col-span-5 space-y-6 flex flex-col">
          <KnowledgeGraph3D
            graph={activeVideo.knowledgeGraph}
            selectedTopic={selectedTopic}
            onSelectTopic={setSelectedTopic}
            isAnalyzing={isAnalyzing}
          />

          {/* Action Items & Decisions */}
          <section className="rounded-2xl border border-slate-800/90 bg-slate-900/55 p-5 space-y-3.5 flex-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckSquare className="w-4 h-4 text-emerald-400 shrink-0" />
                <h3 className="text-base font-semibold text-slate-100">
                  Action Items &amp; Decisions
                </h3>
              </div>
              <span className="text-xs text-slate-400 tabular-nums">
                {filteredActions.length} items
              </span>
            </div>

            {isAnalyzing ? (
              <div className="h-24 rounded-xl bg-slate-800/60 animate-pulse" />
            ) : (
              <div className="space-y-2.5">
                {filteredActions.map((act) => (
                  <div
                    key={act.id}
                    className="p-3.5 rounded-xl border border-slate-800 bg-slate-950/65 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs">
                        <span
                          className={`font-semibold ${
                            act.type === 'decision' ? 'text-cyan-300' : 'text-emerald-300'
                          }`}
                        >
                          {act.type === 'decision' ? 'Decision' : 'Action Item'}
                        </span>
                        <span aria-hidden="true" className="text-slate-600">
                          ·
                        </span>
                        <span className="text-slate-300 font-medium">{act.owner}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => jumpToTimestamp(act.startSeconds)}
                        className="font-mono text-[11px] text-cyan-300 hover:text-cyan-200 tabular-nums"
                      >
                        @ {act.timestamp}
                      </button>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">{act.item}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Extracted Video Metrics & Tables */}
      {activeVideo.extractedTables.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-100">
              Extracted Key Tables &amp; Metrics
            </h3>
            <span className="text-xs text-slate-400">
              Metrics mentioned or displayed in slides
            </span>
          </div>
          <div className="grid grid-cols-1 gap-5">
            {activeVideo.extractedTables.map((tbl) => (
              <ExtractedTableView
                key={tbl.id}
                table={tbl}
                onCitationClick={(ref) => {
                  const match = activeVideo.chapters.find((c) => c.timestamp === ref);
                  if (match) jumpToTimestamp(match.startSeconds);
                }}
              />
            ))}
          </div>
        </section>
      )}

      {/* Timestamp-Cited Q&A */}
      <CitationChatPanel
        mode="video"
        messages={activeVideo.qaHistory}
        isAsking={isAsking}
        suggestedQuestions={[
          'What key financial metrics or benchmarks were presented?',
          'List all open risks or bottlenecks raised by the speakers.',
          'Which concrete next steps and owners were agreed upon?',
        ]}
        onAskQuestion={handleAskQuestion}
        onCitationClick={(cite: QACitation) => {
          if (typeof cite.timestampSeconds === 'number') {
            jumpToTimestamp(cite.timestampSeconds);
          } else {
            const match = activeVideo.chapters.find(
              (c) => c.id === cite.refId || c.timestamp === cite.label
            );
            if (match) jumpToTimestamp(match.startSeconds);
          }
        }}
      />
    </div>
  );
};
