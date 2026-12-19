import type { User } from 'firebase/auth';
import { serverTimestamp } from 'firebase/firestore';
import type {
  MatchSheet,
  MatchStats,
  PlayerEntry,
  StatKey,
  TeamSheet,
  TeamSide,
} from '../types';

export const STAT_METRICS: Array<{ key: StatKey; label: string }> = [
  { key: 'goles', label: 'Goles' },
  { key: 'corners', label: 'Tiros de esquina (Corners)' },
  { key: 'cambios', label: 'Cambios realizados' },
  { key: 'llegadas', label: 'Llegadas / Ataques' },
  { key: 'tirosPuerta', label: 'Tiros a puerta' },
  { key: 'faltas', label: 'Faltas cometidas' },
  { key: 'amarillas', label: 'Tarjetas amarillas' },
  { key: 'rojas', label: 'Tarjetas rojas' },
  { key: 'fueraJuego', label: 'Fuera de juego' },
];

export const FORMATIONS: Record<string, number[]> = {
  '4-4-2': [1, 4, 4, 2],
  '4-3-3': [1, 4, 3, 3],
  '4-2-3-1': [1, 4, 2, 3, 1],
  '3-5-2': [1, 3, 5, 2],
  '5-3-2': [1, 5, 3, 2],
  '4-1-4-1': [1, 4, 1, 4, 1],
};

function createPlayer(num: string): PlayerEntry {
  return { num, nombre: '', camb: false, gol: 0, ta: false, tr: false };
}

export function createBlankTeam(defaultName: string): TeamSheet {
  return {
    nombre: defaultName,
    dt: '',
    at: '',
    pf: '',
    formacion: '4-4-2',
    titulares: Array.from({ length: 11 }, (_, i) => createPlayer(String(i + 1))),
    suplentes: Array.from({ length: 5 }, (_, i) => createPlayer(String(i + 12))),
  };
}

export function createBlankStats(): MatchStats {
  return {
    goles: { local1T: 0, local2T: 0, visit1T: 0, visit2T: 0 },
    corners: { local1T: 0, local2T: 0, visit1T: 0, visit2T: 0 },
    cambios: { local1T: 0, local2T: 0, visit1T: 0, visit2T: 0 },
    llegadas: { local1T: 0, local2T: 0, visit1T: 0, visit2T: 0 },
    tirosPuerta: { local1T: 0, local2T: 0, visit1T: 0, visit2T: 0 },
    faltas: { local1T: 0, local2T: 0, visit1T: 0, visit2T: 0 },
    amarillas: { local1T: 0, local2T: 0, visit1T: 0, visit2T: 0 },
    rojas: { local1T: 0, local2T: 0, visit1T: 0, visit2T: 0 },
    fueraJuego: { local1T: 0, local2T: 0, visit1T: 0, visit2T: 0 },
  };
}

