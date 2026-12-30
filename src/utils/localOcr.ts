import { createWorker } from 'tesseract.js';
import type { RosterCsvRow } from './matchHelpers';

export interface LocalOcrResult {
  rows: RosterCsvRow[];
  equipo: string;
  dt: string;
  at: string;
  pf: string;
  rawText: string;
}

export interface LocalOcrProgress {
  status: string;
  progress: number; // 0..100
}

const IGNORED_LINE_PATTERNS = [
  /^planilla\b/i,
  /^no\.?\s*cam\b/i,
  /^n[uú°º.]*\s*(cam|camiseta|dorsal)\b/i,
  /^nombre\s+(del\s+)?jugador/i,
  /^documento\b|^c[eé]dula\b|^identificaci[oó]n\b|^t\.?\s*i\.?\b|^c\.?\s*c\.?\b/i,
  /^fecha\b|^hora\b|^cancha\b|^estadio\b|^torneo\b|^categor[ií]a\b|^grupo\b/i,
  /^[aá]rbitro\b|^juez\b|^veedor\b|^delegado\b|^comisario\b/i,
  /^firma\b|^observaci[oó]n/i,
  /^goles?\b|^tarjetas?\b|^amarilla\b|^roja\b|^cambios?\b|^minutos?\b/i,
  /^total\b|^marcador\b|^resultado\b|^resumen\b|^copa\s+ciudad/i,
];

