import React, { useMemo, useState } from 'react';
import { BarChart3, Check, Copy, Table2 } from 'lucide-react';
import type { ExtractedTable } from '../types/summarizer';

interface ExtractedTableViewProps {
  table: ExtractedTable;
  onCitationClick?: (ref: string) => void;
}

const SERIES_COLORS = ['#06B6D4', '#10B981', '#F59E0B', '#38BDF8'];

function parseNumericValue(val: string | number): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  const cleaned = String(val).replace(/[$,%\s,]/g, '');
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
}

export const ExtractedTableView: React.FC<ExtractedTableViewProps> = ({
  table,
  onCitationClick,
}) => {
  const [viewMode, setViewMode] = useState<'table' | 'chart'>('table');
  const [copied, setCopied] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const chartConfig = useMemo(() => {
    if (table.chartable && table.chartable.valueColumnIndices.length > 0) {
      return table.chartable;
    }
    // Auto-detect numeric columns if chartable wasn't explicitly populated
    if (table.rows.length === 0 || table.headers.length < 2) return null;
    const numericCols: number[] = [];
    for (let c = 1; c < table.headers.length; c++) {
      const hasNum = table.rows.some((r) => {
        const str = String(r[c] ?? '').replace(/[$,%\s,]/g, '');
        return str !== '' && !Number.isNaN(Number(str));
      });
      if (hasNum) numericCols.push(c);
    }
    if (numericCols.length === 0) return null;
    return {
      labelColumnIndex: 0,
      valueColumnIndices: numericCols.slice(0, 3),
    };
  }, [table]);

  const handleCopyCsv = async () => {
    const escapeCsv = (val: string | number) => {
      const s = String(val ?? '');
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
      table.headers.map(escapeCsv).join(','),
      ...table.rows.map((r) => r.map(escapeCsv).join(',')),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored
    }
  };

  // Compute SVG Bar Chart metrics
  const chartData = useMemo(() => {
    if (!chartConfig) return null;
    const labels = table.rows.map((r) => String(r[chartConfig.labelColumnIndex] ?? ''));
    const series = chartConfig.valueColumnIndices.map((colIdx, sIdx) => ({
      name: table.headers[colIdx] || `Series ${sIdx + 1}`,
      color: SERIES_COLORS[sIdx % SERIES_COLORS.length],
      values: table.rows.map((r) => parseNumericValue(r[colIdx])),
    }));
    const allVals = series.flatMap((s) => s.values);
    const maxVal = Math.max(...allVals.map((v) => Math.abs(v)), 1);
    return { labels, series, maxVal };
  }, [chartConfig, table]);

  return (
    <div className="rounded-xl border border-slate-800/90 bg-slate-900/55 overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h4 className="text-sm font-semibold text-slate-100">{table.title}</h4>
            {table.sourceRef && (
              <button
                type="button"
                onClick={() => onCitationClick?.(table.sourceRef)}
                className="font-mono text-[11px] text-cyan-300 hover:text-cyan-200 underline decoration-cyan-500/40 underline-offset-2 transition-colors whitespace-nowrap"
              >
                {table.sourceRef}
              </button>
            )}
          </div>
          <p className="text-xs text-slate-400 mt-0.5">{table.subtitle}</p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {chartConfig && (
            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-950/80 border border-slate-800">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  viewMode === 'table'
                    ? 'bg-slate-800 text-slate-100'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                <span>Table</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('chart')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  viewMode === 'chart'
                    ? 'bg-cyan-500/20 text-cyan-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Chart</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleCopyCsv}
            className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-950/80 border border-slate-800 text-slate-300 hover:border-cyan-500/50 hover:text-cyan-200 flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied CSV' : 'Copy CSV'}</span>
          </button>
        </div>
      </div>

      {viewMode === 'table' || !chartData ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800/80 bg-slate-950/40">
                {table.headers.map((header, idx) => {
                  const isNumericCol =
                    idx > 0 &&
                    table.rows.some((r) => /^[-+$€£]?\d/.test(String(r[idx] ?? '').trim()));
                  return (
                    <th
                      key={idx}
                      className={`px-4 py-2.5 text-xs font-semibold text-slate-300 whitespace-nowrap ${
                        isNumericCol ? 'text-right' : 'text-left'
                      }`}
                    >
                      {header}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {table.rows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-slate-800/35 transition-colors">
                  {row.map((cell, cIdx) => {
                    const str = String(cell ?? '');
                    const isNumeric = cIdx > 0 && /^[-+$€£]?\d/.test(str.trim());
                    return (
                      <td
                        key={cIdx}
                        className={`px-4 py-2.5 text-xs ${
                          isNumeric
                            ? 'text-right font-mono tabular-nums text-slate-200'
                            : cIdx === 0
                              ? 'font-medium text-slate-100'
                              : 'text-slate-300'
                        }`}
                      >
                        {typeof cell === 'number' ? cell.toLocaleString() : str}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="p-4">
          {/* Legend */}
          <div className="flex flex-wrap items-center gap-4 mb-4">
            {chartData.series.map((s) => (
              <div key={s.name} className="flex items-center gap-2 text-xs text-slate-300">
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: s.color }}
                />
                <span>{s.name}</span>
              </div>
            ))}
          </div>

          {/* Interactive SVG Grouped Bar Chart */}
          <div className="relative w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${Math.max(520, chartData.labels.length * 120)} 220`}
              className="w-full h-52 overflow-visible"
            >
              {/* Grid lines */}
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = 180 - ratio * 150;
                const val = Math.round(chartData.maxVal * ratio);
                return (
                  <g key={ratio}>
                    <line
                      x1={48}
                      y1={y}
                      x2={Math.max(500, chartData.labels.length * 120 - 16)}
                      y2={y}
                      stroke="rgba(148,163,184,0.12)"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={40}
                      y={y + 4}
                      textAnchor="end"
                      className="fill-slate-400 text-[10px] font-mono tabular-nums"
                    >
                      {val.toLocaleString()}
                    </text>
                  </g>
                );
              })}

              {chartData.labels.map((label, gIdx) => {
                const groupX = 64 + gIdx * 112;
                const barWidth = Math.min(24, Math.floor(76 / chartData.series.length));

                return (
                  <g
                    key={gIdx}
                    onMouseEnter={() => setHoveredIdx(gIdx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    className="cursor-pointer"
                  >
                    {chartData.series.map((s, sIdx) => {
                      const rawVal = Math.abs(s.values[gIdx] ?? 0);
                      const barH = Math.max(3, (rawVal / chartData.maxVal) * 150);
                      const x = groupX + sIdx * (barWidth + 4);
                      const y = 180 - barH;
                      return (
                        <g key={sIdx}>
                          <rect
                            x={x}
                            y={y}
                            width={barWidth}
                            height={barH}
                            rx={4}
                            fill={s.color}
                            fillOpacity={hoveredIdx === null || hoveredIdx === gIdx ? 0.88 : 0.38}
                          />
                          {hoveredIdx === gIdx && (
                            <text
                              x={x + barWidth / 2}
                              y={y - 6}
                              textAnchor="middle"
                              className="fill-slate-100 text-[10px] font-mono tabular-nums"
                            >
                              {s.values[gIdx].toLocaleString()}
                            </text>
                          )}
                        </g>
                      );
                    })}
                    <text
                      x={groupX + (chartData.series.length * (barWidth + 4)) / 2 - 2}
                      y={200}
                      textAnchor="middle"
                      className="fill-slate-300 text-[10.5px]"
                    >
                      {label.length > 14 ? `${label.slice(0, 12)}…` : label}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      )}
    </div>
  );
};
