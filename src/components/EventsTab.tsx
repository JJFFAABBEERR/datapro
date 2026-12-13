import React, { useState } from 'react';
import { ArrowDown, ArrowLeftRight, ArrowUp, Clock, Plus, Trophy, X } from 'lucide-react';
import type { MatchSheet, TeamSide } from '../types';
import { getFormattedClockInfo } from '../utils/matchHelpers';

interface EventsTabProps {
  match: MatchSheet;
  onAddGoal: (team: TeamSide, minuto: string, jugador: string) => void;
  onRemoveGoal: (id: string) => void;
  onAddSub: (team: TeamSide, minuto: string, sale: string, entra: string) => void;
  onRemoveSub: (id: string) => void;
  onNotify: (msg: string, tone?: 'success' | 'warning' | 'error') => void;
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
  const [goalPlayer, setGoalPlayer] = useState('');

  const [subTeam, setSubTeam] = useState<TeamSide>('local');
  const [subMinute, setSubMinute] = useState('');
  const [subOut, setSubOut] = useState('');
  const [subIn, setSubIn] = useState('');

  const handleGoalSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedPlayer = goalPlayer.trim();
    if (!trimmedPlayer) {
      onNotify('Ingresa el nombre o dorsal del jugador que anotó.', 'warning');
      return;
    }
    const min = goalMinute.trim() || clockInfo.eventMinuteStr;
    onAddGoal(goalTeam, min, trimmedPlayer);
    setGoalMinute('');
    setGoalPlayer('');
  };

  const handleSubSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const sOut = subOut.trim();
    const sIn = subIn.trim();
    if (!sOut || !sIn) {
      onNotify('Completa el jugador que sale y el jugador que entra.', 'warning');
      return;
    }
    const min = subMinute.trim() || clockInfo.eventMinuteStr;
    onAddSub(subTeam, min, sOut, sIn);
    setSubMinute('');
    setSubOut('');
    setSubIn('');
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

        <form onSubmit={handleGoalSubmit} className="grid grid-cols-12 gap-2 bg-slate-950/70 p-3 rounded-xl border border-slate-800">
          <select
            value={goalTeam}
            onChange={(e) => setGoalTeam(e.target.value as TeamSide)}
            className="col-span-4 h-10 bg-slate-900 border border-slate-700 rounded-xl px-2.5 text-xs font-semibold text-white"
          >
            <option value="local">Local</option>
            <option value="visitante">Visitante</option>
          </select>
          <input
            type="text"
            value={goalMinute}
            onChange={(e) => setGoalMinute(e.target.value)}
            placeholder="Min'"
            className="col-span-3 h-10 bg-slate-900 border border-slate-700 rounded-xl px-2.5 text-xs font-mono text-white text-center"
          />
          <input
            type="text"
            value={goalPlayer}
            onChange={(e) => setGoalPlayer(e.target.value)}
            placeholder="# y Nombre Jugador"
            className="col-span-5 h-10 bg-slate-900 border border-slate-700 rounded-xl px-2.5 text-xs text-white"
          />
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
                  <span className="text-slate-500" aria-hidden="true">·</span>
                  <span className="font-mono font-bold text-emerald-400 shrink-0">
                    {g.minuto}
                  </span>
                  <span className="text-slate-500" aria-hidden="true">·</span>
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
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-sky-400 flex items-center gap-2">
            <ArrowLeftRight className="w-4 h-4" />
            Cambios · Minuto, Sale y Entra
          </h2>
          <button
            type="button"
            onClick={() => setSubMinute(clockInfo.eventMinuteStr)}
            className="min-h-[36px] px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Clock className="w-3.5 h-3.5" />
            Usar reloj ({clockInfo.eventMinuteStr})
          </button>
        </div>

        <form onSubmit={handleSubSubmit} className="grid grid-cols-12 gap-2 bg-slate-950/70 p-3 rounded-xl border border-slate-800">
          <select
            value={subTeam}
            onChange={(e) => setSubTeam(e.target.value as TeamSide)}
            className="col-span-6 sm:col-span-4 h-10 bg-slate-900 border border-slate-700 rounded-xl px-2.5 text-xs font-semibold text-white"
          >
            <option value="local">Local</option>
            <option value="visitante">Visitante</option>
          </select>
          <input
            type="text"
            value={subMinute}
            onChange={(e) => setSubMinute(e.target.value)}
            placeholder="Min'"
            className="col-span-6 sm:col-span-2 h-10 bg-slate-900 border border-slate-700 rounded-xl px-2.5 text-xs font-mono text-white text-center"
          />
          <input
            type="text"
            value={subOut}
            onChange={(e) => setSubOut(e.target.value)}
            placeholder="Sale (# / Nombre)"
            className="col-span-6 sm:col-span-3 h-10 bg-slate-900 border border-slate-700 rounded-xl px-2.5 text-xs text-rose-300"
          />
          <input
            type="text"
            value={subIn}
            onChange={(e) => setSubIn(e.target.value)}
            placeholder="Entra (# / Nombre)"
            className="col-span-6 sm:col-span-3 h-10 bg-slate-900 border border-slate-700 rounded-xl px-2.5 text-xs text-emerald-300"
          />
          <button
            type="submit"
            className="col-span-12 min-h-[42px] mt-1 bg-sky-600 hover:bg-sky-500 text-white font-semibold rounded-xl text-xs flex items-center justify-center gap-2 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Registrar Sustitución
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
                  <span className="text-slate-500" aria-hidden="true">·</span>
                  <span className="font-mono font-bold text-sky-400 shrink-0">{s.minuto}</span>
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
