import type { User } from 'firebase/auth';
import { serverTimestamp } from 'firebase/firestore';
import type {
  ArrivalCategory,
  ArrivalOutcome,
  MatchSheet,
  MatchStats,
  PlayerEntry,
  StatKey,
  SubWindow,
  TeamSheet,
  TeamSide,
} from '../types';

export interface ArrivalActionDef {
  label: string;
  dotColor: string;
  defaultOutcome: ArrivalOutcome;
  statKeys?: StatKey[];
}

export const ARRIVAL_CATEGORIES: ArrivalCategory[] = [
  'Ataque',
  'Defensa',
  'Disciplina',
  'Portería',
  'Balón Parado',
  'VAR',
];

export const ARRIVAL_ACTION_CATALOG: Record<ArrivalCategory, ArrivalActionDef[]> = {
  Ataque: [
    { label: 'Gol', dotColor: '#10b981', defaultOutcome: 'exito', statKeys: ['llegadas', 'goles'] },
    { label: 'Remate al Arco', dotColor: '#2563eb', defaultOutcome: 'exito', statKeys: ['llegadas', 'tirosPuerta'] },
    { label: 'Remate Fuera', dotColor: '#64748b', defaultOutcome: 'fallo', statKeys: ['llegadas'] },
    { label: 'Pase Completado', dotColor: '#22c55e', defaultOutcome: 'exito' },
    { label: 'Pase Fallado', dotColor: '#ef4444', defaultOutcome: 'fallo' },
    { label: 'Centro', dotColor: '#8b5cf6', defaultOutcome: 'exito', statKeys: ['llegadas'] },
    { label: 'Regate', dotColor: '#f59e0b', defaultOutcome: 'exito' },
    { label: 'Asistencia', dotColor: '#14b8a6', defaultOutcome: 'exito' },
  ],
  Defensa: [
    { label: 'Intercepción', dotColor: '#10b981', defaultOutcome: 'exito' },
    { label: 'Despeje', dotColor: '#38bdf8', defaultOutcome: 'exito' },
    { label: 'Entrada / Quite', dotColor: '#22c55e', defaultOutcome: 'exito' },
    { label: 'Bloqueo', dotColor: '#8b5cf6', defaultOutcome: 'exito' },
    { label: 'Duelo Perdido', dotColor: '#ef4444', defaultOutcome: 'fallo' },
  ],
  Disciplina: [
    { label: 'Falta Cometida', dotColor: '#f59e0b', defaultOutcome: 'fallo', statKeys: ['faltas'] },
    { label: 'Falta Recibida', dotColor: '#38bdf8', defaultOutcome: 'exito' },
    { label: 'Tarjeta Amarilla', dotColor: '#eab308', defaultOutcome: 'fallo', statKeys: ['amarillas'] },
    { label: 'Tarjeta Roja', dotColor: '#ef4444', defaultOutcome: 'fallo', statKeys: ['rojas'] },
    { label: 'Fuera de Juego', dotColor: '#64748b', defaultOutcome: 'neutral', statKeys: ['fueraJuego'] },
  ],
  Portería: [
    { label: 'Atajada', dotColor: '#10b981', defaultOutcome: 'exito' },
    { label: 'Salida / Centro', dotColor: '#38bdf8', defaultOutcome: 'exito' },
    { label: 'Saque de Meta', dotColor: '#64748b', defaultOutcome: 'neutral' },
    { label: 'Penal Atajado', dotColor: '#22c55e', defaultOutcome: 'exito' },
  ],
  'Balón Parado': [
    { label: 'Tiro de Esquina', dotColor: '#8b5cf6', defaultOutcome: 'exito', statKeys: ['corners'] },
    { label: 'Tiro Libre', dotColor: '#2563eb', defaultOutcome: 'exito', statKeys: ['llegadas'] },
    { label: 'Saque de Banda', dotColor: '#64748b', defaultOutcome: 'neutral' },
    { label: 'Penal a Favor', dotColor: '#10b981', defaultOutcome: 'exito', statKeys: ['llegadas'] },
  ],
  VAR: [
    { label: 'Revisión Gol', dotColor: '#8b5cf6', defaultOutcome: 'neutral' },
    { label: 'Revisión Penal', dotColor: '#f59e0b', defaultOutcome: 'neutral' },
    { label: 'Revisión Tarjeta Roja', dotColor: '#ef4444', defaultOutcome: 'neutral' },
    { label: 'Decisión Confirmada', dotColor: '#10b981', defaultOutcome: 'exito' },
  ],
};

