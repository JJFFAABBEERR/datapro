import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Clock,
  Plus,
  Trophy,
  X,
} from 'lucide-react';
import type {
  ArrivalCategory,
  ArrivalEvent,
  ArrivalOutcome,
  MatchSheet,
  PlayerEntry,
  SubWindow,
  TeamSide,
} from '../types';
import {
  ARRIVAL_ACTION_CATALOG,
  ARRIVAL_CATEGORIES,
  formatPlayerLabel,
  getContrastTextColor,
  getFormattedClockInfo,
  getTeamUniformColor,
  SUB_WINDOWS,
} from '../utils/matchHelpers';

export interface PlayerSelectionRef {
  group: 'titulares' | 'suplentes';
  index: number;
}

interface EventsTabProps {
  match: MatchSheet;
  onAddGoal: (
    team: TeamSide,
    minuto: string,
    playerRef: PlayerSelectionRef,
    jugadorLabel: string
  ) => void;
  onRemoveGoal: (id: string) => void;
  onAddSub: (
    team: TeamSide,
    minuto: string,
    ventana: SubWindow,
    outIndex: number,
    inIndex: number,
    saleLabel: string,
    entraLabel: string
  ) => void;
  onRemoveSub: (id: string) => void;
  onAddArrival: (arrival: Omit<ArrivalEvent, 'id'>) => void;
  onRemoveArrival: (id: string) => void;
  onNotify: (msg: string, tone?: 'success' | 'warning' | 'error') => void;
}

function formatOptionText(p: PlayerEntry, fallbackRole: string): string {
  const num = p.num.trim() || '?';
  const nombre = p.nombre.trim();
  return nombre ? `#${num} · ${nombre}` : `#${num} (${fallbackRole})`;
}

const OUTCOME_OPTIONS: Array<{ value: ArrivalOutcome; label: string }> = [
  { value: 'exito', label: 'Éxito' },
  { value: 'fallo', label: 'Fallo' },
  { value: 'neutral', label: 'Neutral' },
];

