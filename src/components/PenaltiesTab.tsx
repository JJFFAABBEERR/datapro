import React, { useMemo } from 'react';
import {
  Check,
  CircleDot,
  Plus,
  RotateCcw,
  Target,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import type {
  MatchSheet,
  PenaltyKick,
  PenaltyResult,
  PenaltyShootoutState,
  TeamSheet,
  TeamSide,
} from '../types';
import { formatPlayerLabel, getPenaltyScore, getTeamUniformColor } from '../utils/matchHelpers';

interface PenaltiesTabProps {
  match: MatchSheet;
  onUpdatePenalties: (nextPenales: PenaltyShootoutState) => void;
}

function makeKickId(round: number, team: TeamSide): string {
  return `pk_${round}_${team}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

function createRoundKicks(round: number): PenaltyKick[] {
  return [
    { id: makeKickId(round, 'local'), team: 'local', ronda: round, jugador: '', resultado: 'pendiente' },
    { id: makeKickId(round, 'visitante'), team: 'visitante', ronda: round, jugador: '', resultado: 'pendiente' },
  ];
}

export const PenaltiesTab: React.FC<PenaltiesTabProps> = ({ match, onUpdatePenalties }) => {
  const penales = match.penales || {
    habilitado: false,
    primerCobrador: 'local' as TeamSide,
    cobros: [],
  };

  const scoreLocal = getPenaltyScore(match, 'local');
  const scoreVisit = getPenaltyScore(match, 'visitante');
  const localColor = getTeamUniformColor(match.local, 'local');
  const visitColor = getTeamUniformColor(match.visitante, 'visitante');

  const roundsMap = useMemo(() => {
    const map = new Map<number, { local?: PenaltyKick; visitante?: PenaltyKick }>();
    penales.cobros.forEach((kick) => {
      const entry = map.get(kick.ronda) || {};
      entry[kick.team] = kick;
      map.set(kick.ronda, entry);
    });
    return map;
  }, [penales.cobros]);

  const roundNumbers = useMemo(
    () => Array.from(roundsMap.keys()).sort((a, b) => a - b),
    [roundsMap]
  );

  const maxRound = roundNumbers.length > 0 ? roundNumbers[roundNumbers.length - 1] : 0;

  const statusBanner = useMemo(() => {
    if (roundNumbers.length === 0) {
      return {
        label: 'Tanda no iniciada',
        tone: 'neutral' as const,
        detail: 'Inicia la tanda de 5 penales y agrega todas las rondas extra que necesites (incluso más de 11).',
      };
    }

    const baseRounds = Math.max(5, maxRound);
    const localKicks = penales.cobros.filter((c) => c.team === 'local');
    const visitKicks = penales.cobros.filter((c) => c.team === 'visitante');

    const localTakenIn5 = localKicks.filter((c) => c.ronda <= 5 && c.resultado !== 'pendiente').length;
    const visitTakenIn5 = visitKicks.filter((c) => c.ronda <= 5 && c.resultado !== 'pendiente').length;
    const localRem5 = Math.max(0, 5 - localTakenIn5);
    const visitRem5 = Math.max(0, 5 - visitTakenIn5);

    if (maxRound <= 5) {
      if (scoreLocal > scoreVisit + visitRem5) {
        return {
          label: `Ganador: ${match.local.nombre || 'Local'} (${scoreLocal} - ${scoreVisit})`,
          tone: 'winner' as const,
          detail: 'Ventaja matemática irreversible en la tanda inicial.',
        };
      }
      if (scoreVisit > scoreLocal + localRem5) {
        return {
          label: `Ganador: ${match.visitante.nombre || 'Visitante'} (${scoreLocal} - ${scoreVisit})`,
          tone: 'winner' as const,
          detail: 'Ventaja matemática irreversible en la tanda inicial.',
        };
      }
      if (localTakenIn5 === 5 && visitTakenIn5 === 5 && scoreLocal === scoreVisit) {
        return {
          label: 'Empate tras 5 rondas · Pasa a muerte súbita',
          tone: 'sudden' as const,
          detail: 'Pulsa "+ Agregar ronda" para continuar cobro por cobro (sin límite de 11).',
        };
      }
      return {
        label: `Tanda regular (${Math.min(localTakenIn5, visitTakenIn5)}/${baseRounds} rondas)`,
        tone: 'active' as const,
        detail: `${penales.primerCobrador === 'local' ? match.local.nombre : match.visitante.nombre} cobra primero en cada ronda.`,
      };
    }

    // Sudden death (> 5 rounds)
    const lastEntry = roundsMap.get(maxRound);
    const bothDoneLast =
      lastEntry?.local &&
      lastEntry?.visitante &&
      lastEntry.local.resultado !== 'pendiente' &&
      lastEntry.visitante.resultado !== 'pendiente';

    if (bothDoneLast && scoreLocal !== scoreVisit) {
      const winnerName =
        scoreLocal > scoreVisit
          ? match.local.nombre || 'Local'
          : match.visitante.nombre || 'Visitante';
      return {
        label: `Ganador en muerte súbita: ${winnerName} (${scoreLocal} - ${scoreVisit})`,
        tone: 'winner' as const,
        detail: `Definido en la ronda ${maxRound}${maxRound > 11 ? ' (segunda vuelta de cobradores)' : ''}.`,
      };
    }

    return {
      label: `Muerte súbita · Ronda ${maxRound}`,
      tone: 'sudden' as const,
      detail:
        maxRound > 11
          ? 'Más de 11 cobros: los jugadores pueden repetir turno según el orden arbitral.'
          : 'Un gol de diferencia al completar la ronda define al ganador.',
    };
  }, [
    roundNumbers.length,
    maxRound,
    penales.cobros,
    penales.primerCobrador,
    scoreLocal,
    scoreVisit,
    match.local.nombre,
    match.visitante.nombre,
    roundsMap,
  ]);

  const startStandardShootout = () => {
    const initial: PenaltyKick[] = [];
    for (let r = 1; r <= 5; r++) {
      initial.push(...createRoundKicks(r));
    }
    onUpdatePenalties({
      ...penales,
      habilitado: true,
      cobros: initial,
    });
  };

  const addRound = (count = 1) => {
    const start = maxRound + 1;
    const added: PenaltyKick[] = [];
    for (let i = 0; i < count; i++) {
      const r = start + i;
      if (r <= 50) {
        added.push(...createRoundKicks(r));
      }
    }
    if (added.length === 0) return;
    onUpdatePenalties({
      ...penales,
      habilitado: true,
      cobros: [...penales.cobros, ...added],
    });
  };

  const removeRound = (round: number) => {
    onUpdatePenalties({
      ...penales,
      cobros: penales.cobros.filter((k) => k.ronda !== round),
    });
  };

  const resetShootout = () => {
    onUpdatePenalties({
      habilitado: false,
      primerCobrador: penales.primerCobrador,
      cobros: [],
    });
  };

  const updateKick = (
    round: number,
    team: TeamSide,
    patch: Partial<Pick<PenaltyKick, 'jugador' | 'resultado'>>
  ) => {
    const exists = penales.cobros.some((k) => k.ronda === round && k.team === team);
    const nextCobros = exists
      ? penales.cobros.map((k) =>
          k.ronda === round && k.team === team ? { ...k, ...patch } : k
        )
      : [
          ...penales.cobros,
          {
            id: makeKickId(round, team),
            team,
            ronda: round,
            jugador: patch.jugador ?? '',
            resultado: patch.resultado ?? 'pendiente',
          },
        ];

    onUpdatePenalties({
      ...penales,
      habilitado: true,
      cobros: nextCobros,
    });
  };

  const renderKickSlot = (round: number, team: TeamSide, kick?: PenaltyKick) => {
    const teamSheet: TeamSheet = team === 'local' ? match.local : match.visitante;
    const isLocal = team === 'local';
    const currentPlayer = kick?.jugador ?? '';
    const currentResult: PenaltyResult = kick?.resultado ?? 'pendiente';

    // Track players who already kicked in earlier rounds of the current 11-kick cycle
    const cycleIndex = Math.floor((round - 1) / 11);
    const cycleStart = cycleIndex * 11 + 1;
    const usedInCycle = new Set(
      penales.cobros
        .filter(
          (k) =>
            k.team === team &&
            k.ronda >= cycleStart &&
            k.ronda < round &&
            k.jugador.trim() !== ''
        )
        .map((k) => k.jugador)
    );

    const hasPlayerInRoster = [...teamSheet.titulares, ...teamSheet.suplentes].some(
      (p) => formatPlayerLabel(p) === currentPlayer
    );

    return (
      <div
        className={`rounded-xl p-2 sm:p-3 border space-y-2 ${
          currentResult === 'gol'
            ? 'bg-emerald-950/25 border-emerald-500/45'
            : currentResult === 'fallado'
              ? 'bg-rose-950/25 border-rose-500/45'
              : isLocal
                ? 'bg-slate-950/80 border-slate-800 border-t-sky-500/40'
                : 'bg-slate-950/80 border-slate-800 border-t-amber-500/40'
        }`}
      >
        <select
          aria-label={`Cobrador ronda ${round} ${teamSheet.nombre || (isLocal ? 'Local' : 'Visitante')}`}
          value={currentPlayer}
          onChange={(e) => updateKick(round, team, { jugador: e.target.value })}
          className="w-full h-9 sm:h-10 bg-slate-900 border border-slate-700 rounded-lg px-2 text-[11px] sm:text-xs text-white focus:border-emerald-500 focus:outline-none"
        >
          <option value="">Cobrador...</option>
          {currentPlayer && !hasPlayerInRoster && (
            <option value={currentPlayer}>{currentPlayer}</option>
          )}
          <optgroup label="Titulares">
            {teamSheet.titulares.map((p, idx) => {
              const label = formatPlayerLabel(p);
              const already = usedInCycle.has(label);
              return (
                <option key={`pk-tit-${team}-${idx}`} value={label}>
                  {label}
                  {already ? ' (ya cobró)' : ''}
                </option>
              );
            })}
          </optgroup>
          <optgroup label="Suplentes">
            {teamSheet.suplentes.map((p, idx) => {
              const label = formatPlayerLabel(p);
              const already = usedInCycle.has(label);
              return (
                <option key={`pk-sup-${team}-${idx}`} value={label}>
                  {label}
                  {already ? ' (ya cobró)' : ''}
                </option>
              );
            })}
          </optgroup>
        </select>

        <div className="grid grid-cols-3 gap-1 sm:gap-1.5">
          <button
            type="button"
            title="Gol"
            aria-label={`Gol ronda ${round} ${team}`}
            onClick={() => updateKick(round, team, { resultado: 'gol' })}
            className={`min-h-[36px] rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-colors px-1 ${
              currentResult === 'gol'
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800'
            }`}
          >
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>Gol</span>
          </button>
          <button
            type="button"
            title="Fallado"
            aria-label={`Fallado ronda ${round} ${team}`}
            onClick={() => updateKick(round, team, { resultado: 'fallado' })}
            className={`min-h-[36px] rounded-lg text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition-colors px-1 ${
              currentResult === 'fallado'
                ? 'bg-rose-600 text-white'
                : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800'
            }`}
          >
            <X className="w-3.5 h-3.5 shrink-0" />
            <span className="sm:hidden">No</span>
            <span className="hidden sm:inline">Fallado</span>
          </button>
          <button
            type="button"
            title="Pendiente"
            aria-label={`Pendiente ronda ${round} ${team}`}
            onClick={() => updateKick(round, team, { resultado: 'pendiente' })}
            className={`min-h-[36px] rounded-lg text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1 transition-colors px-1 ${
              currentResult === 'pendiente'
                ? 'bg-slate-700 text-white'
                : 'bg-slate-900 hover:bg-slate-800 text-slate-400 border border-slate-800'
            }`}
          >
            <CircleDot className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Pend.</span>
          </button>
        </div>
      </div>
    );
  };

  const orderedTeams: TeamSide[] =
    penales.primerCobrador === 'visitante' ? ['visitante', 'local'] : ['local', 'visitante'];

  return (
    <div className="space-y-4">
      {/* Marcador de Penales & Controles */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-sm font-bold text-emerald-400 flex items-center gap-2">
              <Target className="w-4 h-4" />
              Definición desde el Punto Penal
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Registra la tanda inicial de 5 y añade rondas ilimitadas de muerte súbita (incluso más de 11 cobros).
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs text-slate-400">Inicia:</span>
            <div className="flex bg-slate-950 p-0.5 rounded-xl border border-slate-800 text-xs font-semibold">
              <button
                type="button"
                onClick={() => onUpdatePenalties({ ...penales, primerCobrador: 'local' })}
                className={`px-2.5 py-1.5 rounded-lg transition-colors ${
                  penales.primerCobrador === 'local'
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Local
              </button>
              <button
                type="button"
                onClick={() => onUpdatePenalties({ ...penales, primerCobrador: 'visitante' })}
                className={`px-2.5 py-1.5 rounded-lg transition-colors ${
                  penales.primerCobrador === 'visitante'
                    ? 'bg-amber-500 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Visitante
              </button>
            </div>
          </div>
        </div>

        {/* Scoreboard de Penales + Secuencia visual */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-sky-400 truncate flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-full border border-white/50 shrink-0"
                  style={{ backgroundColor: localColor }}
                />
                <span className="truncate">{match.local.nombre || 'EQUIPO LOCAL'}</span>
              </span>
              <span className="font-mono text-2xl font-black text-white tabular-nums">
                {scoreLocal}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {roundNumbers.length === 0 ? (
                <span className="text-[11px] text-slate-500">Sin cobros registrados</span>
              ) : (
                roundNumbers.map((r) => {
                  const res = roundsMap.get(r)?.local?.resultado ?? 'pendiente';
                  return (
                    <span
                      key={`dot-l-${r}`}
                      title={`Ronda ${r}: ${res}`}
                      className={`w-6 h-6 rounded-md font-mono text-[10px] font-bold flex items-center justify-center border ${
                        res === 'gol'
                          ? 'bg-emerald-600 border-emerald-400 text-white'
                          : res === 'fallado'
                            ? 'bg-rose-600 border-rose-400 text-white'
                            : 'bg-slate-900 border-slate-700 text-slate-400'
                      }`}
                    >
                      {r}
                    </span>
                  );
                })
              )}
            </div>
          </div>

          <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-amber-400 truncate flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-full border border-white/50 shrink-0"
                  style={{ backgroundColor: visitColor }}
                />
                <span className="truncate">{match.visitante.nombre || 'EQUIPO VISITANTE'}</span>
              </span>
              <span className="font-mono text-2xl font-black text-white tabular-nums">
                {scoreVisit}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {roundNumbers.length === 0 ? (
                <span className="text-[11px] text-slate-500">Sin cobros registrados</span>
              ) : (
                roundNumbers.map((r) => {
                  const res = roundsMap.get(r)?.visitante?.resultado ?? 'pendiente';
                  return (
                    <span
                      key={`dot-v-${r}`}
                      title={`Ronda ${r}: ${res}`}
                      className={`w-6 h-6 rounded-md font-mono text-[10px] font-bold flex items-center justify-center border ${
                        res === 'gol'
                          ? 'bg-emerald-600 border-emerald-400 text-white'
                          : res === 'fallado'
                            ? 'bg-rose-600 border-rose-400 text-white'
                            : 'bg-slate-900 border-slate-700 text-slate-400'
                      }`}
                    >
                      {r}
                    </span>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Banner de estado */}
        <div
          className={`rounded-xl px-3.5 py-2.5 border flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
            statusBanner.tone === 'winner'
              ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200'
              : statusBanner.tone === 'sudden'
                ? 'bg-amber-950/30 border-amber-500/40 text-amber-200'
                : 'bg-slate-950 border-slate-800 text-slate-300'
          }`}
        >
          <div className="flex items-start sm:items-center gap-2 text-xs">
            <Trophy
              className={`w-4 h-4 shrink-0 mt-0.5 sm:mt-0 ${
                statusBanner.tone === 'winner'
                  ? 'text-emerald-400'
                  : statusBanner.tone === 'sudden'
                    ? 'text-amber-400'
                    : 'text-slate-400'
              }`}
            />
            <div>
              <div className="font-bold">{statusBanner.label}</div>
              <div className="text-[11px] opacity-85">{statusBanner.detail}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {roundNumbers.length === 0 ? (
              <button
                type="button"
                onClick={startStandardShootout}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
              >
                <Plus className="w-4 h-4" />
                Iniciar tanda (5 rondas)
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => addRound(1)}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Agregar ronda #{maxRound + 1}
                </button>
                <button
                  type="button"
                  onClick={resetShootout}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-rose-950 border border-slate-700 hover:border-rose-500/40 text-slate-300 hover:text-rose-300 text-xs font-semibold flex items-center gap-1.5 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reiniciar
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Lista de Rondas con encabezado único de Local y Visitante */}
      {roundNumbers.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
          {/* Encabezado único de equipos (sticky al hacer scroll) */}
          <div className="sticky top-14 z-20 bg-slate-950/95 backdrop-blur-md border-b border-slate-800 px-3 sm:px-4 py-2.5 grid grid-cols-2 gap-2 sm:gap-3">
            {orderedTeams.map((teamSide, idx) => {
              const isLocal = teamSide === 'local';
              const teamName = isLocal
                ? match.local.nombre || 'EQUIPO LOCAL'
                : match.visitante.nombre || 'EQUIPO VISITANTE';
              return (
                <div
                  key={`pk-header-${teamSide}`}
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border ${
                    isLocal
                      ? 'bg-sky-500/10 border-sky-500/30 text-sky-300'
                      : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold uppercase opacity-80 flex items-center gap-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-white/60 shrink-0"
                        style={{ backgroundColor: isLocal ? localColor : visitColor }}
                      />
                      <span>
                        {idx === 0 ? '1° cobra' : '2° cobra'} · {isLocal ? 'Local' : 'Visitante'}
                      </span>
                    </div>
                    <div className="text-xs sm:text-sm font-bold truncate text-white">
                      {teamName}
                    </div>
                  </div>
                  <span className="font-mono text-sm sm:text-base font-black text-white shrink-0">
                    {isLocal ? scoreLocal : scoreVisit}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="p-3 sm:p-4 space-y-2.5">
            {roundNumbers.map((round) => {
              const entry = roundsMap.get(round) || {};
              const isSuddenDeath = round > 5;
              const cycleNumber = Math.floor((round - 1) / 11) + 1;
              return (
                <div
                  key={`round-${round}`}
                  className={`rounded-xl border p-2.5 sm:p-3 space-y-2 ${
                    isSuddenDeath
                      ? 'bg-amber-950/10 border-amber-500/35'
                      : 'bg-slate-950/40 border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-mono font-bold text-[11px] px-2 py-0.5 rounded-md ${
                          isSuddenDeath
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                            : 'bg-slate-800 text-white'
                        }`}
                      >
                        Ronda {round}
                      </span>
                      {isSuddenDeath && (
                        <span className="text-[11px] font-semibold text-amber-400">
                          Muerte súbita{cycleNumber > 1 ? ` · Vuelta ${cycleNumber}` : ''}
                        </span>
                      )}
                    </div>
                    {round > 5 && (
                      <button
                        type="button"
                        aria-label={`Eliminar ronda ${round}`}
                        onClick={() => removeRound(round)}
                        className="w-7 h-7 rounded-lg bg-slate-950 hover:bg-rose-950 text-slate-400 hover:text-rose-400 flex items-center justify-center transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:gap-3">
                    {orderedTeams.map((teamSide) => (
                      <React.Fragment key={`slot-${round}-${teamSide}`}>
                        {renderKickSlot(round, teamSide, entry[teamSide])}
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              );
            })}

            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => addRound(1)}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-emerald-500/40 text-emerald-400 font-bold text-xs flex items-center gap-2 transition-colors"
              >
                <Plus className="w-4 h-4" />
                Agregar Ronda {maxRound + 1} (Muerte súbita)
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
