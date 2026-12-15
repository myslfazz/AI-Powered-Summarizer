import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { parseUploadedDocument } from './server/fileParser.js';
import {
  analyzeDocumentWithGemini,
  analyzeVideoUploadWithGemini,
  analyzeVideoUrlWithGemini,
  answerQuestionWithCitations,
  switchDocumentLensWithGemini,
} from './server/geminiService.js';
import type { AudienceLens, QAMessage } from './src/types/summarizer.js';

const PORT = Number(process.env.PORT || 3000);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50 MB max
  },
});

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getFriendlyErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|PERMISSION_DENIED|403|GEMINI_API_KEY/i.test(raw)) {
    return {
      status: 403,
      message: 'Gemini API authentication failed. Please verify your API key in Settings > Secrets.',
    };
  }
  if (/RESOURCE_EXHAUSTED|429/i.test(raw)) {
    return {
      status: 429,
      message: 'API rate limit reached. Please wait a moment before retrying or check your plan quota in Settings > Secrets.',
    };
  }
  if (/Unsupported file format/i.test(raw)) {
    return { status: 400, message: raw };
  }
  return { status: 500, message: raw || 'Unexpected server error while processing request.' };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  // Analyze uploaded document or spreadsheet (.pdf, .docx, .pptx, .xlsx, .csv)
  app.post('/api/analyze/document', upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'No document file was uploaded.' });
        return;
      }

      const lensRaw = String(req.body?.lens || 'executive');
      const lens: AudienceLens =
        lensRaw === 'legal' || lensRaw === 'analyst' ? lensRaw : 'executive';

      const parsed = await parseUploadedDocument(file.buffer, file.originalname, file.mimetype);
      const analysis = await analyzeDocumentWithGemini({
        buffer: file.buffer,
        fileName: file.originalname,
        fileSizeLabel: formatBytes(file.size),
        parsed,
        lens,
      });

      res.json(analysis);
    } catch (err) {
      const { status, message } = getFriendlyErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  // Switch audience lens on an already-parsed document
  app.post('/api/analyze/lens', async (req, res) => {
    try {
      const { fileName, lens, contextText } = req.body as {
        fileName?: string;
        lens?: AudienceLens;
        contextText?: string;
      };

      if (!fileName || !lens || !contextText) {
        res.status(400).json({ error: 'Missing fileName, lens, or contextText.' });
        return;
      }

      const snapshot = await switchDocumentLensWithGemini({
        fileName,
        lens,
        contextText,
      });

      res.json(snapshot);
    } catch (err) {
      const { status, message } = getFriendlyErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  // Analyze uploaded video OR pasted video URL
  app.post('/api/analyze/video', upload.single('file'), async (req, res) => {
    try {
      const file = req.file;
      const videoUrl = typeof req.body?.videoUrl === 'string' ? req.body.videoUrl.trim() : '';

      if (file) {
        const analysis = await analyzeVideoUploadWithGemini({
          buffer: file.buffer,
          fileName: file.originalname,
          mimeType: file.mimetype || 'video/mp4',
        });
        res.json(analysis);
        return;
      }

      if (videoUrl) {
        try {
          new URL(videoUrl);
        } catch {
          res.status(400).json({ error: 'Please enter a valid video URL starting with https:// or http://.' });
          return;
        }
        const analysis = await analyzeVideoUrlWithGemini(videoUrl);
        res.json(analysis);
        return;
      }

      res.status(400).json({ error: 'Provide either a video URL or upload a local video file.' });
    } catch (err) {
      const { status, message } = getFriendlyErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  // Citation-linked Q&A across documents or videos
  app.post('/api/chat', async (req, res) => {
    try {
      const { mode, question, context, history, availableRefs } = req.body as {
        mode?: 'document' | 'video';
        question?: string;
        context?: string;
        history?: QAMessage[];
        availableRefs?: Array<{ id: string; label: string; timestampSeconds?: number }>;
      };

      if (!question || !context) {
        res.status(400).json({ error: 'Question and source context are required.' });
        return;
      }

      const result = await answerQuestionWithCitations({
        mode: mode === 'video' ? 'video' : 'document',
        question,
        context,
        history: Array.isArray(history) ? history : [],
        availableRefs: Array.isArray(availableRefs) ? availableRefs : [],
      });

      res.json(result);
    } catch (err) {
      const { status, message } = getFriendlyErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AI Summarizer server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
