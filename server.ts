import express, { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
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

      const rawMime = body.mimeType.trim().toLowerCase();
      if (!ALLOWED_IMAGE_MIME_TYPES.has(rawMime)) {
        res.status(400).json({ error: 'Formato de imagen no compatible. Usa JPEG, PNG, WEBP o HEIC.' });
        return;
      }
      const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;

      const cleanBase64 = body.imageBase64.replace(/^data:[^;]+;base64,/, '').trim();
      if (!cleanBase64 || cleanBase64.length > 9_500_000) {
        res.status(400).json({ error: 'El tamaño de la imagen excede el límite permitido (7 MB).' });
        return;
      }

      const ai = getGeminiClient();

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: [
          {
            type: 'image',
            mime_type: mimeType,
            data: cleanBase64,
          },
          {
            type: 'text',
            text: [
              'Analiza esta imagen de "PLANILLA DE PARTIDO" de fútbol amateur (impresa o manuscrita) y extrae con precisión todos los datos visibles del equipo:',
              '1. nombreEquipo: nombre del club o equipo si aparece visible.',
              '2. dt: nombre del "Director técnico".',
              '3. at: nombre del "Asistente técnico".',
              '4. pf: nombre del "Preparador físico".',
              '5. formacion: si está indicada usa una de ("4-4-2", "4-3-3", "4-2-3-1", "3-5-2", "5-3-2", "4-1-4-1"), si no, "".',
              '6. titulares: jugadores de la tabla principal superior (hasta 11), con num (columna "No. Cam" / número de camiseta) y nombre (columna "Nombre del jugador").',
              '7. suplentes: jugadores de la sección inferior "Sustitutos" (hasta 11), con num (columna "No. Cam") y nombre (columna "Nombre del jugador").',
              'Corrige ortografía básica de legibilidad manteniendo los nombres propios, mayúsculas y minúsculas reales sin omitir ningún jugador visible. Si algún campo está vacío o ilegible, déjalo como "".',
            ].join('\n'),
          },
        ],
        system_instruction:
          'Eres un experto en extracción de datos de documentos manuscritos y digitalización deportiva de planillas de partido de fútbol amateur. Devuelve únicamente JSON válido con datos reales visibles en la imagen sin inventar nombres.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              nombreEquipo: { type: 'string' },
              dt: { type: 'string' },
              at: { type: 'string' },
              pf: { type: 'string' },
              formacion: { type: 'string' },
              titulares: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    num: { type: 'string' },
                    nombre: { type: 'string' },
                  },
                },
              },
              suplentes: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    num: { type: 'string' },
                    nombre: { type: 'string' },
                  },
                },
              },
            },
          },
        },
      });

      const rawText = (interaction.output_text ?? '')
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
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
          ? parsed.suplentes.slice(0, 11).map((p) => ({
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
      const rawMsg = error instanceof Error ? error.message : 'Error interno al procesar la imagen con Gemini.';
      const lower = rawMsg.toLowerCase();
      if (lower.includes('free tier is not available') || lower.includes('permission_denied') || lower.includes('403')) {
        res.status(403).json({
          error:
            'Tu clave de Gemini requiere facturación activa para procesar imágenes en este proyecto (revisa Settings > Secrets o Facturación en AI Studio). Mientras tanto puedes usar "Importar CSV".',
        });
        return;
      }
      if (lower.includes('api_key_invalid') || lower.includes('api key not valid')) {
        res.status(400).json({
          error: 'La clave GEMINI_API_KEY no es válida. Verifica la clave configurada en Settings > Secrets.',
        });
        return;
      }
      if (lower.includes('resource_exhausted') || lower.includes('429')) {
        res.status(429).json({
          error: 'Se alcanzó el límite de consultas de Gemini. Intenta de nuevo en unos momentos o usa "Importar CSV".',
        });
        return;
      }
      res.status(500).json({ error: rawMsg });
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
