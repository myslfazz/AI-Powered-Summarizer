import { GoogleGenAI } from '@google/genai';
import type {
  AudienceLens,
  DocumentAnalysisResult,
  VideoAnalysisResult,
  QAMessage,
} from '../src/types/summarizer.js';
import type { ParsedDocumentOutput } from './fileParser.js';

const MODEL_ID = 'gemini-4-hydrogen';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in the server environment. Please verify Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function getLensInstructions(lens: AudienceLens): string {
  switch (lens) {
    case 'legal':
      return 'AUDIENCE LENS: Legal & Red-Flag Audit. Prioritize liability caps, indemnification, auto-renewal traps, IP ownership, termination rights, compliance exposure, and missing SLA protections.';
    case 'analyst':
      return 'AUDIENCE LENS: Data & Metrics Analyst. Prioritize quantitative KPIs, unit economics, variance trends, margin drivers, forecasting assumptions, and structured numeric tables with exact cell/page citations.';
    case 'executive':
    default:
      return 'AUDIENCE LENS: Executive Bottom-Line. Prioritize strategic impact, top-line financial exposure, key decisions required, timeline milestones, and concise plain-English takeaways.';
  }
}

const DOCUMENT_ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    executiveSummary: { type: 'string' },
    keyTakeaways: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          detail: { type: 'string' },
          citationRef: { type: 'string' },
          topicTags: { type: 'array', items: { type: 'string' } },
        },
        required: ['id', 'title', 'detail', 'citationRef', 'topicTags'],
      },
    },
    redFlags: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          severity: { type: 'string' },
          clauseTitle: { type: 'string' },
          summary: { type: 'string' },
          recommendation: { type: 'string' },
          citationRef: { type: 'string' },
          topicTags: { type: 'array', items: { type: 'string' } },
        },
        required: ['id', 'severity', 'clauseTitle', 'summary', 'recommendation', 'citationRef', 'topicTags'],
      },
    },
    extractedTables: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          title: { type: 'string' },
          subtitle: { type: 'string' },
          sourceRef: { type: 'string' },
          headers: { type: 'array', items: { type: 'string' } },
          rows: {
            type: 'array',
            items: { type: 'array', items: { type: 'string' } },
          },
          chartable: {
            type: 'object',
            properties: {
              labelColumnIndex: { type: 'integer' },
              valueColumnIndices: { type: 'array', items: { type: 'integer' } },
              unit: { type: 'string' },
            },
            required: ['labelColumnIndex', 'valueColumnIndices'],
          },
        },
        required: ['id', 'title', 'subtitle', 'sourceRef', 'headers', 'rows'],
      },
    },
    knowledgeGraph: {
      type: 'object',
      properties: {
        nodes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              label: { type: 'string' },
              category: { type: 'string' },
              weight: { type: 'number' },
              summary: { type: 'string' },
              citationRef: { type: 'string' },
            },
            required: ['id', 'label', 'category', 'weight', 'summary', 'citationRef'],
          },
        },
        edges: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              source: { type: 'string' },
              target: { type: 'string' },
              relation: { type: 'string' },
            },
            required: ['source', 'target', 'relation'],
          },
        },
      },
      required: ['nodes', 'edges'],
    },
    sourceSegments: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          refLabel: { type: 'string' },
          title: { type: 'string' },
          content: { type: 'string' },
        },
        required: ['id', 'refLabel', 'title', 'content'],
      },
    },
  },
  required: ['executiveSummary', 'keyTakeaways', 'redFlags', 'extractedTables', 'knowledgeGraph', 'sourceSegments'],
};

const LENS_ONLY_SCHEMA = {
  type: 'object',
  properties: {
    executiveSummary: { type: 'string' },
    keyTakeaways: DOCUMENT_ANALYSIS_SCHEMA.properties.keyTakeaways,
    redFlags: DOCUMENT_ANALYSIS_SCHEMA.properties.redFlags,
    knowledgeGraph: DOCUMENT_ANALYSIS_SCHEMA.properties.knowledgeGraph,
  },
  required: ['executiveSummary', 'keyTakeaways', 'redFlags', 'knowledgeGraph'],
};

