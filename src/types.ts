export type TeamSide = 'local' | 'visitante';
export type TabKey =
  | 'datos'
  | 'local'
  | 'visitante'
  | 'estadisticas'
  | 'incidencias'
  | 'penales'
  | 'planilla';
export type ClockPeriod = '1T' | '2T' | 'ADICIONAL';
export type PossessionOwner = 'local' | 'visitante' | 'neutral';
export type PenaltyResult = 'pendiente' | 'gol' | 'fallado';
export type SubWindow = 'V1' | 'V2' | 'V3' | 'VT' | 'VE';
export type PlayerCategory = '' | 'M' | 'P';
export type ArrivalCategory =
  | 'Ataque'
  | 'Defensa'
  | 'Disciplina'
  | 'Portería'
  | 'Balón Parado'
  | 'VAR';
export type ArrivalOutcome = 'exito' | 'fallo' | 'neutral';

export type StatKey =
  | 'goles'
  | 'corners'
  | 'cambios'
  | 'llegadas'
  | 'tirosPuerta'
  | 'faltas'
  | 'amarillas'
  | 'rojas'
  | 'fueraJuego';

export interface PlayerEntry {
  num: string;
  nombre: string;
  categoria?: PlayerCategory;
  camb: boolean;
  gol: number;
  ta: boolean;
  tr: boolean;
}

export interface TeamSheet {
  nombre: string;
  dt: string;
  at: string;
  pf: string;
  formacion: string;
  colorUniforme: string;
  titulares: PlayerEntry[];
  suplentes: PlayerEntry[];
}

export interface StatPair {
  local1T: number;
  local2T: number;
  visit1T: number;
  visit2T: number;
}

export type MatchStats = Record<StatKey, StatPair>;

export interface PossessionState {
  local1T: number;
  local2T: number;
  secLocal1T: number;
  secVisit1T: number;
  secLocal2T: number;
  secVisit2T: number;
}

export interface ClockState {
  periodo: ClockPeriod;
  elapsed1T: number;
  elapsed2T: number;
  elapsedAdic: number;
  addedMinutes: number;
  running: boolean;
  lastTickTimestamp?: number | null;
  possessionOwner: PossessionOwner;
}

export interface GoalEvent {
  id: string;
  team: TeamSide;
  minuto: string;
  jugador: string;
}

export interface SubEvent {
  id: string;
  team: TeamSide;
  minuto: string;
  ventana?: SubWindow;
  sale: string;
  entra: string;
}

export interface ArrivalEvent {
  id: string;
  team: TeamSide;
  minuto: string;
  categoria: ArrivalCategory;
  accion: string;
  jugador: string;
  resultado: ArrivalOutcome;
  statKeys?: StatKey[];
}

export interface SignaturesState {
  dtLocal: string;
  dtVisitante: string;
  arbitro: string;
}

export interface PenaltyKick {
  id: string;
  team: TeamSide;
  ronda: number;
  jugador: string;
  resultado: PenaltyResult;
}

export interface PenaltyShootoutState {
  habilitado: boolean;
  primerCobrador: TeamSide;
  cobros: PenaltyKick[];
}

export interface MatchSheet {
  id: string;
  ownerId?: string;
  roomCode: string;
  updatedAtLocal: number;
  fecha: string;
  hora: string;
  cancha: string;
  categoria: string;
  torneo: string;
  arbitro: string;
  autoCalcGoals: boolean;
  manualScoreLocal: number;
  manualScoreVisit: number;
  local: TeamSheet;
  visitante: TeamSheet;
  stats: MatchStats;
  posesion: PossessionState;
  reloj: ClockState;
  golesEventos: GoalEvent[];
  cambiosEventos: SubEvent[];
  llegadasEventos: ArrivalEvent[];
  penales: PenaltyShootoutState;
  observaciones: string;
  firmas: SignaturesState;
  hasRemoteRecord?: boolean;
}

export interface MatchMediaItem {
  id: string;
  ownerId: string;
  matchId: string;
  side: TeamSide;
  fileName: string;
  mimeType: string;
  dataUrl: string;
  createdAt?: unknown;
}

export interface ScanRosterResponse {
  nombreEquipo: string;
  dt: string;
  at: string;
  pf: string;
  formacion: string;
  titulares: Array<{ num: string; nombre: string }>;
  suplentes: Array<{ num: string; nombre: string }>;
}