export function createBlankMatch(roomCode = 'copa-pereira-2026'): MatchSheet {
  const today = new Date().toISOString().split('T')[0];
  return {
    id: `match_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    roomCode,
    updatedAtLocal: Date.now(),
    fecha: today,
    hora: '15:00',
    cancha: '',
    categoria: 'ÚNICA',
    torneo: 'COPA CIUDAD PEREIRA',
    arbitro: '',
    autoCalcGoals: true,
    manualScoreLocal: 0,
    manualScoreVisit: 0,
    local: createBlankTeam('EQUIPO LOCAL'),
    visitante: createBlankTeam('EQUIPO VISITANTE'),
    stats: createBlankStats(),
    posesion: {
      local1T: 50,
      local2T: 50,
      secLocal1T: 0,
      secVisit1T: 0,
      secLocal2T: 0,
      secVisit2T: 0,
    },
    reloj: {
      periodo: '1T',
      elapsed1T: 0,
      elapsed2T: 0,
      elapsedAdic: 0,
      addedMinutes: 0,
      running: false,
      lastTickTimestamp: null,
      possessionOwner: 'neutral',
    },
    golesEventos: [],
    cambiosEventos: [],
    observaciones: '',
    firmas: {
      dtLocal: '',
      dtVisitante: '',
      arbitro: '',
    },
  };
}

function clampInt(val: unknown, min: number, max: number): number {
  const n = typeof val === 'number' && Number.isFinite(val) ? Math.round(val) : min;
  return Math.max(min, Math.min(max, n));
}

function clampStr(val: unknown, maxLen: number): string {
  return String(val ?? '').slice(0, maxLen);
}

function sanitizePlayer(p: Partial<PlayerEntry> | undefined, fallbackNum: string): PlayerEntry {
  return {
    num: clampStr(p?.num ?? fallbackNum, 10),
    nombre: clampStr(p?.nombre ?? '', 100),
    camb: Boolean(p?.camb),
    gol: clampInt(p?.gol ?? 0, 0, 20),
    ta: Boolean(p?.ta),
    tr: Boolean(p?.tr),
  };
}

function sanitizeTeam(t: Partial<TeamSheet> | undefined, defaultName: string): TeamSheet {
  const titularesSrc = Array.isArray(t?.titulares) ? t.titulares : [];
  const suplentesSrc = Array.isArray(t?.suplentes) ? t.suplentes : [];

  return {
    nombre: clampStr(t?.nombre ?? defaultName, 120),
    dt: clampStr(t?.dt ?? '', 120),
    at: clampStr(t?.at ?? '', 120),
    pf: clampStr(t?.pf ?? '', 120),
    formacion: Object.prototype.hasOwnProperty.call(FORMATIONS, String(t?.formacion ?? ''))
      ? String(t?.formacion)
      : '4-4-2',
    titulares: Array.from({ length: 11 }, (_, i) => sanitizePlayer(titularesSrc[i], String(i + 1))),
    suplentes: Array.from({ length: 5 }, (_, i) => sanitizePlayer(suplentesSrc[i], String(i + 12))),
  };
}

export function ensureMatchSchema(raw: Partial<MatchSheet> | undefined): MatchSheet {
  const base = createBlankMatch();
  if (!raw) return base;

  const stats = createBlankStats();
  STAT_METRICS.forEach(({ key }) => {
    const s = raw.stats?.[key];
    stats[key] = {
      local1T: clampInt(s?.local1T ?? 0, 0, 999),
      local2T: clampInt(s?.local2T ?? 0, 0, 999),
      visit1T: clampInt(s?.visit1T ?? 0, 0, 999),
      visit2T: clampInt(s?.visit2T ?? 0, 0, 999),
    };
  });

  const safeId = String(raw.id || base.id).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128) || base.id;

  return {
    id: safeId,
    ownerId: raw.ownerId,
    roomCode: clampStr(raw.roomCode ?? 'copa-pereira-2026', 64),
    updatedAtLocal: typeof raw.updatedAtLocal === 'number' ? raw.updatedAtLocal : Date.now(),
    fecha: clampStr(raw.fecha ?? base.fecha, 20),
    hora: clampStr(raw.hora ?? base.hora, 10),
    cancha: clampStr(raw.cancha ?? '', 120),
    categoria: clampStr(raw.categoria ?? 'ÚNICA', 60),
    torneo: clampStr(raw.torneo ?? 'COPA CIUDAD PEREIRA', 120),
    arbitro: clampStr(raw.arbitro ?? '', 120),
    autoCalcGoals: raw.autoCalcGoals !== undefined ? Boolean(raw.autoCalcGoals) : true,
    manualScoreLocal: clampInt(raw.manualScoreLocal ?? 0, 0, 99),
    manualScoreVisit: clampInt(raw.manualScoreVisit ?? 0, 0, 99),
    local: sanitizeTeam(raw.local, 'EQUIPO LOCAL'),
    visitante: sanitizeTeam(raw.visitante, 'EQUIPO VISITANTE'),
    stats,
    posesion: {
      local1T: clampInt(raw.posesion?.local1T ?? 50, 0, 100),
      local2T: clampInt(raw.posesion?.local2T ?? 50, 0, 100),
      secLocal1T: clampInt(raw.posesion?.secLocal1T ?? 0, 0, 10000),
      secVisit1T: clampInt(raw.posesion?.secVisit1T ?? 0, 0, 10000),
      secLocal2T: clampInt(raw.posesion?.secLocal2T ?? 0, 0, 10000),
      secVisit2T: clampInt(raw.posesion?.secVisit2T ?? 0, 0, 10000),
    },
    reloj: {
      periodo:
        raw.reloj?.periodo === '2T' || raw.reloj?.periodo === 'ADICIONAL'
          ? raw.reloj.periodo
          : '1T',
      elapsed1T: clampInt(raw.reloj?.elapsed1T ?? 0, 0, 10000),
      elapsed2T: clampInt(raw.reloj?.elapsed2T ?? 0, 0, 10000),
      elapsedAdic: clampInt(raw.reloj?.elapsedAdic ?? 0, 0, 10000),
      addedMinutes: clampInt(raw.reloj?.addedMinutes ?? 0, 0, 30),
      running: Boolean(raw.reloj?.running),
      lastTickTimestamp: raw.reloj?.lastTickTimestamp ?? null,
      possessionOwner:
        raw.reloj?.possessionOwner === 'local' || raw.reloj?.possessionOwner === 'visitante'
          ? raw.reloj.possessionOwner
          : 'neutral',
    },
    golesEventos: Array.isArray(raw.golesEventos)
      ? raw.golesEventos.slice(0, 50).map((g, i) => ({
          id: clampStr(g?.id ?? `g_${i}`, 64),
          team: g?.team === 'visitante' ? 'visitante' : 'local',
          minuto: clampStr(g?.minuto ?? '', 20),
          jugador: clampStr(g?.jugador ?? '', 120),
        }))
      : [],
    cambiosEventos: Array.isArray(raw.cambiosEventos)
      ? raw.cambiosEventos.slice(0, 30).map((s, i) => ({
          id: clampStr(s?.id ?? `s_${i}`, 64),
          team: s?.team === 'visitante' ? 'visitante' : 'local',
          minuto: clampStr(s?.minuto ?? '', 20),
          sale: clampStr(s?.sale ?? '', 120),
          entra: clampStr(s?.entra ?? '', 120),
        }))
      : [],
    observaciones: clampStr(raw.observaciones ?? '', 2000),
    firmas: {
      dtLocal: clampStr(raw.firmas?.dtLocal ?? '', 80000),
      dtVisitante: clampStr(raw.firmas?.dtVisitante ?? '', 80000),
      arbitro: clampStr(raw.firmas?.arbitro ?? '', 80000),
    },
    hasRemoteRecord: raw.hasRemoteRecord,
  };
}

export function buildFirestoreMatchPayload(
  match: MatchSheet,
  ownerId: string,
  isCreate: boolean,
  docId?: string
): Record<string, unknown> {
  const clean = ensureMatchSchema(match);
  const payload: Record<string, unknown> = {
    roomCode: clean.roomCode,
    fecha: clean.fecha,
    hora: clean.hora,
    cancha: clean.cancha,
    categoria: clean.categoria,
    torneo: clean.torneo,
    arbitro: clean.arbitro,
    autoCalcGoals: clean.autoCalcGoals,
    manualScoreLocal: clean.manualScoreLocal,
    manualScoreVisit: clean.manualScoreVisit,
    local: clean.local,
    visitante: clean.visitante,
    stats: clean.stats,
    posesion: clean.posesion,
    reloj: {
      periodo: clean.reloj.periodo,
      elapsed1T: clean.reloj.elapsed1T,
      elapsed2T: clean.reloj.elapsed2T,
      elapsedAdic: clean.reloj.elapsedAdic,
      addedMinutes: clean.reloj.addedMinutes,
      running: clean.reloj.running,
      possessionOwner: clean.reloj.possessionOwner,
    },
    golesEventos: clean.golesEventos,
    cambiosEventos: clean.cambiosEventos,
    observaciones: clean.observaciones,
    firmas: clean.firmas,
    updatedAt: serverTimestamp(),
  };

  if (isCreate) {
    payload.id = docId || clean.id;
    payload.ownerId = ownerId;
    payload.createdAt = serverTimestamp();
  }

  return payload;
}

export function buildUserProfilePayload(user: User, isCreate: boolean, defaultRoomCode = 'copa-pereira-2026') {
  const payload: Record<string, unknown> = {
    displayName: clampStr(user.displayName || user.email || 'Entrenador', 120),
    email: clampStr(user.email || '', 200),
    photoURL: clampStr(user.photoURL || '', 500),
    defaultRoomCode: clampStr(defaultRoomCode, 64),
    updatedAt: serverTimestamp(),
  };
  if (isCreate) {
    payload.uid = user.uid;
    payload.createdAt = serverTimestamp();
  }
  return payload;
}

export function getComputedScore(match: MatchSheet, side: TeamSide): number {
  if (match.autoCalcGoals) {
    const g = match.stats.goles;
    return side === 'local' ? g.local1T + g.local2T : g.visit1T + g.visit2T;
  }
  return side === 'local' ? match.manualScoreLocal : match.manualScoreVisit;
}

export function getFormattedClockInfo(match: MatchSheet) {
  let totalSec = 0;
  if (match.reloj.periodo === '1T') totalSec = match.reloj.elapsed1T;
  else if (match.reloj.periodo === '2T') totalSec = match.reloj.elapsed2T;
  else totalSec = match.reloj.elapsedAdic;

  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const mmss = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  let eventMinuteStr = '';
  if (match.reloj.periodo === '1T') {
    eventMinuteStr = `${mins + 1}' 1T`;
  } else if (match.reloj.periodo === '2T') {
    eventMinuteStr = `${45 + mins + 1}'`;
  } else {
    eventMinuteStr = `90+${mins + 1}'`;
  }

  return { mmss, mins, secs, eventMinuteStr };
}

