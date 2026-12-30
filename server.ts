import express from 'express';
import type { Request, Response } from 'express';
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

let geminiBillingRequiredUntil = 0;

function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY');
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const configured = isGeminiConfigured();
    const billingRequired = configured && Date.now() < geminiBillingRequiredUntil;
    res.json({
      ok: true,
      geminiConfigured: configured,
      geminiBillingRequired: billingRequired,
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

      if (Date.now() < geminiBillingRequiredUntil) {
        res.status(403).json({
          code: 'BILLING_REQUIRED',
          error:
            'Tu clave de Gemini requiere facturación activa en este proyecto (Settings > Secrets o https://aistudio.google.com/billing). Se usará OCR local gratuito.',
        });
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
              'Eres experto en extraer datos de documentos manuscritos de fútbol amateur. La imagen es una "PLANILLA DE PARTIDO".',
              'Extrae con precisión todos los datos visibles del equipo:',
              '1. nombreEquipo: nombre del club o equipo si aparece visible.',
              '2. dt: campo "Director técnico" (cadena vacía si está en blanco).',
              '3. at: campo "Asistente técnico" (cadena vacía si está en blanco).',
              '4. pf: campo "Preparador físico" (cadena vacía si está en blanco).',
              '5. formacion: si está indicada usa una de ("4-4-2", "4-3-3", "4-2-3-1", "3-5-2", "5-3-2", "4-1-4-1"), si no, "".',
              '6. titulares: jugadores de la tabla principal superior (hasta 11), con num (columna "No. Cam", número de camiseta) y nombre (columna "Nombre del jugador").',
              '7. suplentes: jugadores de la sección inferior "Sustitutos" (hasta 11), con num (columna "No. Cam") y nombre (columna "Nombre del jugador").',
              'Corrige ortografía básica manteniendo los nombres propios y mayúsculas/minúsculas tal como se leen. Incluye a TODOS los jugadores, titulares y sustitutos, sin omitir ninguno. No inventes datos.',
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
          code: 'API_KEY_MISSING',
          error: 'Falta configurar GEMINI_API_KEY en el panel Settings > Secrets del entorno.',
        });
        return;
      }
      const rawMsg = error instanceof Error ? error.message : 'Error interno al procesar la imagen con Gemini.';
      const lower = rawMsg.toLowerCase();
      if (lower.includes('free tier is not available') || lower.includes('permission_denied') || lower.includes('403')) {
        geminiBillingRequiredUntil = Date.now() + 10 * 60 * 1000;
        console.warn('Gemini /api/scan-roster requiere facturación activa (403); activando alternativa OCR local.');
        res.status(403).json({
          code: 'BILLING_REQUIRED',
          error:
            'Tu clave de Gemini requiere facturación activa para procesar imágenes en este proyecto (Settings > Secrets o https://aistudio.google.com/billing). Mientras tanto puedes usar OCR local o "Importar CSV".',
        });
        return;
      }
      console.error('Error en /api/scan-roster:', rawMsg);
      if (lower.includes('api_key_invalid') || lower.includes('api key not valid')) {
        res.status(400).json({
          code: 'API_KEY_INVALID',
          error: 'La clave GEMINI_API_KEY no es válida. Verifica la clave configurada en Settings > Secrets.',
        });
        return;
      }
      if (lower.includes('resource_exhausted') || lower.includes('429')) {
        res.status(429).json({
          code: 'QUOTA_EXCEEDED',
          error: 'Se alcanzó el límite de consultas de Gemini. Intenta de nuevo en unos momentos o usa OCR local / "Importar CSV".',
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
