import express, { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, Type } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

const VALID_FORMATIONS = new Set([
  '4-4-2',
  '4-3-3',
  '4-2-3-1',
  '3-5-2',
  '5-3-2',
  '4-1-4-1',
]);

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY_NOT_CONFIGURED');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    });
  });

  app.post('/api/scan-roster', async (req: Request, res: Response) => {
    try {
      const body = req.body as { imageBase64?: unknown; mimeType?: unknown };

      if (typeof body?.imageBase64 !== 'string' || typeof body?.mimeType !== 'string') {
        res.status(400).json({ error: 'Se requiere una imagen válida en formato Base64 y su tipo MIME.' });
        return;
      }

      const mimeType = body.mimeType.trim().toLowerCase();
      if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
        res.status(400).json({ error: 'Formato de imagen no compatible. Usa JPEG, PNG, WEBP o HEIC.' });
        return;
      }

      const cleanBase64 = body.imageBase64.replace(/^data:[^;]+;base64,/, '').trim();
      if (!cleanBase64 || cleanBase64.length > 9_500_000) {
        res.status(400).json({ error: 'El tamaño de la imagen excede el límite permitido (7 MB).' });
        return;
      }

      const ai = getGeminiClient();

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: cleanBase64,
              },
            },
            {
              text: 'Analiza esta imagen de una planilla o lista de jugadores de fútbol. Extrae los datos del equipo visible en la imagen: nombreEquipo, dt, at, pf, formacion ("4-4-2", "4-3-3", "4-2-3-1", "3-5-2", "5-3-2", "4-1-4-1"), titulares (hasta 11 con num y nombre) y suplentes (hasta 5 con num y nombre). Si algún campo está vacío o no es legible, déjalo como "".',
            },
          ],
        },
        config: {
          systemInstruction:
            'Eres un asistente experto en lectura OCR de planillas deportivas oficiales de fútbol. Devuelve únicamente datos reales visibles en la imagen sin inventar nombres.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              nombreEquipo: { type: Type.STRING },
              dt: { type: Type.STRING },
              at: { type: Type.STRING },
              pf: { type: Type.STRING },
              formacion: { type: Type.STRING },
              titulares: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    num: { type: Type.STRING },
                    nombre: { type: Type.STRING },
                  },
                },
              },
              suplentes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    num: { type: Type.STRING },
                    nombre: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'El modelo de Gemini no devolvió datos legibles para esta imagen.' });
        return;
      }

      const parsed = JSON.parse(rawText) as {
        nombreEquipo?: string;
        dt?: string;
        at?: string;
        pf?: string;
        formacion?: string;
        titulares?: Array<{ num?: string; nombre?: string }>;
        suplentes?: Array<{ num?: string; nombre?: string }>;
      };

      const sanitized = {
        nombreEquipo: String(parsed.nombreEquipo ?? '').trim().slice(0, 120),
        dt: String(parsed.dt ?? '').trim().slice(0, 120),
        at: String(parsed.at ?? '').trim().slice(0, 120),
        pf: String(parsed.pf ?? '').trim().slice(0, 120),
        formacion: VALID_FORMATIONS.has(String(parsed.formacion ?? '').trim())
          ? String(parsed.formacion ?? '').trim()
          : '',
        titulares: Array.isArray(parsed.titulares)
          ? parsed.titulares.slice(0, 11).map((p) => ({
              num: String(p?.num ?? '').trim().slice(0, 6),
              nombre: String(p?.nombre ?? '').trim().slice(0, 80),
            }))
          : [],
        suplentes: Array.isArray(parsed.suplentes)
          ? parsed.suplentes.slice(0, 5).map((p) => ({
              num: String(p?.num ?? '').trim().slice(0, 6),
              nombre: String(p?.nombre ?? '').trim().slice(0, 80),
            }))
          : [],
      };

      res.json(sanitized);
    } catch (error) {
      if (error instanceof Error && error.message === 'GEMINI_API_KEY_NOT_CONFIGURED') {
        res.status(500).json({
          error: 'Falta configurar GEMINI_API_KEY en el panel Settings > Secrets del entorno.',
        });
        return;
      }
      console.error('Error en /api/scan-roster:', error);
      const message = error instanceof Error ? error.message : 'Error interno al procesar la imagen con Gemini.';
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DataPro Analytics Coach server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