export function formatPlayerLabel(player: Pick<PlayerEntry, 'num' | 'nombre'>): string {
  const num = player.num.trim();
  const nombre = player.nombre.trim();
  if (num && nombre) return `#${num} ${nombre}`;
  if (num) return `#${num}`;
  if (nombre) return nombre;
  return 'Jugador';
}

export function inferStatPeriodField(
  side: TeamSide,
  minuto: string,
  currentClockPeriod: MatchSheet['reloj']['periodo']
): 'local1T' | 'local2T' | 'visit1T' | 'visit2T' {
  const upper = minuto.toUpperCase();
  let isSecondHalf = currentClockPeriod !== '1T';
  if (upper.includes('1T')) {
    isSecondHalf = false;
  } else if (upper.includes('2T') || upper.includes('90+')) {
    isSecondHalf = true;
  } else {
    const matchNum = upper.match(/\d+/);
    if (matchNum) {
      const mins = Number(matchNum[0]);
      if (Number.isFinite(mins) && mins > 45) {
        isSecondHalf = true;
      }
    }
  }
  if (side === 'local') return isSecondHalf ? 'local2T' : 'local1T';
  return isSecondHalf ? 'visit2T' : 'visit1T';
}

export function compressImageFile(
  file: File,
  maxWidth = 1400,
  quality = 0.84
): Promise<{ base64: string; dataUrl: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('No se pudo crear el contexto de imagen.');
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        const base64 = dataUrl.split(',')[1] || '';
        URL.revokeObjectURL(objectUrl);
        resolve({ base64, dataUrl, mimeType: 'image/jpeg' });
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      const reader = new FileReader();
      reader.onload = (e) => {
        const dataUrl = String(e.target?.result ?? '');
        const base64 = dataUrl.split(',')[1] || '';
        resolve({ base64, dataUrl, mimeType: file.type || 'image/jpeg' });
      };
      reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
      reader.readAsDataURL(file);
    };
    img.src = objectUrl;
  });
}

export function compressThumbnailDataUrl(sourceDataUrl: string, maxWidth = 480): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      let width = img.naturalWidth || img.width;
      let height = img.naturalHeight || img.height;
      if (width > maxWidth) {
        height = Math.round((height * maxWidth) / width);
        width = maxWidth;
      }
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(sourceDataUrl.slice(0, 240000));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      let out = canvas.toDataURL('image/jpeg', 0.65);
      if (out.length > 240000) {
        out = canvas.toDataURL('image/jpeg', 0.4);
      }
      resolve(out.slice(0, 245000));
    };
    img.onerror = () => resolve('');
    img.src = sourceDataUrl;
  });
}
