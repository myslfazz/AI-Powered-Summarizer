import {
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  AudienceLens,
  DocumentAnalysisResult,
  ExportSectionsConfig,
  VideoAnalysisResult,
} from '../types/summarizer';

export type ExportFormat = 'docx' | 'pdf' | 'txt';

const LENS_LABELS: Record<AudienceLens, string> = {
  executive: 'Executive Bottom-Line',
  legal: 'Legal & Red-Flag Audit',
  analyst: 'Data & Metrics Analyst',
};

function sanitizeBaseName(title: string): string {
  const cleaned = title
    .replace(/\.[^/.]+$/, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);
  return `AI-Summarizer_${cleaned || 'Executive-Brief'}`;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatAsciiTable(headers: string[], rows: (string | number)[][]): string {
  const stringRows = [headers.map(String), ...rows.map((r) => r.map((c) => String(c ?? '')))];
  const colWidths = headers.map((_, colIdx) =>
    Math.max(...stringRows.map((row) => (row[colIdx] ?? '').length), 4)
  );

  const divider = '+' + colWidths.map((w) => '-'.repeat(w + 2)).join('+') + '+';
  const formatRow = (row: string[]) =>
    '| ' + row.map((cell, idx) => cell.padEnd(colWidths[idx], ' ')).join(' | ') + ' |';

  const lines = [divider, formatRow(stringRows[0]), divider];
  for (let i = 1; i < stringRows.length; i++) {
    lines.push(formatRow(stringRows[i]));
  }
  lines.push(divider);
  return lines.join('\n');
}

export async function exportBriefFile(params: {
  format: ExportFormat;
  mode: 'document' | 'video';
  docResult?: DocumentAnalysisResult | null;
  videoResult?: VideoAnalysisResult | null;
  sections: ExportSectionsConfig;
}): Promise<string> {
  const { format, mode, docResult, videoResult, sections } = params;

  const isDoc = mode === 'document' && !!docResult;
  const title = isDoc
    ? docResult!.fileName
    : videoResult?.title || 'Executive Brief';
  const subtitle = isDoc
    ? `Audience Lens: ${LENS_LABELS[docResult!.lens]}  |  Type: ${docResult!.fileType.toUpperCase()}  |  Size: ${docResult!.fileSizeLabel}`
    : `Source: ${videoResult?.sourceType === 'url' ? 'Video Link' : videoResult?.sourceType === 'upload' ? 'Uploaded Video' : 'Demo Preset'}  |  Duration: ${videoResult?.durationLabel ?? '—'}`;
  const filename = `${sanitizeBaseName(title)}.${format}`;

  const summaryText = isDoc ? docResult!.executiveSummary : videoResult?.executiveSummary ?? '';
  const tables = isDoc ? docResult!.extractedTables : videoResult?.extractedTables ?? [];
  const qaHistory = isDoc ? docResult!.qaHistory : videoResult?.qaHistory ?? [];

  if (format === 'txt') {
    const out: string[] = [];
    out.push('========================================================================');
    out.push(`AI SUMMARIZER — INTELLIGENCE BRIEF`);
    out.push(`Title: ${title}`);
    out.push(subtitle);
    out.push(`Generated: ${new Date().toLocaleString()}`);
    out.push('========================================================================\n');

    if (sections.includeSummary) {
      out.push('1. EXECUTIVE SUMMARY');
      out.push('------------------------------------------------------------------------');
      out.push(summaryText);
      out.push('');
      if (isDoc && docResult!.keyTakeaways.length > 0) {
        out.push('KEY TAKEAWAYS:');
        for (const tk of docResult!.keyTakeaways) {
          out.push(`  * [${tk.citationRef}] ${tk.title}: ${tk.detail}`);
        }
        out.push('');
      }
      if (!isDoc && videoResult && videoResult.chapters.length > 0) {
        out.push('TIMESTAMPED CHAPTERS:');
        for (const ch of videoResult.chapters) {
          out.push(`  * [${ch.timestamp}] ${ch.title} — ${ch.summary}`);
        }
        out.push('');
      }
    }

    if (isDoc && sections.includeRedFlags && docResult!.redFlags.length > 0) {
      out.push('2. RED-FLAG & RISK AUDIT');
      out.push('------------------------------------------------------------------------');
      for (const rf of docResult!.redFlags) {
        out.push(`  [${rf.severity.toUpperCase()}] ${rf.clauseTitle} (${rf.citationRef})`);
        out.push(`    Risk: ${rf.summary}`);
        out.push(`    Recommendation: ${rf.recommendation}`);
        out.push('');
      }
    }

    if (!isDoc && sections.includeActionItems && videoResult && videoResult.actionItems.length > 0) {
      out.push('2. ACTION ITEMS & DECISIONS');
      out.push('------------------------------------------------------------------------');
      for (const act of videoResult.actionItems) {
        out.push(
          `  [${act.type.toUpperCase()} / ${act.priority.toUpperCase()}] @ ${act.timestamp} — ${act.owner}: ${act.item}`
        );
      }
      out.push('');
    }

    if (sections.includeTables && tables.length > 0) {
      out.push('3. EXTRACTED KEY TABLES & METRICS');
      out.push('------------------------------------------------------------------------');
      for (const tbl of tables) {
        out.push(`${tbl.title} (Source: ${tbl.sourceRef})`);
        out.push(formatAsciiTable(tbl.headers, tbl.rows));
        out.push('');
      }
    }

    if (sections.includeQaLog && qaHistory.length > 0) {
      out.push('4. CITATION-LINKED Q&A LOG');
      out.push('------------------------------------------------------------------------');
      for (const msg of qaHistory) {
        const citeStr =
          msg.citations.length > 0 ? ` [Refs: ${msg.citations.map((c) => c.label).join(', ')}]` : '';
        out.push(`${msg.role === 'user' ? 'Q' : 'A'}: ${msg.content}${citeStr}`);
      }
      out.push('');
    }

    const blob = new Blob([out.join('\n')], { type: 'text/plain;charset=utf-8' });
    triggerBlobDownload(blob, filename);
    return filename;
  }

  if (format === 'pdf') {
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
    const margin = 44;
    const pageWidth = pdf.internal.pageSize.getWidth();
    let y = 50;

    const ensureSpace = (needed: number) => {
      if (y + needed > pdf.internal.pageSize.getHeight() - 50) {
        pdf.addPage();
        y = 50;
      }
    };

    // Header banner
    pdf.setFillColor(15, 23, 42);
    pdf.rect(0, 0, pageWidth, 88, 'F');
    pdf.setTextColor(6, 182, 212);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.text('AI SUMMARIZER  ·  INTELLIGENCE BRIEF', margin, 30);

    pdf.setTextColor(248, 250, 252);
    pdf.setFontSize(16);
    const titleLines = pdf.splitTextToSize(title, pageWidth - margin * 2);
    pdf.text(titleLines[0], margin, 52);

    pdf.setTextColor(148, 163, 184);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.text(subtitle, margin, 72);

    y = 114;

    if (sections.includeSummary) {
      pdf.setTextColor(15, 23, 42);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(12);
      pdf.text('Executive Summary', margin, y);
      y += 16;

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(10);
      pdf.setTextColor(51, 65, 85);
      const summaryLines = pdf.splitTextToSize(summaryText, pageWidth - margin * 2);
      pdf.text(summaryLines, margin, y);
      y += summaryLines.length * 14 + 16;

      if (isDoc && docResult!.keyTakeaways.length > 0) {
        ensureSpace(80);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(11);
        pdf.setTextColor(15, 23, 42);
        pdf.text('Key Takeaways', margin, y);
        y += 14;

        for (const tk of docResult!.keyTakeaways) {
          ensureSpace(42);
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(9.5);
          pdf.setTextColor(15, 23, 42);
          pdf.text(`• ${tk.title} [${tk.citationRef}]`, margin + 6, y);
          y += 13;
          pdf.setFont('helvetica', 'normal');
          pdf.setTextColor(71, 85, 105);
          const detailLines = pdf.splitTextToSize(tk.detail, pageWidth - margin * 2 - 14);
          pdf.text(detailLines, margin + 14, y);
          y += detailLines.length * 12 + 8;
        }
        y += 8;
      }

      if (!isDoc && videoResult && videoResult.chapters.length > 0) {
        ensureSpace(80);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(11);
        pdf.setTextColor(15, 23, 42);
        pdf.text('Timestamped Chapters', margin, y);
        y += 14;

        for (const ch of videoResult.chapters) {
          ensureSpace(40);
          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(9.5);
          pdf.setTextColor(8, 145, 178);
          pdf.text(`[${ch.timestamp}]`, margin + 6, y);
          pdf.setTextColor(15, 23, 42);
          pdf.text(ch.title, margin + 48, y);
          y += 13;
          pdf.setFont('helvetica', 'normal');
          pdf.setTextColor(71, 85, 105);
          const chLines = pdf.splitTextToSize(ch.summary, pageWidth - margin * 2 - 14);
          pdf.text(chLines, margin + 14, y);
          y += chLines.length * 12 + 8;
        }
        y += 8;
      }
    }

    if (isDoc && sections.includeRedFlags && docResult!.redFlags.length > 0) {
      ensureSpace(90);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(12);
      pdf.setTextColor(185, 28, 28);
      pdf.text('Red-Flag & Risk Audit', margin, y);
      y += 12;

      autoTable(pdf, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [['Severity', 'Clause / Issue', 'Recommendation', 'Ref']],
        body: docResult!.redFlags.map((rf) => [
          rf.severity.toUpperCase(),
          `${rf.clauseTitle}\n${rf.summary}`,
          rf.recommendation,
          rf.citationRef,
        ]),
        headStyles: { fillColor: [127, 29, 29], textColor: 255, fontSize: 8.5 },
        bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
        columnStyles: { 0: { cellWidth: 55 }, 3: { cellWidth: 58 } },
      });
      y = (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 20;
    }

    if (!isDoc && sections.includeActionItems && videoResult && videoResult.actionItems.length > 0) {
      ensureSpace(90);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(12);
      pdf.setTextColor(15, 23, 42);
      pdf.text('Action Items & Decisions', margin, y);
      y += 12;

      autoTable(pdf, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [['Type', 'Owner', 'Action / Decision', 'Time']],
        body: videoResult.actionItems.map((act) => [
          `${act.type.toUpperCase()} (${act.priority})`,
          act.owner,
          act.item,
          act.timestamp,
        ]),
        headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 8.5 },
        bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
      });
      y = (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 20;
    }

    if (sections.includeTables && tables.length > 0) {
      for (const tbl of tables) {
        ensureSpace(90);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(11);
        pdf.setTextColor(15, 23, 42);
        pdf.text(`${tbl.title} (${tbl.sourceRef})`, margin, y);
        y += 10;

        autoTable(pdf, {
          startY: y,
          margin: { left: margin, right: margin },
          head: [tbl.headers],
          body: tbl.rows.map((r) => r.map((c) => String(c ?? ''))),
          headStyles: { fillColor: [8, 145, 178], textColor: 255, fontSize: 8.5 },
          bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
        });
        y = (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 20;
      }
    }

    if (sections.includeQaLog && qaHistory.length > 0) {
      ensureSpace(70);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(12);
      pdf.setTextColor(15, 23, 42);
      pdf.text('Citation-Linked Q&A Log', margin, y);
      y += 16;

      for (const msg of qaHistory) {
        ensureSpace(36);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(9);
        pdf.setTextColor(msg.role === 'user' ? 8 : 15, msg.role === 'user' ? 145 : 23, msg.role === 'user' ? 178 : 42);
        const prefix = msg.role === 'user' ? 'Question:' : 'AI Summarizer:';
        pdf.text(prefix, margin, y);
        y += 12;

        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(51, 65, 85);
        const citeSuffix =
          msg.citations.length > 0 ? ` [${msg.citations.map((c) => c.label).join(', ')}]` : '';
        const lines = pdf.splitTextToSize(`${msg.content}${citeSuffix}`, pageWidth - margin * 2);
        pdf.text(lines, margin, y);
        y += lines.length * 12 + 10;
      }
    }

    pdf.save(filename);
    return filename;
  }

  // Word Document (.docx)
  const docChildren: Array<Paragraph | Table> = [];

  docChildren.push(
    new Paragraph({
      text: 'AI SUMMARIZER — INTELLIGENCE BRIEF',
      heading: HeadingLevel.HEADING_3,
    }),
    new Paragraph({
      text: title,
      heading: HeadingLevel.HEADING_1,
      spacing: { after: 100 },
    }),
    new Paragraph({
      children: [new TextRun({ text: subtitle, color: '475569', size: 20 })],
      spacing: { after: 280 },
    })
  );

  if (sections.includeSummary) {
    docChildren.push(
      new Paragraph({
        text: 'Executive Summary',
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 160, after: 120 },
      }),
      new Paragraph({
        children: [new TextRun({ text: summaryText, size: 22 })],
        spacing: { after: 200 },
      })
    );

    if (isDoc && docResult!.keyTakeaways.length > 0) {
      docChildren.push(
        new Paragraph({
          text: 'Key Takeaways & Citations',
          heading: HeadingLevel.HEADING_3,
          spacing: { before: 120, after: 100 },
        })
      );
      for (const tk of docResult!.keyTakeaways) {
        docChildren.push(
          new Paragraph({
            bullet: { level: 0 },
            children: [
              new TextRun({ text: `${tk.title} [${tk.citationRef}]: `, bold: true, size: 21 }),
              new TextRun({ text: tk.detail, size: 21 }),
            ],
            spacing: { after: 80 },
          })
        );
      }
    }

    if (!isDoc && videoResult && videoResult.chapters.length > 0) {
      docChildren.push(
        new Paragraph({
          text: 'Timestamped Chapters',
          heading: HeadingLevel.HEADING_3,
          spacing: { before: 120, after: 100 },
        })
      );
      for (const ch of videoResult.chapters) {
        docChildren.push(
          new Paragraph({
            bullet: { level: 0 },
            children: [
              new TextRun({ text: `[${ch.timestamp}] ${ch.title}: `, bold: true, size: 21 }),
              new TextRun({ text: ch.summary, size: 21 }),
            ],
            spacing: { after: 80 },
          })
        );
      }
    }
  }

  if (isDoc && sections.includeRedFlags && docResult!.redFlags.length > 0) {
    docChildren.push(
      new Paragraph({
        text: 'Red-Flag & Risk Audit',
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 220, after: 120 },
      })
    );
    for (const rf of docResult!.redFlags) {
      docChildren.push(
        new Paragraph({
          children: [
            new TextRun({
              text: `[${rf.severity.toUpperCase()}] ${rf.clauseTitle} (${rf.citationRef})`,
              bold: true,
              color: rf.severity === 'high' ? 'B91C1C' : 'B45309',
              size: 21,
            }),
          ],
          spacing: { before: 80, after: 40 },
        }),
        new Paragraph({
          children: [new TextRun({ text: `Risk: ${rf.summary}`, size: 20 })],
          spacing: { after: 40 },
        }),
        new Paragraph({
          children: [new TextRun({ text: `Recommendation: ${rf.recommendation}`, italics: true, size: 20 })],
          spacing: { after: 120 },
        })
      );
    }
  }

  if (!isDoc && sections.includeActionItems && videoResult && videoResult.actionItems.length > 0) {
    docChildren.push(
      new Paragraph({
        text: 'Action Items & Decisions',
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 220, after: 120 },
      })
    );
    for (const act of videoResult.actionItems) {
      docChildren.push(
        new Paragraph({
          bullet: { level: 0 },
          children: [
            new TextRun({
              text: `[${act.timestamp} · ${act.type.toUpperCase()} · ${act.owner}] `,
              bold: true,
              size: 21,
            }),
            new TextRun({ text: act.item, size: 21 }),
          ],
          spacing: { after: 80 },
        })
      );
    }
  }

  if (sections.includeTables && tables.length > 0) {
    docChildren.push(
      new Paragraph({
        text: 'Extracted Key Tables & Metrics',
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 220, after: 120 },
      })
    );

    for (const tbl of tables) {
      docChildren.push(
        new Paragraph({
          children: [new TextRun({ text: `${tbl.title} (Ref: ${tbl.sourceRef})`, bold: true, size: 21 })],
          spacing: { before: 100, after: 80 },
        })
      );

      const borderStyle = {
        style: BorderStyle.SINGLE,
        size: 1,
        color: 'CBD5E1',
      };

      const docxTable = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: tbl.headers.map(
              (h) =>
                new TableCell({
                  borders: { top: borderStyle, bottom: borderStyle, left: borderStyle, right: borderStyle },
                  shading: { fill: '0F172A' },
                  children: [
                    new Paragraph({
                      children: [new TextRun({ text: h, bold: true, color: 'FFFFFF', size: 18 })],
                    }),
                  ],
                })
            ),
          }),
          ...tbl.rows.map(
            (row) =>
              new TableRow({
                children: row.map(
                  (cell) =>
                    new TableCell({
                      borders: { top: borderStyle, bottom: borderStyle, left: borderStyle, right: borderStyle },
                      children: [
                        new Paragraph({
                          children: [new TextRun({ text: String(cell ?? ''), size: 18 })],
                        }),
                      ],
                    })
                ),
              })
          ),
        ],
      });

      docChildren.push(docxTable);
    }
  }

  if (sections.includeQaLog && qaHistory.length > 0) {
    docChildren.push(
      new Paragraph({
        text: 'Citation-Linked Q&A Log',
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 240, after: 120 },
      })
    );
    for (const msg of qaHistory) {
      const citeText =
        msg.citations.length > 0 ? ` [Citations: ${msg.citations.map((c) => c.label).join(', ')}]` : '';
      docChildren.push(
        new Paragraph({
          children: [
            new TextRun({
              text: msg.role === 'user' ? 'Question: ' : 'AI Summarizer: ',
              bold: true,
              size: 20,
            }),
            new TextRun({ text: `${msg.content}${citeText}`, size: 20 }),
          ],
          spacing: { after: 100 },
        })
      );
    }
  }

  const wordDoc = new Document({
    sections: [{ children: docChildren }],
  });

  const blob = await Packer.toBlob(wordDoc);
  triggerBlobDownload(blob, filename);
  return filename;
}
