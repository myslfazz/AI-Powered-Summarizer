import * as XLSX from 'xlsx';
import mammoth from 'mammoth';
import JSZip from 'jszip';

export interface ParsedSourceSegment {
  id: string;
  refLabel: string;
  title: string;
  content: string;
}

export interface ParsedDocumentOutput {
  fileType: 'pdf' | 'docx' | 'pptx' | 'xlsx' | 'csv';
  mimeType: string;
  extractedText: string;
  sourceSegments: ParsedSourceSegment[];
}

const MIME_BY_EXT: Record<string, { fileType: ParsedDocumentOutput['fileType']; mimeType: string }> = {
  pdf: { fileType: 'pdf', mimeType: 'application/pdf' },
  docx: {
    fileType: 'docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  },
  pptx: {
    fileType: 'pptx',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  },
  xlsx: {
    fileType: 'xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  },
  xls: {
    fileType: 'xlsx',
    mimeType: 'application/vnd.ms-excel',
  },
  csv: {
    fileType: 'csv',
    mimeType: 'text/csv',
  },
};

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function colIndexToLetter(colIdx: number): string {
  let temp = colIdx + 1;
  let letter = '';
  while (temp > 0) {
    const rem = (temp - 1) % 26;
    letter = String.fromCharCode(65 + rem) + letter;
    temp = Math.floor((temp - 1) / 26);
  }
  return letter;
}

export async function parseUploadedDocument(
  buffer: Buffer,
  originalName: string,
  providedMime?: string
): Promise<ParsedDocumentOutput> {
  const ext = originalName.split('.').pop()?.toLowerCase() ?? '';
  const meta = MIME_BY_EXT[ext];
  if (!meta) {
    throw new Error(
      `Unsupported file format ".${ext}". Supported formats: PDF (.pdf), Word (.docx), PowerPoint (.pptx), Excel (.xlsx), and CSV (.csv).`
    );
  }

  const mimeType = providedMime && providedMime !== 'application/octet-stream' ? providedMime : meta.mimeType;

  if (meta.fileType === 'pdf') {
    return {
      fileType: 'pdf',
      mimeType: 'application/pdf',
      extractedText: '',
      sourceSegments: [],
    };
  }

  if (meta.fileType === 'xlsx' || meta.fileType === 'csv') {
    const workbook = XLSX.read(buffer, { type: 'buffer' });
    const segments: ParsedSourceSegment[] = [];
    const textChunks: string[] = [];

    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json<(string | number | boolean | null)[]>(sheet, {
        header: 1,
        raw: false,
        defval: '',
      });

      const nonEmptyRows = rows.filter((r) => r.some((cell) => String(cell ?? '').trim() !== ''));
      const formattedLines = nonEmptyRows.slice(0, 120).map((row, rowIdx) => {
        const cellPairs = row
          .map((val, colIdx) => {
            const text = String(val ?? '').trim();
            if (!text) return null;
            return `${sheetName}!${colIndexToLetter(colIdx)}${rowIdx + 1}: ${text}`;
          })
          .filter(Boolean);
        return cellPairs.join(' | ');
      });

      const csvPreview = XLSX.utils.sheet_to_csv(sheet).slice(0, 12000);
      const refLabel = `${sheetName}!A1`;
      segments.push({
        id: `seg-${sheetName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        refLabel,
        title: `Sheet: ${sheetName} (${nonEmptyRows.length} rows)`,
        content: formattedLines.slice(0, 45).join('\n') || csvPreview,
      });

      textChunks.push(`=== SHEET: ${sheetName} ===\n${formattedLines.join('\n')}`);
    }

    return {
      fileType: meta.fileType,
      mimeType,
      extractedText: textChunks.join('\n\n').slice(0, 80000),
      sourceSegments: segments,
    };
  }

  if (meta.fileType === 'docx') {
    const result = await mammoth.extractRawText({ buffer });
    const raw = (result.value || '').trim();
    const paragraphs = raw
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);

    const segments: ParsedSourceSegment[] = [];
    const chunkSize = 4;
    for (let i = 0; i < paragraphs.length; i += chunkSize) {
      const sectionNum = Math.floor(i / chunkSize) + 1;
      const slice = paragraphs.slice(i, i + chunkSize).join('\n\n');
      const firstLine = paragraphs[i].split('\n')[0].slice(0, 64);
      segments.push({
        id: `seg-sec-${sectionNum}`,
        refLabel: `Section ${sectionNum}`,
        title: firstLine || `Section ${sectionNum}`,
        content: slice,
      });
    }

    return {
      fileType: 'docx',
      mimeType,
      extractedText: segments.map((s) => `[${s.refLabel}] ${s.content}`).join('\n\n').slice(0, 80000),
      sourceSegments: segments,
    };
  }

  if (meta.fileType === 'pptx') {
    const zip = await JSZip.loadAsync(buffer);
    const slidePaths = Object.keys(zip.files)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
      .sort((a, b) => {
        const na = Number(a.match(/slide(\d+)\.xml/)?.[1] ?? 0);
        const nb = Number(b.match(/slide(\d+)\.xml/)?.[1] ?? 0);
        return na - nb;
      });

    const segments: ParsedSourceSegment[] = [];
    for (const slidePath of slidePaths) {
      const slideNum = Number(slidePath.match(/slide(\d+)\.xml/)?.[1] ?? 1);
      const xml = await zip.files[slidePath].async('string');
      const textMatches = [...xml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)].map((m) =>
        decodeXmlEntities(m[1]).trim()
      );
      const slideText = textMatches.filter(Boolean).join(' · ');

      // Also check speaker notes if present
      const notePath = `ppt/notesSlides/notesSlide${slideNum}.xml`;
      let noteText = '';
      if (zip.files[notePath]) {
        const noteXml = await zip.files[notePath].async('string');
        const noteMatches = [...noteXml.matchAll(/<a:t[^>]*>([\s\S]*?)<\/a:t>/g)].map((m) =>
          decodeXmlEntities(m[1]).trim()
        );
        noteText = noteMatches.filter(Boolean).join(' ');
      }

      const combined = noteText ? `${slideText}\n\nSpeaker Notes: ${noteText}` : slideText;
      segments.push({
        id: `seg-slide-${slideNum}`,
        refLabel: `Slide ${slideNum}`,
        title: textMatches[0]?.slice(0, 70) || `Slide ${slideNum}`,
        content: combined || '(Visual slide with minimal text)',
      });
    }

    return {
      fileType: 'pptx',
      mimeType,
      extractedText: segments.map((s) => `[${s.refLabel}] ${s.content}`).join('\n\n').slice(0, 80000),
      sourceSegments: segments,
    };
  }

  throw new Error('Unable to parse document.');
}