export const SUB_WINDOWS: Array<{ value: SubWindow; label: string; hint: string }> = [
  { value: 'V1', label: 'V1', hint: 'Ventana 1' },
  { value: 'V2', label: 'V2', hint: 'Ventana 2' },
  { value: 'V3', label: 'V3', hint: 'Ventana 3' },
  { value: 'VT', label: 'VT', hint: 'Entretiempo' },
  { value: 'VE', label: 'VE', hint: 'Ventana Extra' },
];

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

export const TEAM_UNIFORM_COLORS: Array<{ hex: string; name: string }> = [
  { hex: '#0284c7', name: 'Azul' },
  { hex: '#1d4ed8', name: 'Azul Rey' },
  { hex: '#dc2626', name: 'Rojo' },
  { hex: '#16a34a', name: 'Verde' },
  { hex: '#f59e0b', name: 'Amarillo' },
  { hex: '#f97316', name: 'Naranja' },
  { hex: '#ffffff', name: 'Blanco' },
  { hex: '#111827', name: 'Negro' },
  { hex: '#7c3aed', name: 'Morado' },
  { hex: '#991b1b', name: 'Vinotinto' },
];

export function normalizeHexColor(val: unknown, fallback: string): string {
  const s = String(val ?? '').trim().toLowerCase();
  return /^#[0-9a-f]{6}$/.test(s) ? s : fallback;
}

export function getTeamUniformColor(
  team: Partial<Pick<TeamSheet, 'colorUniforme'>> | undefined,
  side: TeamSide
): string {
  const fallback = side === 'local' ? '#0284c7' : '#f59e0b';
  return normalizeHexColor(team?.colorUniforme, fallback);
}

export function getContrastTextColor(hex: string): string {
  const clean = normalizeHexColor(hex, '#0284c7').slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#0f172a' : '#ffffff';
}

export function getUniformColorLabel(hex: string): string {
  const norm = normalizeHexColor(hex, '#0284c7');
  const match = TEAM_UNIFORM_COLORS.find((c) => c.hex.toLowerCase() === norm);
  return match ? match.name : norm.toUpperCase();
}

function createPlayer(num: string): PlayerEntry {
  return { num, nombre: '', categoria: '', camb: false, gol: 0, ta: false, tr: false };
}

