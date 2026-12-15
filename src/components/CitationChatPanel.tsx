import React, { useState } from 'react';
import { ArrowUpRight, Loader2, MessageSquare, Send } from 'lucide-react';
import type { QACitation, QAMessage } from '../types/summarizer';

interface CitationChatPanelProps {
  mode: 'document' | 'video';
  messages: QAMessage[];
  isAsking: boolean;
  suggestedQuestions: string[];
  onAskQuestion: (question: string) => Promise<void>;
  onCitationClick: (citation: QACitation) => void;
}

export const CitationChatPanel: React.FC<CitationChatPanelProps> = ({
  mode,
  messages,
  isAsking,
  suggestedQuestions,
  onAskQuestion,
  onCitationClick,
}) => {
  const [input, setInput] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isAsking) return;
    setInput('');
    await onAskQuestion(trimmed);
  };

  return (
    <div className="rounded-2xl border border-slate-800/90 bg-slate-900/55 backdrop-blur-md flex flex-col overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-800/80 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-cyan-400 shrink-0" />
          <h3 className="text-sm font-semibold text-slate-100">
            {mode === 'document' ? 'Citation-Linked Document Q&A' : 'Timestamp-Cited Video Q&A'}
          </h3>
        </div>
        <span className="text-xs text-slate-400">
          {mode === 'document' ? 'Click any citation to inspect source' : 'Click any timestamp to jump player'}
        </span>
      </div>

      {/* Chat Messages */}
      <div className="p-4 space-y-3 max-h-[340px] overflow-y-auto">
        {messages.length === 0 ? (
          <div className="space-y-3 py-2">
            <p className="text-xs text-slate-400">
              Ask a targeted question grounded in the analyzed {mode}. Every response links directly to source locations.
            </p>
            <div className="flex flex-wrap gap-2">
              {suggestedQuestions.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={isAsking}
                  onClick={() => onAskQuestion(q)}
                  className="text-left px-3 py-1.5 rounded-lg bg-slate-950/75 border border-slate-800 hover:border-cyan-500/50 text-xs text-slate-300 hover:text-cyan-200 transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`rounded-xl px-3.5 py-2.5 text-sm ${
                msg.role === 'user'
                  ? 'bg-cyan-500/12 border border-cyan-500/30 text-slate-100 ml-8'
                  : 'bg-slate-950/75 border border-slate-800/90 text-slate-200 mr-4'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-[11px] font-medium text-slate-400">
                  {msg.role === 'user' ? 'You' : 'AI Summarizer'}
                </span>
                <span className="text-[11px] font-mono tabular-nums text-slate-500">
                  {new Date(msg.createdAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
              <p className="leading-relaxed text-[13.5px] whitespace-pre-wrap">{msg.content}</p>

              {msg.citations && msg.citations.length > 0 && (
                <div className="mt-2.5 pt-2 border-t border-slate-800/70 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-400 mr-1">Sources:</span>
                  {msg.citations.map((cite, idx) => (
                    <button
                      key={`${cite.refId}-${idx}`}
                      type="button"
                      onClick={() => onCitationClick(cite)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-500/40 text-cyan-200 hover:bg-cyan-500/25 font-mono text-[11px] tabular-nums transition-colors whitespace-nowrap"
                    >
                      <span>{cite.label}</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))
        )}

        {isAsking && (
          <div className="rounded-xl px-3.5 py-2.5 bg-slate-950/75 border border-slate-800/90 mr-4 flex items-center gap-2 text-xs text-cyan-300">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Verifying source references...</span>
          </div>
        )}
      </div>

      {/* Input Bar */}
      <form onSubmit={handleSubmit} className="p-3 border-t border-slate-800/80 bg-slate-950/50 flex items-center gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            mode === 'document'
              ? 'Ask about clauses, metrics, slides, or specific cells...'
              : 'Ask about speakers, timestamps, benchmarks, or decisions...'
          }
          className="flex-1 bg-slate-900/90 border border-slate-800 focus:border-cyan-500/70 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 outline-none transition-colors"
        />
        <button
          type="submit"
          disabled={!input.trim() || isAsking}
          className="px-3.5 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 disabled:pointer-events-none text-slate-950 font-semibold text-xs flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <Send className="w-3.5 h-3.5" />
          <span>Ask</span>
        </button>
      </form>
    </div>
  );
};
