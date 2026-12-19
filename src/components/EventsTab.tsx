import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Clock,
  Plus,
  Trophy,
  X,
} from 'lucide-react';
import type { MatchSheet, PlayerEntry, SubWindow, TeamSide } from '../types';
import { formatPlayerLabel, getFormattedClockInfo, SUB_WINDOWS } from '../utils/matchHelpers';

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
  onNotify: (msg: string, tone?: 'success' | 'warning' | 'error') => void;
}

function formatOptionText(p: PlayerEntry, fallbackRole: string): string {
  const num = p.num.trim() || '?';
  const nombre = p.nombre.trim();
  return nombre ? `#${num} · ${nombre}` : `#${num} (${fallbackRole})`;
}

export const EventsTab: React.FC<EventsTabProps> = ({
  match,
  onAddGoal,
  onRemoveGoal,
  onAddSub,
  onRemoveSub,
  onNotify,
}) => {
  const clockInfo = getFormattedClockInfo(match);

  const [goalTeam, setGoalTeam] = useState<TeamSide>('local');
  const [goalMinute, setGoalMinute] = useState('');
  const [goalPlayerValue, setGoalPlayerValue] = useState('');

  const [subTeam, setSubTeam] = useState<TeamSide>('local');
  const [subMinute, setSubMinute] = useState('');
  const [subWindow, setSubWindow] = useState<SubWindow>('V1');
  const [subOutIndex, setSubOutIndex] = useState('');
  const [subInIndex, setSubInIndex] = useState('');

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