const VIDEO_ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    durationLabel: { type: 'string' },
    durationSeconds: { type: 'integer' },
    executiveSummary: { type: 'string' },
    chapters: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          timestamp: { type: 'string' },
          startSeconds: { type: 'integer' },
          title: { type: 'string' },
          summary: { type: 'string' },
          keyQuote: { type: 'string' },
          topicTags: { type: 'array', items: { type: 'string' } },
        },
        required: ['id', 'timestamp', 'startSeconds', 'title', 'summary', 'topicTags'],
      },
    },
    extractedTables: DOCUMENT_ANALYSIS_SCHEMA.properties.extractedTables,
    actionItems: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          owner: { type: 'string' },
          item: { type: 'string' },
          type: { type: 'string' },
          priority: { type: 'string' },
          timestamp: { type: 'string' },
          startSeconds: { type: 'integer' },
          topicTags: { type: 'array', items: { type: 'string' } },
        },
        required: ['id', 'owner', 'item', 'type', 'priority', 'timestamp', 'startSeconds', 'topicTags'],
      },
    },
    knowledgeGraph: DOCUMENT_ANALYSIS_SCHEMA.properties.knowledgeGraph,
    transcriptContext: { type: 'string' },
  },
  required: [
    'title',
    'durationLabel',
    'durationSeconds',
    'executiveSummary',
    'chapters',
    'extractedTables',
    'actionItems',
    'knowledgeGraph',
    'transcriptContext',
  ],
};

const CHAT_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    answer: { type: 'string' },
    citations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string' },
          refId: { type: 'string' },
          timestampSeconds: { type: 'integer' },
        },
        required: ['label', 'refId'],
      },
    },
  },
  required: ['answer', 'citations'],
};

function sanitizeJsonText(raw?: string): string {
  if (!raw) return '{}';
  return raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
}