export function createBlankTeam(defaultName: string, defaultColor = '#0284c7'): TeamSheet {
  return {
    nombre: defaultName,
    dt: '',
    at: '',
    pf: '',
    formacion: '4-4-2',
    colorUniforme: defaultColor,
    titulares: Array.from({ length: 11 }, (_, i) => createPlayer(String(i + 1))),
    suplentes: Array.from({ length: 11 }, (_, i) => createPlayer(String(i + 12))),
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
    local: createBlankTeam('EQUIPO LOCAL', '#0284c7'),
    visitante: createBlankTeam('EQUIPO VISITANTE', '#f59e0b'),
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
    llegadasEventos: [],
    penales: {
      habilitado: false,
      primerCobrador: 'local',
      cobros: [],
    },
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
  const cat = p?.categoria === 'M' || p?.categoria === 'P' ? p.categoria : '';
  return {
    num: clampStr(p?.num ?? fallbackNum, 10),
    nombre: clampStr(p?.nombre ?? '', 100),
    categoria: cat,
    camb: Boolean(p?.camb),
    gol: clampInt(p?.gol ?? 0, 0, 20),
    ta: Boolean(p?.ta),
    tr: Boolean(p?.tr),
  };
}

function sanitizeTeam(
  t: Partial<TeamSheet> | undefined,
  defaultName: string,
  defaultColor: string
): TeamSheet {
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
    colorUniforme: normalizeHexColor(t?.colorUniforme, defaultColor),
    titulares: Array.from({ length: 11 }, (_, i) => sanitizePlayer(titularesSrc[i], String(i + 1))),
    suplentes: Array.from({ length: 11 }, (_, i) => sanitizePlayer(suplentesSrc[i], String(i + 12))),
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
    local: sanitizeTeam(raw.local, 'EQUIPO LOCAL', '#0284c7'),
    visitante: sanitizeTeam(raw.visitante, 'EQUIPO VISITANTE', '#f59e0b'),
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
      ? raw.cambiosEventos.slice(0, 30).map((s, i) => {
          const validWin =
            s?.ventana === 'V1' ||
            s?.ventana === 'V2' ||
            s?.ventana === 'V3' ||
            s?.ventana === 'VT' ||
            s?.ventana === 'VE'
              ? s.ventana
              : undefined;
          return {
            id: clampStr(s?.id ?? `s_${i}`, 64),
            team: s?.team === 'visitante' ? 'visitante' : 'local',
            minuto: clampStr(s?.minuto ?? '', 20),
            ...(validWin ? { ventana: validWin } : {}),
            sale: clampStr(s?.sale ?? '', 120),
            entra: clampStr(s?.entra ?? '', 120),
          };
        })
      : [],
    llegadasEventos: Array.isArray(raw.llegadasEventos)
      ? raw.llegadasEventos.slice(0, 150).map((ev, i) => {
          const validCat: ArrivalCategory = ARRIVAL_CATEGORIES.includes(
            ev?.categoria as ArrivalCategory
          )
            ? (ev.categoria as ArrivalCategory)
            : 'Ataque';
          const validOutcome: ArrivalOutcome =
            ev?.resultado === 'fallo' || ev?.resultado === 'neutral' ? ev.resultado : 'exito';
          const validStats = Array.isArray(ev?.statKeys)
            ? ev.statKeys.filter((k): k is StatKey =>
                STAT_METRICS.some((m) => m.key === k)
              )
            : undefined;
          return {
            id: clampStr(ev?.id ?? `ll_${i}`, 64),
            team: ev?.team === 'visitante' ? 'visitante' : 'local',
            minuto: clampStr(ev?.minuto ?? '', 20),
            categoria: validCat,
            accion: clampStr(ev?.accion ?? 'Llegada', 60),
            jugador: clampStr(ev?.jugador ?? '', 120),
            resultado: validOutcome,
            ...(validStats && validStats.length > 0 ? { statKeys: validStats } : {}),
          };
        })
      : [],
    penales: {
      habilitado: Boolean(raw.penales?.habilitado),
      primerCobrador: raw.penales?.primerCobrador === 'visitante' ? 'visitante' : 'local',
      cobros: Array.isArray(raw.penales?.cobros)
        ? raw.penales.cobros.slice(0, 100).map((k, i) => ({
            id: clampStr(k?.id ?? `pk_${i}`, 64),
            team: k?.team === 'visitante' ? 'visitante' : 'local',
            ronda: clampInt(k?.ronda ?? 1, 1, 50),
            jugador: clampStr(k?.jugador ?? '', 120),
            resultado:
              k?.resultado === 'gol' || k?.resultado === 'fallado' ? k.resultado : 'pendiente',
          }))
        : [],
    },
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
    llegadasEventos: clean.llegadasEventos,
    penales: clean.penales,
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

export function getPenaltyScore(match: MatchSheet, side: TeamSide): number {
  return (match.penales?.cobros ?? []).filter(
    (k) => k.team === side && k.resultado === 'gol'
  ).length;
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
  maxDimension = 1800,
  quality = 0.85
): Promise<{ base64: string; dataUrl: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const origW = img.naturalWidth || img.width;
        const origH = img.naturalHeight || img.height;
        const longest = Math.max(origW, origH, 1);
        const scale = Math.min(1, maxDimension / longest);
        const width = Math.max(1, Math.round(origW * scale));
        const height = Math.max(1, Math.round(origH * scale));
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

export const ROSTER_CSV_EXTRACTION_PROMPT = `Actúa como un experto en extracción de datos de documentos manuscritos y digitalización deportiva. Tu tarea es analizar una imagen de "PLANILLA DE PARTIDO" de fútbol amateur y convertir toda la información de los jugadores a un formato CSV estricto.

### ESTRUCTURA DE SALIDA REQUERIDA (CSV)
El archivo CSV debe tener exactamente las siguientes columnas en este orden:
Numero,Nombre,Rol,Tecnico,Asistente,Preparador

### REGLAS DE EXTRACCIÓN Y MAPEO
1. Numero: Extraer de la columna "No. Cam" (número de camiseta).
2. Nombre: Extraer de la columna "Nombre del jugador". Corregir ortografía básica manteniendo los nombres propios.
3. Rol:
   - Si el jugador está en la tabla principal superior, escribir exactamente "Titular".
   - Si el jugador está en la sección inferior "Sustitutos", escribir exactamente "Sustituto".
4. Tecnico: Extraer el nombre del "Director técnico". Repetir este valor en todas las filas de jugadores.
5. Asistente: Extraer el nombre del "Asistente técnico". Repetir este valor en todas las filas de jugadores.
6. Preparador: Extraer el nombre del "Preparador físico". Repetir este valor en todas las filas de jugadores.

### REGLAS DE FORMATO
- Devuelve ÚNICAMENTE el bloque de código CSV, sin explicaciones adicionales antes ni después.
- Incluye la fila de encabezados.
- Usa comas (,) como separador.
- Si un campo está vacío, deja dos comas consecutivas (,,).
- No uses punto y coma (;).
- Asegúrate de incluir a todos los jugadores (titulares y suplentes) sin omitir ninguno.
- Si un nombre contiene una coma, enciérralo entre comillas dobles.
- Mantén las mayúsculas y minúsculas tal como se leen en la planilla (con corrección mínima de legibilidad).`;

function normalizeHeaderCell(val: string): string {
  return val
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export interface ParsedRosterCsvResult {
  titulares: Array<{ num: string; nombre: string }>;
  suplentes: Array<{ num: string; nombre: string }>;
  dt: string;
  at: string;
  pf: string;
}

export function parseRosterCsv(rawInput: string): ParsedRosterCsvResult {
  const cleaned = rawInput
    .replace(/^\uFEFF/, '')
    .replace(/^```(?:csv|txt)?\s*/gim, '')
    .replace(/^```\s*$/gim, '')
    .trim();

  const rawLines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (rawLines.length === 0) {
    throw new Error('El contenido CSV está vacío.');
  }

  const firstLine = rawLines[0];
  const delimiter = firstLine.includes(',')
    ? ','
    : firstLine.includes(';')
      ? ';'
      : firstLine.includes('\t')
        ? '\t'
        : ',';

  const rows = rawLines.map((line) => splitCsvLine(line, delimiter));
  const headerNorm = rows[0].map(normalizeHeaderCell);

  let colNum = -1;
  let colNombre = -1;
  let colRol = -1;
  let colDt = -1;
  let colAt = -1;
  let colPf = -1;

  headerNorm.forEach((cell, idx) => {
    if (!cell) return;
    if (colNum === -1 && (cell === 'numero' || cell === 'num' || cell === 'no' || cell === 'nocam' || cell === 'dorsal' || cell === 'camiseta')) {
      colNum = idx;
    } else if (colNombre === -1 && (cell === 'nombre' || cell === 'jugador' || cell === 'nombredeljugador' || cell === 'nombrejugador')) {
      colNombre = idx;
    } else if (colRol === -1 && (cell === 'rol' || cell === 'tipo' || cell === 'seccion' || cell === 'estado' || cell === 'titularsustituto')) {
      colRol = idx;
    } else if (colDt === -1 && (cell === 'tecnico' || cell === 'dt' || cell === 'directortecnico')) {
      colDt = idx;
    } else if (colAt === -1 && (cell === 'asistente' || cell === 'at' || cell === 'asistentetecnico')) {
      colAt = idx;
    } else if (colPf === -1 && (cell === 'preparador' || cell === 'pf' || cell === 'preparadorfisico')) {
      colPf = idx;
    }
  });

  const hasHeader = colNum !== -1 || colNombre !== -1;
  if (hasHeader) {
    if (colNum === -1) colNum = 0;
    if (colNombre === -1) colNombre = colNum === 0 ? 1 : 0;
  } else {
    colNum = 0;
    colNombre = 1;
  }

  const dataRows = hasHeader ? rows.slice(1) : rows;
  const titulares: Array<{ num: string; nombre: string }> = [];
  const suplentes: Array<{ num: string; nombre: string }> = [];
  let dt = '';
  let at = '';
  let pf = '';

  for (const row of dataRows) {
    const num = String(row[colNum] ?? '').trim().slice(0, 10);
    const nombre = String(row[colNombre] ?? '').trim().slice(0, 100);

    // Detect role either from mapped colRol or by scanning extra trailing columns
    let roleRaw = colRol !== -1 ? String(row[colRol] ?? '') : '';
    if (!roleRaw) {
      for (let idx = 0; idx < row.length; idx++) {
        if (idx === colNum || idx === colNombre || idx === colDt || idx === colAt || idx === colPf) continue;
        const norm = normalizeHeaderCell(row[idx] ?? '');
        if (norm === 'titular' || norm === 'sustituto' || norm === 'suplente') {
          roleRaw = norm;
          break;
        }
      }
    }
    const roleNorm = normalizeHeaderCell(roleRaw);

    if (colDt !== -1 && !dt && row[colDt]?.trim()) dt = row[colDt].trim().slice(0, 120);
    if (colAt !== -1 && !at && row[colAt]?.trim()) at = row[colAt].trim().slice(0, 120);
    if (colPf !== -1 && !pf && row[colPf]?.trim()) pf = row[colPf].trim().slice(0, 120);

    // Fallback when no header was provided and extra columns exist after role
    if (!hasHeader && row.length >= 6) {
      if (!dt && row[3]?.trim()) dt = row[3].trim().slice(0, 120);
      if (!at && row[4]?.trim()) at = row[4].trim().slice(0, 120);
      if (!pf && row[5]?.trim()) pf = row[5].trim().slice(0, 120);
    }

    if (!num && !nombre) continue;

    if (roleNorm === 'sustituto' || roleNorm === 'suplente') {
      if (suplentes.length < 11) suplentes.push({ num, nombre });
    } else if (roleNorm === 'titular') {
      if (titulares.length < 11) titulares.push({ num, nombre });
    } else if (titulares.length < 11) {
      titulares.push({ num, nombre });
    } else if (suplentes.length < 11) {
      suplentes.push({ num, nombre });
    }
  }

  if (titulares.length === 0 && suplentes.length === 0) {
    throw new Error('No se encontraron filas de jugadores válidas en el CSV.');
  }

  return { titulares, suplentes, dt, at, pf };
}

export interface RosterCsvRow {
  num: string;
  nombre: string;
  rol: 'Titular' | 'Sustituto';
}

const ROSTER_CSV_COLUMNS = ['Numero', 'Nombre', 'Rol', 'Tecnico', 'Asistente', 'Preparador'];

function escapeCsvCell(value: string): string {
  const s = String(value ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildRosterCsv(
  rows: RosterCsvRow[],
  meta: { dt: string; at: string; pf: string }
): string {
  const lines = [ROSTER_CSV_COLUMNS.join(',')];
  for (const r of rows) {
    lines.push(
      [r.num, r.nombre, r.rol, meta.dt, meta.at, meta.pf].map(escapeCsvCell).join(',')
    );
  }
  return `${lines.join('\n')}\n`;
}

export function buildRosterCsvFilename(teamName: string): string {
  const slug = String(teamName ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  return `${slug || 'equipo'}.csv`;
}