function renderGrayscaleCanvas(
  dataUrl: string,
  enhanceContrast: boolean
): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const origW = img.naturalWidth || img.width;
        const origH = img.naturalHeight || img.height;
        const maxDim = 2200;
        const scale = Math.min(1, maxDim / Math.max(origW, origH, 1));
        const width = Math.max(1, Math.round(origW * scale));
        const height = Math.max(1, Math.round(origH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);

        const imageData = ctx.getImageData(0, 0, width, height);
        const data = imageData.data;

        if (enhanceContrast) {
          // Sample min/max luminance for gentle adaptive autocontrast (preserves pen strokes)
          let minLum = 255;
          let maxLum = 0;
          for (let i = 0; i < data.length; i += 16) {
            const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
            if (lum < minLum) minLum = lum;
            if (lum > maxLum) maxLum = lum;
          }
          const span = Math.max(40, maxLum - minLum);
          for (let i = 0; i < data.length; i += 4) {
            const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
            const stretched = Math.max(0, Math.min(255, ((lum - minLum) / span) * 255));
            data[i] = stretched;
            data[i + 1] = stretched;
            data[i + 2] = stretched;
          }
        } else {
          for (let i = 0; i < data.length; i += 4) {
            const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
            data[i] = lum;
            data[i + 1] = lum;
            data[i + 2] = lum;
          }
        }

        ctx.putImageData(imageData, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function cleanOcrName(raw: string): string {
  return raw
    .replace(/[|_~`^[\]{}<>\\•·✓✔□☑○]+/g, ' ')
    .replace(/\b\d{6,}\b/g, ' ') // drop long document/ID numbers
    .replace(/\s+\d{1,2}\s*$/, '') // drop trailing stray checkbox/page digits
    .replace(/^[-–—.:,;/'"*\s]+/, '')
    .replace(/[-–—.:,;/'"*\s]+$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function extractStaffValue(line: string, pattern: RegExp): string | null {
  const m = line.match(pattern);
  if (!m) return null;
  const val = cleanOcrName(m[1] ?? '');
  return val.length >= 2 ? val : '';
}

function normalizeLabelText(line: string): string {
  return line
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function normalizeOcrLinePrefix(line: string): string {
  return line
    .replace(/^[\s•·✓✔□☑○\-–—|[\]()]+/, '')
    // Fix common OCR confusions for leading jersey numbers (e.g. "l0 Juan" -> "10 Juan", "O7 Luis" -> "07 Luis")
    .replace(/^([Il!])(\d)\s+/, '1$2 ')
    .replace(/^([Oo])(\d)\s+/, '0$2 ')
    .replace(/^(\d)([Oo])\s+/, '$10 ')
    .replace(/^([Il!])\s+(?=[A-Za-zÁÉÍÓÚáéíóúÑñÜü]{2})/, '1 ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function parseOcrTextToRoster(rawText: string): LocalOcrResult {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/[|]/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((l) => l.length >= 2);

  let section: 'Titular' | 'Sustituto' = 'Titular';
  let equipo = '';
  let dt = '';
  let at = '';
  let pf = '';
  const rows: RosterCsvRow[] = [];
  let titularesCount = 0;
  let suplentesCount = 0;

  for (const originalLine of lines) {
    const rawLine = normalizeOcrLinePrefix(originalLine);
    if (!rawLine) continue;
    const norm = normalizeLabelText(rawLine);

    if (/\b(sustitutos?|suplentes?|reservas?|banca)\b/.test(norm) && rawLine.length <= 50) {
      section = 'Sustituto';
      continue;
    }

    if (/^titulares?\b/.test(norm) && rawLine.length <= 35) {
      section = 'Titular';
      continue;
    }

    // Coaching staff & team metadata (anchored to line start so player names like "Mateo" never match "at")
    const dtVal = extractStaffValue(
      rawLine,
      /^(?:director\s+t[eé]cnico|d\.?\s*t\.?|t[eé]cnico)\b\s*[:\-–—.]?\s*(.+)$/i
    );
    if (dtVal !== null && !dt && /[:\-–—.]|\bdirector\b/i.test(rawLine)) {
      if (dtVal) dt = dtVal.slice(0, 100);
      continue;
    }

    const atVal = extractStaffValue(
      rawLine,
      /^(?:asistente\s+t[eé]cnico|a\.?\s*t\.?|asistente)\b\s*[:\-–—.]?\s*(.+)$/i
    );
    if (atVal !== null && !at && /[:\-–—.]|\basistente\b/i.test(rawLine)) {
      if (atVal) at = atVal.slice(0, 100);
      continue;
    }

    const pfVal = extractStaffValue(
      rawLine,
      /^(?:preparador\s+f[ií]sico|p\.?\s*f\.?|preparador)\b\s*[:\-–—.]?\s*(.+)$/i
    );
    if (pfVal !== null && !pf && /[:\-–—.]|\bpreparador\b/i.test(rawLine)) {
      if (pfVal) pf = pfVal.slice(0, 100);
      continue;
    }

    const eqVal = extractStaffValue(rawLine, /^(?:equipo|club|delegaci[oó]n)\s*[:\-–—.]\s*(.+)$/i);
    if (eqVal !== null && !equipo) {
      if (eqVal) equipo = eqVal.slice(0, 100);
      continue;
    }

    if (IGNORED_LINE_PATTERNS.some((re) => re.test(norm))) {
      continue;
    }

    // Match rows like "10 Juan Perez", "10. Juan Perez", "1 10 Juan Perez", "Juan Perez 10", "10,Juan Perez"
    let num = '';
    let candidateName = '';

    const doubleNumMatch = rawLine.match(/^(\d{1,2})(?:\s+|\s*[.)\-–—:,/]\s*)(\d{1,2})\s*[.)\-–—:,/]?\s+([A-Za-zÁÉÍÓÚáéíóúÑñÜü].+)$/);
    const leadNumMatch = rawLine.match(/^(\d{1,2})\s*[.)\-–—:,/]*\s+([A-Za-zÁÉÍÓÚáéíóúÑñÜü].+)$/);
    const compactLeadNumMatch = rawLine.match(/^(\d{1,2})[.)\-–—:,/]+([A-Za-zÁÉÍÓÚáéíóúÑñÜü].+)$/);
    const trailNumMatch = rawLine.match(/^([A-Za-zÁÉÍÓÚáéíóúÑñÜü][A-Za-zÁÉÍÓÚáéíóúÑñÜü\s.'\-]+?)\s+(\d{1,2})$/);

    if (doubleNumMatch) {
      // Often "rowIndex  jerseyNo  Name"
      num = doubleNumMatch[2];
      candidateName = doubleNumMatch[3];
    } else if (leadNumMatch) {
      num = leadNumMatch[1];
      candidateName = leadNumMatch[2];
    } else if (compactLeadNumMatch) {
      num = compactLeadNumMatch[1];
      candidateName = compactLeadNumMatch[2];
    } else if (trailNumMatch) {
      candidateName = trailNumMatch[1];
      num = trailNumMatch[2];
    } else {
      continue;
    }

    const cleanedName = cleanOcrName(candidateName);
    const letterCount = (cleanedName.match(/[A-Za-zÁÉÍÓÚáéíóúÑñÜü]/g) || []).length;
    if (letterCount < 3) continue;

    // Avoid capturing dates or form labels accidentally
    const cleanedNorm = normalizeLabelText(cleanedName);
    if (
      /^(de|del|la|el|los|las|con|sin|por|para|pag|pagina|copa|ciudad|pereira|torneo|fecha|hora|cancha|local|visitante|arbitro|gol|goles|cambio|cambios)$/.test(
        cleanedNorm
      )
    ) {
      continue;
    }

    let rol: 'Titular' | 'Sustituto' = section;
    if (rol === 'Titular' && titularesCount >= 11) {
      rol = 'Sustituto';
    }
    if (rol === 'Sustituto' && suplentesCount >= 11) {
      continue;
    }

    rows.push({
      num: num.slice(0, 4),
      nombre: cleanedName.slice(0, 80),
      rol,
    });
    if (rol === 'Titular') titularesCount += 1;
    else suplentesCount += 1;
  }

  return { rows, equipo, dt, at, pf, rawText: rawText.trim() };
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export async function runLocalRosterOcr(
  dataUrl: string,
  onProgress?: (info: LocalOcrProgress) => void
): Promise<LocalOcrResult> {
  onProgress?.({ status: 'Preparando imagen...', progress: 5 });
  const grayscaleImg = await renderGrayscaleCanvas(dataUrl, false);

  let workerErrorMsg = '';
  const worker = await withTimeout(
    createWorker('spa', 1, {
      logger: (m) => {
        const pct = typeof m.progress === 'number' ? Math.round(m.progress * 100) : 0;
        if (m.status === 'loading tesseract core') {
          onProgress?.({
            status: 'Cargando motor OCR...',
            progress: Math.max(10, Math.round(pct * 0.2)),
          });
        } else if (m.status === 'loading language traineddata') {
          onProgress?.({
            status: 'Cargando idioma español...',
            progress: 20 + Math.round(pct * 0.25),
          });
        } else if (m.status === 'initializing api') {
          onProgress?.({ status: 'Inicializando lectura...', progress: 50 });
        } else if (m.status === 'recognizing text') {
          onProgress?.({
            status: 'Convirtiendo foto a texto...',
            progress: 50 + Math.round(pct * 0.4),
          });
        }
      },
      errorHandler: (err) => {
        workerErrorMsg = err instanceof Error ? err.message : String(err);
      },
    }),
    30000,
    'El motor OCR tardó demasiado en iniciar. Verifica tu conexión a internet e intenta de nuevo.'
  );

  try {
    const firstPass = await withTimeout(
      worker.recognize(grayscaleImg),
      45000,
      'La lectura de la imagen tardó demasiado. Intenta con una foto más cercana o recortada.'
    );
    let best = parseOcrTextToRoster(firstPass.data.text || '');

    // If first pass found very few players, retry once with adaptive autocontrast
    if (best.rows.length < 3) {
      onProgress?.({ status: 'Mejorando contraste y reintentando lectura...', progress: 92 });
      const enhancedImg = await renderGrayscaleCanvas(dataUrl, true);
      const secondPass = await withTimeout(
        worker.recognize(enhancedImg),
        45000,
        'La segunda pasada OCR tardó demasiado.'
      );
      const enhancedResult = parseOcrTextToRoster(secondPass.data.text || '');
      if (enhancedResult.rows.length > best.rows.length) {
        best = enhancedResult;
      } else if (!best.rawText && enhancedResult.rawText) {
        best = { ...best, rawText: enhancedResult.rawText };
      }
    }

    if (workerErrorMsg && !best.rawText) {
      throw new Error(`Error del motor OCR: ${workerErrorMsg}`);
    }

    onProgress?.({ status: 'Generando CSV...', progress: 99 });
    return best;
  } finally {
    try {
      await worker.terminate();
    } catch {
      // Ignore cleanup errors from worker teardown
    }
  }
}