export async function analyzeDocumentWithGemini(params: {
  buffer: Buffer;
  fileName: string;
  fileSizeLabel: string;
  parsed: ParsedDocumentOutput;
  lens: AudienceLens;
}): Promise<DocumentAnalysisResult> {
  const ai = getAiClient();
  const { buffer, fileName, fileSizeLabel, parsed, lens } = params;

  const systemInstruction = `You are AI Summarizer, an enterprise document and spreadsheet analyst.
${getLensInstructions(lens)}

Rules:
- Produce crisp, plain-English enterprise prose free of filler.
- Extract 4 to 6 keyTakeaways, each anchored to a concrete citationRef (such as "Page 2", "Slide 4", "Section 3", or "Sheet1!B14").
- Identify redFlags (high, medium, or low severity). For non-contract spreadsheets or decks, highlight financial variances, concentration risks, missing assumptions, or compliance gaps as medium/low redFlags.
- Extract 1 to 3 structured extractedTables whenever numeric or comparative data is present. Keep numeric values clean inside cells so chartable columns can be plotted, and set chartable (labelColumnIndex, valueColumnIndices, unit) when numeric columns exist.
- Build a semantic knowledgeGraph with 6 to 9 nodes (category must be one of: "core", "financial", "risk", "strategy", "technical"; weight 3 to 10) and 6 to 12 edges linking node IDs. Make sure topicTags on takeaways and redFlags match node labels so clicking a 3D node filters insights!
- Populate sourceSegments with clear indexed excerpts (e.g. Page 1, Page 2... for PDFs, or preserve the provided Section/Slide/Sheet segments).`;

  const basePrompt = `Analyze the uploaded file "${fileName}" (${parsed.fileType.toUpperCase()}, ${fileSizeLabel}).
Return strictly valid JSON matching the schema.`;

  let rawJson = '';
  const base64Data = buffer.toString('base64');

  // For PDFs & CSVs pass via standard inlineData document block; for Office files, attempt standard MIME inlineData first if <= 10MB and seamlessly fall back to structured extracted text if upstream rejects Office MIME.
  if (parsed.fileType === 'pdf') {
    if (buffer.length > 14 * 1024 * 1024) {
      const uploaded = await ai.files.upload({
        file: new Blob([new Uint8Array(buffer)], { type: 'application/pdf' }),
        config: { mimeType: 'application/pdf', displayName: fileName },
      });
      const interaction = await ai.interactions.create({
        model: MODEL_ID,
        system_instruction: systemInstruction,
        input: [
          { type: 'document', uri: uploaded.uri, mime_type: 'application/pdf' },
          { type: 'text', text: basePrompt },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: DOCUMENT_ANALYSIS_SCHEMA,
        },
        store: false,
      });
      rawJson = interaction.output_text ?? '{}';
    } else {
      const interaction = await ai.interactions.create({
        model: MODEL_ID,
        system_instruction: systemInstruction,
        input: [
          { type: 'document', mime_type: 'application/pdf', data: base64Data },
          { type: 'text', text: basePrompt },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: DOCUMENT_ANALYSIS_SCHEMA,
        },
        store: false,
      });
      rawJson = interaction.output_text ?? '{}';
    }
  } else {
    let usedInline = false;
    if (buffer.length <= 8 * 1024 * 1024 && parsed.fileType !== 'csv') {
      try {
        const interaction = await ai.interactions.create({
          model: MODEL_ID,
          system_instruction: systemInstruction,
          input: [
            { type: 'document', mime_type: parsed.mimeType, data: base64Data },
            {
              type: 'text',
              text: `${basePrompt}\n\nReference index from file parser:\n${parsed.extractedText.slice(0, 12000)}`,
            },
          ],
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: DOCUMENT_ANALYSIS_SCHEMA,
          },
          store: false,
        });
        rawJson = interaction.output_text ?? '{}';
        usedInline = true;
      } catch {
        // Fallback below uses lossless parsed sheet/slide/paragraph text
        usedInline = false;
      }
    }

    if (!usedInline) {
      const interaction = await ai.interactions.create({
        model: MODEL_ID,
        system_instruction: systemInstruction,
        input: `${basePrompt}\n\nExtracted Document Content with Exact Location Anchors:\n${parsed.extractedText}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: DOCUMENT_ANALYSIS_SCHEMA,
        },
        store: false,
      });
      rawJson = interaction.output_text ?? '{}';
    }
  }

  const data = JSON.parse(sanitizeJsonText(rawJson));
  const finalSegments =
    parsed.sourceSegments.length > 0
      ? parsed.sourceSegments
      : Array.isArray(data.sourceSegments)
        ? data.sourceSegments
        : [];

  return {
    id: `doc-${Date.now()}`,
    fileName,
    fileType: parsed.fileType,
    fileSizeLabel,
    lens,
    analyzedAt: new Date().toISOString(),
    executiveSummary: data.executiveSummary || 'Summary generated.',
    keyTakeaways: Array.isArray(data.keyTakeaways) ? data.keyTakeaways : [],
    redFlags: Array.isArray(data.redFlags) ? data.redFlags : [],
    extractedTables: Array.isArray(data.extractedTables) ? data.extractedTables : [],
    knowledgeGraph: data.knowledgeGraph || { nodes: [], edges: [] },
    sourceSegments: finalSegments,
    qaHistory: [],
    rawContextForChat:
      parsed.extractedText ||
      finalSegments.map((s: { refLabel: string; content: string }) => `[${s.refLabel}] ${s.content}`).join('\n\n'),
  };
}

export async function switchDocumentLensWithGemini(params: {
  fileName: string;
  lens: AudienceLens;
  contextText: string;
}): Promise<{
  executiveSummary: string;
  keyTakeaways: DocumentAnalysisResult['keyTakeaways'];
  redFlags: DocumentAnalysisResult['redFlags'];
  knowledgeGraph: DocumentAnalysisResult['knowledgeGraph'];
}> {
  const ai = getAiClient();
  const systemInstruction = `You are AI Summarizer. Re-analyze the document strictly through this perspective:
${getLensInstructions(params.lens)}
Ensure topicTags on keyTakeaways and redFlags align with the knowledgeGraph node labels.`;

  const interaction = await ai.interactions.create({
    model: MODEL_ID,
    system_instruction: systemInstruction,
    input: `Document: ${params.fileName}\n\nSource Excerpts:\n${params.contextText.slice(0, 45000)}`,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: LENS_ONLY_SCHEMA,
    },
    store: false,
  });

  const data = JSON.parse(sanitizeJsonText(interaction.output_text));
  return {
    executiveSummary: data.executiveSummary || '',
    keyTakeaways: Array.isArray(data.keyTakeaways) ? data.keyTakeaways : [],
    redFlags: Array.isArray(data.redFlags) ? data.redFlags : [],
    knowledgeGraph: data.knowledgeGraph || { nodes: [], edges: [] },
  };
}

export async function analyzeVideoUploadWithGemini(params: {
  buffer: Buffer;
  fileName: string;
  mimeType: string;
}): Promise<VideoAnalysisResult> {
  const ai = getAiClient();
  const { buffer, fileName, mimeType } = params;

  const systemInstruction = `You are AI Summarizer Video Intelligence. Analyze the video content (audio + visuals/slides) and extract:
- A crisp title and accurate durationLabel (e.g. "12:40") and durationSeconds.
- Plain-English executiveSummary.
- 5 to 8 timestamped chapters with exact startSeconds, timestamp ("MM:SS"), title, summary, optional keyQuote, and topicTags matching knowledgeGraph node labels.
- 1 to 2 extractedTables capturing metrics, benchmarks, pricing, or timelines spoken or displayed on screen.
- 3 to 6 actionItems (type: "decision" or "action", priority: "high" | "medium" | "low", owner, timestamp, startSeconds).
- A 6 to 8 node semantic knowledgeGraph (categories: "core", "financial", "risk", "strategy", "technical").
- A concise transcriptContext summary with timestamps for follow-up Q&A.`;

  let videoInputBlock: Record<string, unknown>;
  if (buffer.length > 14 * 1024 * 1024) {
    let uploaded = await ai.files.upload({
      file: new Blob([new Uint8Array(buffer)], { type: mimeType }),
      config: { mimeType, displayName: fileName },
    });
    // Wait briefly until active
    for (let i = 0; i < 15 && uploaded.state === 'PROCESSING'; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      if (uploaded.name) {
        uploaded = await ai.files.get({ name: uploaded.name });
      }
    }
    videoInputBlock = { type: 'video', uri: uploaded.uri, mime_type: mimeType };
  } else {
    videoInputBlock = { type: 'video', mime_type: mimeType, data: buffer.toString('base64') };
  }

  const interaction = await ai.interactions.create({
    model: MODEL_ID,
    system_instruction: systemInstruction,
    input: [
      videoInputBlock as never,
      { type: 'text', text: `Analyze the uploaded video "${fileName}" and return JSON matching the schema.` },
    ],
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: VIDEO_ANALYSIS_SCHEMA,
    },
    store: false,
  });

  const data = JSON.parse(sanitizeJsonText(interaction.output_text));
  return {
    id: `vid-${Date.now()}`,
    title: data.title || fileName,
    sourceType: 'upload',
    durationLabel: data.durationLabel || '05:00',
    durationSeconds: Number(data.durationSeconds) || 300,
    analyzedAt: new Date().toISOString(),
    executiveSummary: data.executiveSummary || '',
    chapters: Array.isArray(data.chapters) ? data.chapters : [],
    extractedTables: Array.isArray(data.extractedTables) ? data.extractedTables : [],
    actionItems: Array.isArray(data.actionItems) ? data.actionItems : [],
    knowledgeGraph: data.knowledgeGraph || { nodes: [], edges: [] },
    qaHistory: [],
    transcriptContext: data.transcriptContext || '',
  };
}

export async function analyzeVideoUrlWithGemini(videoUrl: string): Promise<VideoAnalysisResult> {
  const ai = getAiClient();

  // Attempt YouTube oEmbed metadata lookup for accurate title/author context
  let oembedNote = '';
  try {
    if (/youtube\.com|youtu\.be/i.test(videoUrl)) {
      const oeRes = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(videoUrl)}&format=json`
      );
      if (oeRes.ok) {
        const oe = (await oeRes.json()) as { title?: string; author_name?: string };
        oembedNote = `Verified Video Metadata — Title: "${oe.title ?? ''}", Channel/Author: "${oe.author_name ?? ''}".`;
      }
    }
  } catch {
    // Non-fatal
  }

  // Pass 1: Use url_context + google_search grounding to gather real details about the video URL
  const groundedInteraction = await ai.interactions.create({
    model: MODEL_ID,
    input: `Investigate this video URL thoroughly: ${videoUrl}
${oembedNote}
Gather its actual topic, speaker(s), estimated duration, major sections/chapters with approximate timestamps, any quantitative metrics or benchmarks discussed, and key decisions/takeaways.`,
    tools: [{ type: 'url_context' }, { type: 'google_search' }],
    store: false,
  });

  const groundedNotes = groundedInteraction.output_text || oembedNote || `Video URL: ${videoUrl}`;

  // Pass 2: Structure into strict JSON schema
  const structured = await ai.interactions.create({
    model: MODEL_ID,
    system_instruction: `You are AI Summarizer Video Intelligence. Convert the grounded research notes for the video into a structured intelligence brief.
Rules:
- Preserve exact verified details, titles, metrics, and chapters from the grounded notes. Do not fabricate obscure specifics if unavailable—note clearly where timestamps are estimated by topic progression.
- Populate 5 to 7 chapters, 1 to 2 extractedTables (if metrics exist, else a structured Key Topics & Takeaways table), 3 to 5 actionItems, and a 6 to 8 node knowledgeGraph.`,
    input: `Video URL: ${videoUrl}\n${oembedNote}\n\nGrounded Research Notes:\n${groundedNotes}`,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: VIDEO_ANALYSIS_SCHEMA,
    },
    store: false,
  });

  const data = JSON.parse(sanitizeJsonText(structured.output_text));
  return {
    id: `vid-${Date.now()}`,
    title: data.title || 'Video Intelligence Brief',
    sourceType: 'url',
    sourceUrl: videoUrl,
    durationLabel: data.durationLabel || '18:00',
    durationSeconds: Number(data.durationSeconds) || 1080,
    analyzedAt: new Date().toISOString(),
    executiveSummary: data.executiveSummary || '',
    chapters: Array.isArray(data.chapters) ? data.chapters : [],
    extractedTables: Array.isArray(data.extractedTables) ? data.extractedTables : [],
    actionItems: Array.isArray(data.actionItems) ? data.actionItems : [],
    knowledgeGraph: data.knowledgeGraph || { nodes: [], edges: [] },
    qaHistory: [],
    transcriptContext: data.transcriptContext || groundedNotes.slice(0, 6000),
  };
}