export const EventsTab: React.FC<EventsTabProps> = ({
  match,
  onAddGoal,
  onRemoveGoal,
  onAddSub,
  onRemoveSub,
  onAddArrival,
  onRemoveArrival,
  onNotify,
}) => {
  const clockInfo = getFormattedClockInfo(match);

  const localColor = getTeamUniformColor(match.local, 'local');
  const localText = getContrastTextColor(localColor);
  const visitColor = getTeamUniformColor(match.visitante, 'visitante');
  const visitText = getContrastTextColor(visitColor);

  const [arrTeam, setArrTeam] = useState<TeamSide>('local');
  const [arrCategory, setArrCategory] = useState<ArrivalCategory>('Ataque');
  const [arrAction, setArrAction] = useState<string>('Gol');
  const [arrPlayer, setArrPlayer] = useState<string>('');
  const [arrOutcome, setArrOutcome] = useState<ArrivalOutcome>('exito');
  const [arrMinute, setArrMinute] = useState<string>('');

  const [goalTeam, setGoalTeam] = useState<TeamSide>('local');
  const [goalMinute, setGoalMinute] = useState('');
  const [goalPlayerValue, setGoalPlayerValue] = useState('');

  const [subTeam, setSubTeam] = useState<TeamSide>('local');
  const [subMinute, setSubMinute] = useState('');
  const [subWindow, setSubWindow] = useState<SubWindow>('V1');
  const [subOutIndex, setSubOutIndex] = useState('');
  const [subInIndex, setSubInIndex] = useState('');

  const arrRoster = match[arrTeam];
  const categoryActions = ARRIVAL_ACTION_CATALOG[arrCategory];
  const activeActionDef =
    categoryActions.find((a) => a.label === arrAction) || categoryActions[0];

  const localArrivalsCount =
    (match.stats.llegadas.local1T || 0) + (match.stats.llegadas.local2T || 0);
  const visitArrivalsCount =
    (match.stats.llegadas.visit1T || 0) + (match.stats.llegadas.visit2T || 0);

  const goalRoster = match[goalTeam];
  const subRoster = match[subTeam];

  const localSubCount = match.cambiosEventos.filter((s) => s.team === 'local').length;
  const visitSubCount = match.cambiosEventos.filter((s) => s.team === 'visitante').length;
  const activeTeamSubs = match.cambiosEventos.filter((s) => s.team === subTeam);
  const activeSubCount = activeTeamSubs.length;
  const activeTeamName = subRoster.nombre || (subTeam === 'local' ? 'Local' : 'Visitante');
  const usedWindowsForTeam = new Set(
    activeTeamSubs.map((s) => s.ventana).filter((v): v is SubWindow => Boolean(v))
  );
  const reachedLimit = activeSubCount >= 5;
  const blockedWithoutExtra = reachedLimit && subWindow !== 'VE';

  const handleSelectArrivalCategory = (cat: ArrivalCategory) => {
    setArrCategory(cat);
    const firstAction = ARRIVAL_ACTION_CATALOG[cat][0];
    if (firstAction) {
      setArrAction(firstAction.label);
      setArrOutcome(firstAction.defaultOutcome);
    }
  };

  const handleSelectArrivalAction = (actionLabel: string) => {
    setArrAction(actionLabel);
    const found = categoryActions.find((a) => a.label === actionLabel);
    if (found) {
      setArrOutcome(found.defaultOutcome);
    }
  };

  const handleArrivalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const min = arrMinute.trim() || clockInfo.eventMinuteStr;
    onAddArrival({
      team: arrTeam,
      minuto: min,
      categoria: arrCategory,
      accion: activeActionDef.label,
      jugador: arrPlayer,
      resultado: arrOutcome,
      statKeys: activeActionDef.statKeys,
    });
    setArrMinute('');
  };

  const handleGoalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalPlayerValue) {
      onNotify('Selecciona el jugador que anotó el gol.', 'warning');
      return;
    }
    const [groupRaw, idxRaw] = goalPlayerValue.split(':');
    const group = groupRaw === 'suplentes' ? 'suplentes' : 'titulares';
    const index = Number(idxRaw);
    const player = goalRoster[group][index];
    if (!player) {
      onNotify('Selecciona un jugador válido de la nómina.', 'warning');
      return;
    }

    const min = goalMinute.trim() || clockInfo.eventMinuteStr;
    const label = formatPlayerLabel(player);
    onAddGoal(goalTeam, min, { group, index }, label);
    setGoalMinute('');
    setGoalPlayerValue('');
  };

  const handleSubSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (blockedWithoutExtra) {
      onNotify(
        `Alerta: ${activeTeamName} llegó a ${activeSubCount} cambios. Solo se permite otro cambio usando la ventana extra (VE).`,
        'warning'
      );
      return;
    }
    if (subOutIndex === '' || subInIndex === '') {
      onNotify('Selecciona el titular que sale y el suplente que entra.', 'warning');
      return;
    }
    const outIdx = Number(subOutIndex);
    const inIdx = Number(subInIndex);
    const outPlayer = subRoster.titulares[outIdx];
    const inPlayer = subRoster.suplentes[inIdx];
    if (!outPlayer || !inPlayer) {
      onNotify('Selecciona jugadores válidos de titulares y suplentes.', 'warning');
      return;
    }

    const min = subMinute.trim() || clockInfo.eventMinuteStr;
    onAddSub(
      subTeam,
      min,
      subWindow,
      outIdx,
      inIdx,
      formatPlayerLabel(outPlayer),
      formatPlayerLabel(inPlayer)
    );
    setSubMinute('');
    setSubOutIndex('');
    setSubInIndex('');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
      {/* Llegadas y Acciones por Equipo */}
      <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-indigo-300 flex items-center gap-2">
              <Activity className="w-4 h-4 text-indigo-400" />
              Llegadas y Acciones por Equipo
            </h2>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400 mt-1">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-2 h-2 rounded-full border border-white/50"
                  style={{ backgroundColor: localColor }}
                />
                <span>{match.local.nombre || 'Local'}:</span>
                <strong className="text-white tabular-nums">{localArrivalsCount} llegadas</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-2 h-2 rounded-full border border-white/50"
                  style={{ backgroundColor: visitColor }}
                />
                <span>{match.visitante.nombre || 'Visitante'}:</span>
                <strong className="text-white tabular-nums">{visitArrivalsCount} llegadas</strong>
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setArrMinute(clockInfo.eventMinuteStr)}
            className="min-h-[36px] px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-indigo-300 border border-slate-700 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Clock className="w-3.5 h-3.5" />
            Usar reloj ({clockInfo.eventMinuteStr})
          </button>
        </div>

        <form onSubmit={handleArrivalSubmit} className="space-y-3">
          {/* Selector de Equipo superior */}
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-800 bg-slate-950 p-1">
            <button
              type="button"
              onClick={() => {
                setArrTeam('local');
                setArrPlayer('');
              }}
              style={
                arrTeam === 'local'
                  ? { backgroundColor: localColor, color: localText }
                  : undefined
              }
              className={`min-h-[42px] px-3 py-2 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors ${
                arrTeam === 'local'
                  ? 'shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-slate-900'
              }`}
            >
              <span
                className="w-2.5 h-2.5 rounded-full border border-white/70 shrink-0"
                style={{ backgroundColor: localColor }}
              />
              <span className="truncate">{match.local.nombre || 'Local'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setArrTeam('visitante');
                setArrPlayer('');
              }}
              style={
                arrTeam === 'visitante'
                  ? { backgroundColor: visitColor, color: visitText }
                  : undefined
              }
              className={`min-h-[42px] px-3 py-2 rounded-lg text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors ${
                arrTeam === 'visitante'
                  ? 'shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-slate-900'
              }`}
            >
              <span
                className="w-2.5 h-2.5 rounded-full border border-white/70 shrink-0"
                style={{ backgroundColor: visitColor }}
              />
              <span className="truncate">{match.visitante.nombre || 'Visitante'}</span>
            </button>
          </div>

          {/* Categorías */}
          <div className="flex flex-wrap gap-1.5">
            {ARRIVAL_CATEGORIES.map((cat) => {
              const active = arrCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => handleSelectArrivalCategory(cat)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                    active
                      ? 'border-indigo-400 bg-indigo-500/20 text-white shadow-sm'
                      : 'border-slate-800 bg-slate-950 text-slate-300 hover:text-white hover:border-slate-700'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          {/* Cuadrícula de Acciones */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {categoryActions.map((act) => {
              const selected = activeActionDef.label === act.label;
              return (
                <button
                  key={act.label}
                  type="button"
                  onClick={() => handleSelectArrivalAction(act.label)}
                  className={`min-h-[44px] px-3 py-2 rounded-xl border text-left text-xs sm:text-sm font-semibold flex items-center gap-2.5 transition-colors ${
                    selected
                      ? 'border-emerald-500 bg-slate-950 text-white ring-1 ring-emerald-500/40'
                      : 'border-slate-800 bg-slate-950/70 text-slate-200 hover:border-slate-700 hover:bg-slate-950'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: act.dotColor }}
                  />
                  <span className="truncate">{act.label}</span>
                </button>
              );
            })}
          </div>

          {/* Jugador protagonista + Resultado + Minuto */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-5">
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Jugador protagonista
              </label>
              <select
                aria-label="Jugador protagonista"
                value={arrPlayer}
                onChange={(e) => setArrPlayer(e.target.value)}
                className="w-full h-11 bg-slate-950 border border-slate-800 rounded-xl px-3 text-xs sm:text-sm text-white focus:border-indigo-400 focus:outline-none"
              >
                <option value="">-- Sin jugador específico --</option>
                <optgroup label={`Titulares · ${arrRoster.nombre || 'Equipo'}`}>
                  {arrRoster.titulares.map((p, idx) => (
                    <option key={`at-${idx}`} value={formatPlayerLabel(p)}>
                      {formatOptionText(p, 'Titular')}
                    </option>
                  ))}
                </optgroup>
                <optgroup label={`Suplentes · ${arrRoster.nombre || 'Equipo'}`}>
                  {arrRoster.suplentes.map((p, idx) => (
                    <option key={`as-${idx}`} value={formatPlayerLabel(p)}>
                      {formatOptionText(p, 'Suplente')}
                    </option>
                  ))}
                </optgroup>
              </select>
            </div>

            <div className="md:col-span-5">
              <span className="block text-xs font-medium text-slate-400 mb-1">Resultado</span>
              <div className="grid grid-cols-3 gap-1.5">
                {OUTCOME_OPTIONS.map((opt) => {
                  const active = arrOutcome === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setArrOutcome(opt.value)}
                      className={`h-11 rounded-xl border text-xs sm:text-sm font-bold transition-colors ${
                        active
                          ? opt.value === 'exito'
                            ? 'bg-indigo-600 border-indigo-400 text-white'
                            : opt.value === 'fallo'
                              ? 'bg-rose-600 border-rose-400 text-white'
                              : 'bg-slate-700 border-slate-500 text-white'
                          : 'bg-slate-950 border-slate-800 text-slate-300 hover:text-white hover:border-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-400 mb-1">Minuto</label>
              <input
                type="text"
                aria-label="Minuto de la llegada o acción"
                value={arrMinute}
                onChange={(e) => setArrMinute(e.target.value)}
                placeholder={clockInfo.eventMinuteStr}
                className="w-full h-11 bg-slate-950 border border-slate-800 rounded-xl px-3 text-xs font-mono text-white text-center focus:border-indigo-400 focus:outline-none"
              />
            </div>
          </div>

          <button
            type="submit"
            className="w-full min-h-[44px] bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Registrar {activeActionDef.label} ({arrTeam === 'local' ? match.local.nombre || 'Local' : match.visitante.nombre || 'Visitante'})
          </button>
        </form>

        {/* Historial de llegadas y acciones */}
        <div className="space-y-2 pt-1">
          {match.llegadasEventos.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-3">
              Sin llegadas ni acciones registradas todavía.
            </p>
          ) : (
            [...match.llegadasEventos].reverse().map((ev) => {
              const evColor = ev.team === 'local' ? localColor : visitColor;
              const evTeamName =
                ev.team === 'local'
                  ? match.local.nombre || 'Local'
                  : match.visitante.nombre || 'Visitante';
              const actionMeta = ARRIVAL_ACTION_CATALOG[ev.categoria]?.find(
                (item) => item.label === ev.accion
              );
              return (
                <div
                  key={ev.id}
                  className="flex items-center justify-between bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2.5 text-xs gap-2"
                >
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-white/60 shrink-0"
                      style={{ backgroundColor: evColor }}
                    />
                    <span className="font-semibold text-white truncate max-w-[140px]">
                      {evTeamName}
                    </span>
                    <span className="font-mono font-bold text-indigo-300 shrink-0">
                      {ev.minuto}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] text-slate-300 shrink-0">
                      {ev.categoria}
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-100">
                      {actionMeta && (
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: actionMeta.dotColor }}
                        />
                      )}
                      {ev.accion}
                    </span>
                    {ev.jugador && (
                      <span className="text-slate-300 truncate">· {ev.jugador}</span>
                    )}
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                        ev.resultado === 'exito'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : ev.resultado === 'fallo'
                            ? 'bg-rose-500/20 text-rose-300'
                            : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {ev.resultado === 'exito'
                        ? 'Éxito'
                        : ev.resultado === 'fallo'
                          ? 'Fallo'
                          : 'Neutral'}
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label="Eliminar acción"
                    onClick={() => onRemoveArrival(ev.id)}
                    className="w-8 h-8 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-900 flex items-center justify-center shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Registro de Goles */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-emerald-400 flex items-center gap-2">
            <Trophy className="w-4 h-4" />
            Goles · Minuto y Jugador
          </h2>
          <button
            type="button"
            onClick={() => setGoalMinute(clockInfo.eventMinuteStr)}
            className="min-h-[36px] px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Clock className="w-3.5 h-3.5" />
            Usar reloj ({clockInfo.eventMinuteStr})
          </button>
        </div>

        <form
          onSubmit={handleGoalSubmit}
          className="grid grid-cols-12 gap-2 bg-slate-950/70 p-3 rounded-xl border border-slate-800"
        >
          <select
            aria-label="Equipo que anotó"
            value={goalTeam}
            onChange={(e) => {
              setGoalTeam(e.target.value as TeamSide);
              setGoalPlayerValue('');
            }}
            className="col-span-4 h-10 bg-slate-900 border border-slate-700 rounded-xl px-2.5 text-xs font-semibold text-white"
          >
            <option value="local">Local</option>
            <option value="visitante">Visitante</option>
          </select>
          <input
            type="text"
            aria-label="Minuto del gol"
            value={goalMinute}
            onChange={(e) => setGoalMinute(e.target.value)}
            placeholder="Min'"
            className="col-span-3 h-10 bg-slate-900 border border-slate-700 rounded-xl px-2.5 text-xs font-mono text-white text-center"
          />
          <select
            aria-label="Jugador goleador"
            value={goalPlayerValue}
            onChange={(e) => setGoalPlayerValue(e.target.value)}
            className="col-span-5 h-10 bg-slate-900 border border-slate-700 rounded-xl px-2.5 text-xs text-white"
          >
            <option value="">Selecciona jugador...</option>
            <optgroup label={`Titulares · ${goalRoster.nombre || 'Equipo'}`}>
              {goalRoster.titulares.map((p, idx) => (
                <option key={`gt-${idx}`} value={`titulares:${idx}`}>
                  {formatOptionText(p, 'Titular')}
                </option>
              ))}
            </optgroup>
            <optgroup label={`Suplentes · ${goalRoster.nombre || 'Equipo'}`}>
              {goalRoster.suplentes.map((p, idx) => (
                <option key={`gs-${idx}`} value={`suplentes:${idx}`}>
                  {formatOptionText(p, 'Suplente')}
                </option>
              ))}
            </optgroup>
          </select>
          <button
            type="submit"
            className="col-span-12 min-h-[42px] mt-1 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-xl text-xs flex items-center justify-center gap-2 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Registrar Gol en Planilla
          </button>
        </form>

        <div className="space-y-2">
          {match.golesEventos.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-4">
              Sin goles registrados en el detalle.
            </p>
          ) : (
            match.golesEventos.map((g) => (
              <div
                key={g.id}
                className="flex items-center justify-between bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2.5 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`font-semibold shrink-0 ${
                      g.team === 'local' ? 'text-sky-400' : 'text-amber-400'
                    }`}
                  >
                    {g.team === 'local' ? 'Local' : 'Visitante'}
                  </span>
                  <span className="text-slate-500" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono font-bold text-emerald-400 shrink-0">
                    {g.minuto}
                  </span>
                  <span className="text-slate-500" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-medium text-white truncate">{g.jugador}</span>
                </div>
                <button
                  type="button"
                  aria-label="Eliminar gol"
                  onClick={() => onRemoveGoal(g.id)}
                  className="w-8 h-8 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-900 flex items-center justify-center shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Registro de Cambios */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-sky-400 flex items-center gap-2">
              <ArrowLeftRight className="w-4 h-4" />
              Cambios · Ventanas y Sustituciones
            </h2>
            <div className="flex items-center gap-3 text-[11px] text-slate-400 mt-1">
              <span>
                Local:{' '}
                <strong className={localSubCount >= 5 ? 'text-amber-400' : 'text-sky-300'}>
                  {localSubCount}/5
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Visitante:{' '}
                <strong className={visitSubCount >= 5 ? 'text-amber-400' : 'text-amber-300'}>
                  {visitSubCount}/5
                </strong>
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSubMinute(clockInfo.eventMinuteStr)}
            className="min-h-[36px] px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Clock className="w-3.5 h-3.5" />
            Usar reloj ({clockInfo.eventMinuteStr})
          </button>
        </div>

        {/* Alerta al llegar a 5 cambios */}
        {reachedLimit && (
          <div
            role="alert"
            className={`rounded-xl px-3 py-2.5 border text-xs flex items-start gap-2 ${
              subWindow === 'VE'
                ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200'
                : 'bg-amber-950/40 border-amber-500/50 text-amber-200'
            }`}
          >
            <AlertTriangle
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                subWindow === 'VE' ? 'text-emerald-400' : 'text-amber-400'
              }`}
            />
            <div>
              <div className="font-bold">
                {activeTeamName} llegó a {activeSubCount} cambios registrados.
              </div>
              <div className="text-[11px] opacity-90">
                {subWindow === 'VE'
                  ? 'Ventana Extra (VE) activa: puedes registrar el cambio adicional.'
                  : 'Solo se permitirá otro cambio seleccionando la ventana extra (VE).'}
              </div>
            </div>
          </div>
        )}

        <form
          onSubmit={handleSubSubmit}
          className="grid grid-cols-12 gap-2 bg-slate-950/70 p-3 rounded-xl border border-slate-800"
        >
          <select
            aria-label="Equipo de la sustitución"
            value={subTeam}
            onChange={(e) => {
              setSubTeam(e.target.value as TeamSide);
              setSubOutIndex('');
              setSubInIndex('');
            }}
            className="col-span-7 sm:col-span-4 h-10 bg-slate-900 border border-slate-700 rounded-xl px-2.5 text-xs font-semibold text-white"
          >
            <option value="local">Local ({localSubCount}/5)</option>
            <option value="visitante">Visitante ({visitSubCount}/5)</option>
          </select>
          <input
            type="text"
            aria-label="Minuto de la sustitución"
            value={subMinute}
            onChange={(e) => setSubMinute(e.target.value)}
            placeholder="Min'"
            className="col-span-5 sm:col-span-2 h-10 bg-slate-900 border border-slate-700 rounded-xl px-2.5 text-xs font-mono text-white text-center"
          />
          <select
            aria-label="Jugador titular que sale"
            value={subOutIndex}
            onChange={(e) => setSubOutIndex(e.target.value)}
            className="col-span-6 sm:col-span-3 h-10 bg-slate-900 border border-slate-700 rounded-xl px-2 text-xs text-rose-300"
          >
            <option value="">Sale (Titular)...</option>
            {subRoster.titulares.map((p, idx) => (
              <option key={`so-${idx}`} value={String(idx)}>
                {formatOptionText(p, 'Titular')}
                {p.camb ? ' [Salió]' : ''}
              </option>
            ))}
          </select>
          <select
            aria-label="Jugador suplente que entra"
            value={subInIndex}
            onChange={(e) => setSubInIndex(e.target.value)}
            className="col-span-6 sm:col-span-3 h-10 bg-slate-900 border border-slate-700 rounded-xl px-2 text-xs text-emerald-300"
          >
            <option value="">Entra (Suplente)...</option>
            {subRoster.suplentes.map((p, idx) => (
              <option key={`si-${idx}`} value={String(idx)}>
                {formatOptionText(p, 'Suplente')}
                {p.camb ? ' [Ingresó]' : ''}
              </option>
            ))}
          </select>

          {/* Selector de Ventana de Cambio */}
          <div className="col-span-12 pt-1 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Ventana de cambio:</span>
              <span className="text-slate-300 font-medium">
                {SUB_WINDOWS.find((w) => w.value === subWindow)?.hint}
              </span>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {SUB_WINDOWS.map((win) => {
                const selected = subWindow === win.value;
                const used = usedWindowsForTeam.has(win.value);
                const isExtra = win.value === 'VE';
                return (
                  <button
                    key={win.value}
                    type="button"
                    title={win.hint}
                    onClick={() => setSubWindow(win.value)}
                    className={`min-h-[36px] rounded-lg border text-xs font-mono font-bold flex items-center justify-center gap-1 transition-colors ${
                      selected
                        ? isExtra
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-sky-600 text-white border-sky-400'
                        : isExtra && reachedLimit
                          ? 'bg-amber-950/40 text-amber-300 border-amber-500/60 hover:bg-amber-900/50'
                          : used
                            ? 'bg-slate-900 text-slate-300 border-emerald-500/40 hover:bg-slate-800'
                            : 'bg-slate-900 text-slate-400 border-slate-700 hover:text-white hover:bg-slate-800'
                    }`}
                  >
                    <span>{win.label}</span>
                    {used && !selected && (
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-emerald-400"
                        aria-label="Usada"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            className={`col-span-12 min-h-[42px] mt-1 font-semibold rounded-xl text-xs flex items-center justify-center gap-2 transition-colors ${
              blockedWithoutExtra
                ? 'bg-amber-900/60 hover:bg-amber-800/70 text-amber-200 border border-amber-500/50'
                : 'bg-sky-600 hover:bg-sky-500 text-white'
            }`}
          >
            <Plus className="w-4 h-4" />
            {blockedWithoutExtra
              ? 'Límite de 5 cambios · Selecciona VE para otro cambio'
              : `Registrar Sustitución (${subWindow})`}
          </button>
        </form>

        <div className="space-y-2">
          {match.cambiosEventos.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-4">
              Sin cambios registrados en el detalle.
            </p>
          ) : (
            match.cambiosEventos.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2.5 text-xs gap-2"
              >
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span
                    className={`font-semibold shrink-0 ${
                      s.team === 'local' ? 'text-sky-400' : 'text-amber-400'
                    }`}
                  >
                    {s.team === 'local' ? 'Local' : 'Visitante'}
                  </span>
                  <span className="text-slate-500" aria-hidden="true">
                    ·
                  </span>
                  <span className="font-mono font-bold text-sky-400 shrink-0">{s.minuto}</span>
                  {s.ventana && (
                    <span
                      className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded border shrink-0 ${
                        s.ventana === 'VE'
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          : 'bg-slate-800 text-slate-200 border-slate-700'
                      }`}
                    >
                      {s.ventana}
                    </span>
                  )}
                  <span className="text-rose-400 inline-flex items-center gap-1">
                    <ArrowDown className="w-3 h-3" /> {s.sale}
                  </span>
                  <span className="text-emerald-400 inline-flex items-center gap-1">
                    <ArrowUp className="w-3 h-3" /> {s.entra}
                  </span>
                </div>
                <button
                  type="button"
                  aria-label="Eliminar cambio"
                  onClick={() => onRemoveSub(s.id)}
                  className="w-8 h-8 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-900 flex items-center justify-center shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