export async function answerQuestionWithCitations(params: {
  mode: 'document' | 'video';
  question: string;
  context: string;
  history: QAMessage[];
  availableRefs: Array<{ id: string; label: string; timestampSeconds?: number }>;
}): Promise<{ answer: string; citations: QAMessage['citations'] }> {
  const ai = getAiClient();

  const refGuide = params.availableRefs
    .map((r) => `- id: "${r.id}", label: "${r.label}"${r.timestampSeconds !== undefined ? `, timestampSeconds: ${r.timestampSeconds}` : ''}`)
    .join('\n');

  const recentHistory = params.history
    .slice(-6)
    .map((m) => `${m.role.toUpperCase()}: ${m.content}`)
    .join('\n');

  const systemInstruction = `You are AI Summarizer Citation Q&A. Answer the user's question directly and concisely using ONLY the provided ${params.mode} context.
Always attach 1 to 3 exact citations chosen from the Available Reference IDs list below so clicking a citation badge jumps the user directly to that page, slide, sheet cell, or video timestamp.`;

  const prompt = `Available Reference IDs:\n${refGuide}\n\n${params.mode.toUpperCase()} CONTEXT:\n${params.context.slice(0, 45000)}\n\nRECENT CONVERSATION:\n${recentHistory}\n\nUSER QUESTION: ${params.question}`;

  const interaction = await ai.interactions.create({
    model: MODEL_ID,
    system_instruction: systemInstruction,
    input: prompt,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: CHAT_RESPONSE_SCHEMA,
    },
    store: false,
  });

  const parsed = JSON.parse(sanitizeJsonText(interaction.output_text));
  return {
    answer: parsed.answer || 'No answer returned.',
    citations: Array.isArray(parsed.citations) ? parsed.citations : [],
  };
}
