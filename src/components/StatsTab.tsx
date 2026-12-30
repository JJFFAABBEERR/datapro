import React, { useState } from 'react';
import { Activity, BarChart3, Minus, Pause, Play, Plus } from 'lucide-react';
import type { ArrivalCategory, MatchSheet, PossessionOwner, StatKey } from '../types';
import {
  ARRIVAL_ACTION_CATALOG,
  getContrastTextColor,
  getTeamUniformColor,
  inferStatPeriodField,
  STAT_METRICS,
} from '../utils/matchHelpers';

interface StatsTabProps {
  match: MatchSheet;
  onAdjustStat: (key: StatKey, field: 'local1T' | 'local2T' | 'visit1T' | 'visit2T', delta: number) => void;
  onUpdatePossessionSlider: (period: '1T' | '2T', value: number) => void;
  onSetPossessionOwner: (owner: PossessionOwner) => void;
}

export const StatsTab: React.FC<StatsTabProps> = ({
  match,
  onAdjustStat,
  onUpdatePossessionSlider,
  onSetPossessionOwner,
}) => {
  const [periodFilter, setPeriodFilter] = useState<'all' | '1T' | '2T'>('all');

  const l1 = match.posesion.local1T;
  const l2 = match.posesion.local2T;
  const totL = Math.round((l1 + l2) / 2);
  const totV = 100 - totL;
  const totSecL = match.posesion.secLocal1T + match.posesion.secLocal2T;
  const totSecV = match.posesion.secVisit1T + match.posesion.secVisit2T;
  const owner = match.reloj.possessionOwner;
  const localColor = getTeamUniformColor(match.local, 'local');
  const localText = getContrastTextColor(localColor);
  const visitColor = getTeamUniformColor(match.visitante, 'visitante');
  const visitText = getContrastTextColor(visitColor);

  const actionSummaryMap = new Map<
    string,
    {
      key: string;
      categoria: ArrivalCategory;
      accion: string;
      dotColor: string;
      local: number;
      visitante: number;
    }
  >();

  for (const ev of match.llegadasEventos) {
    if (periodFilter !== 'all') {
      const periodField = inferStatPeriodField(ev.team, ev.minuto, match.reloj.periodo);
      const is1T = periodField === 'local1T' || periodField === 'visit1T';
      if (periodFilter === '1T' && !is1T) continue;
      if (periodFilter === '2T' && is1T) continue;
    }
    const mapKey = `${ev.categoria}::${ev.accion}`;
    const existing = actionSummaryMap.get(mapKey);
    if (existing) {
      if (ev.team === 'local') existing.local += 1;
      else existing.visitante += 1;
    } else {
      const meta = ARRIVAL_ACTION_CATALOG[ev.categoria]?.find(
        (item) => item.label === ev.accion
      );
      actionSummaryMap.set(mapKey, {
        key: mapKey,
        categoria: ev.categoria,
        accion: ev.accion,
        dotColor: meta?.dotColor ?? '#818cf8',
        local: ev.team === 'local' ? 1 : 0,
        visitante: ev.team === 'visitante' ? 1 : 0,
      });
    }
  }
  const actionSummary = Array.from(actionSummaryMap.values());

  return (
    <div className="space-y-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h2 className="text-sm font-bold text-emerald-400 flex items-center gap-2">
              <BarChart3 className="w-4 h-4" />
              Estadísticas del Partido
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-slate-100 font-semibold">
                <span
                  className="w-2.5 h-2.5 rounded-full border border-white/50"
                  style={{ backgroundColor: localColor }}
                />
                {match.local.nombre}
              </span>
              <span className="text-slate-500">·</span>
              <span className="inline-flex items-center gap-1 text-slate-100 font-semibold">
                <span
                  className="w-2.5 h-2.5 rounded-full border border-white/50"
                  style={{ backgroundColor: visitColor }}
                />
                {match.visitante.nombre}
              </span>
            </p>
          </div>

          <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs font-semibold">
            {(['all', '1T', '2T'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPeriodFilter(p)}
                className={`px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  periodFilter === p
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {p === 'all' ? 'Todo' : p}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Métricas */}
          <div className="lg:col-span-7 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 gap-2.5">
            {STAT_METRICS.map((metric) => {
              const s = match.stats[metric.key];
              const sumL = s.local1T + s.local2T;
              const sumV = s.visit1T + s.visit2T;
              const show1T = periodFilter === 'all' || periodFilter === '1T';
              const show2T = periodFilter === 'all' || periodFilter === '2T';

              return (
                <div
                  key={metric.key}
                  className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-lg font-bold text-sky-400 w-10 text-left tabular-nums">
                      {sumL}
                    </span>
                    <span className="text-xs font-semibold text-slate-200 text-center">
                      {metric.label}
                    </span>
                    <span className="font-mono text-lg font-bold text-amber-400 w-10 text-right tabular-nums">
                      {sumV}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1.5 bg-slate-900/80 p-2 rounded-lg border border-slate-800">
                      {show1T && (
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-slate-400">1T</span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              aria-label={`${metric.label} local 1T restar`}
                              onClick={() => onAdjustStat(metric.key, 'local1T', -1)}
                              className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="font-mono font-bold text-sm text-white w-6 text-center tabular-nums">
                              {s.local1T}
                            </span>
                            <button
                              type="button"
                              aria-label={`${metric.label} local 1T sumar`}
                              onClick={() => onAdjustStat(metric.key, 'local1T', 1)}
                              style={{ backgroundColor: localColor, color: localText }}
                              className="w-9 h-9 rounded-lg border border-white/25 hover:brightness-110 flex items-center justify-center transition"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                      {show2T && (
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-slate-400">2T</span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              aria-label={`${metric.label} local 2T restar`}
                              onClick={() => onAdjustStat(metric.key, 'local2T', -1)}
                              className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="font-mono font-bold text-sm text-white w-6 text-center tabular-nums">
                              {s.local2T}
                            </span>
                            <button
                              type="button"
                              aria-label={`${metric.label} local 2T sumar`}
                              onClick={() => onAdjustStat(metric.key, 'local2T', 1)}
                              style={{ backgroundColor: localColor, color: localText }}
                              className="w-9 h-9 rounded-lg border border-white/25 hover:brightness-110 flex items-center justify-center transition"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="space-y-1.5 bg-slate-900/80 p-2 rounded-lg border border-slate-800">
                      {show1T && (
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-slate-400">1T</span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              aria-label={`${metric.label} visitante 1T restar`}
                              onClick={() => onAdjustStat(metric.key, 'visit1T', -1)}
                              className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="font-mono font-bold text-sm text-white w-6 text-center tabular-nums">
                              {s.visit1T}
                            </span>
                            <button
                              type="button"
                              aria-label={`${metric.label} visitante 1T sumar`}
                              onClick={() => onAdjustStat(metric.key, 'visit1T', 1)}
                              style={{ backgroundColor: visitColor, color: visitText }}
                              className="w-9 h-9 rounded-lg border border-white/25 hover:brightness-110 flex items-center justify-center transition"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                      {show2T && (
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-slate-400">2T</span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              aria-label={`${metric.label} visitante 2T restar`}
                              onClick={() => onAdjustStat(metric.key, 'visit2T', -1)}
                              className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="font-mono font-bold text-sm text-white w-6 text-center tabular-nums">
                              {s.visit2T}
                            </span>
                            <button
                              type="button"
                              aria-label={`${metric.label} visitante 2T sumar`}
                              onClick={() => onAdjustStat(metric.key, 'visit2T', 1)}
                              style={{ backgroundColor: visitColor, color: visitText }}
                              className="w-9 h-9 rounded-lg border border-white/25 hover:brightness-110 flex items-center justify-center transition"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Posesión de balón */}
          <div className="lg:col-span-5 bg-slate-950/80 border border-slate-800 rounded-xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-emerald-400">Posesión de Balón (%)</span>
              <span className="text-xs font-mono text-slate-400 tabular-nums">
                {totSecL}s · {totSecV}s
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => onSetPossessionOwner('local')}
                style={
                  owner === 'local'
                    ? { backgroundColor: localColor, color: localText }
                    : undefined
                }
                className={`min-h-[64px] p-2.5 rounded-xl border text-xs sm:text-sm font-bold flex flex-col items-center justify-center gap-1 transition-colors ${
                  owner === 'local'
                    ? 'border-white/50 shadow'
                    : 'bg-slate-900 border-slate-700 text-slate-100 hover:bg-slate-800'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-full border border-white/60 shrink-0"
                    style={{ backgroundColor: localColor }}
                  />
                  <Play className="w-3.5 h-3.5 shrink-0" />
                  <span>Local</span>
                </span>
                <span className="text-[10px] font-normal opacity-80">Activo</span>
              </button>

              <button
                type="button"
                onClick={() => onSetPossessionOwner('neutral')}
                className={`min-h-[64px] p-2.5 rounded-xl border text-xs sm:text-sm font-bold flex flex-col items-center justify-center gap-1 transition-colors ${
                  owner === 'neutral'
                    ? 'bg-slate-700 border-slate-400 text-white'
                    : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <span className="flex items-center gap-1">
                  <Pause className="w-3.5 h-3.5" /> Pausa
                </span>
                <span className="text-[10px] font-normal opacity-80">Balón parado</span>
              </button>

              <button
                type="button"
                onClick={() => onSetPossessionOwner('visitante')}
                style={
                  owner === 'visitante'
                    ? { backgroundColor: visitColor, color: visitText }
                    : undefined
                }
                className={`min-h-[64px] p-2.5 rounded-xl border text-xs sm:text-sm font-bold flex flex-col items-center justify-center gap-1 transition-colors ${
                  owner === 'visitante'
                    ? 'border-white/50 shadow'
                    : 'bg-slate-900 border-slate-700 text-slate-100 hover:bg-slate-800'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <Play className="w-3.5 h-3.5 shrink-0" />
                  <span>Visitante</span>
                  <span
                    className="w-2.5 h-2.5 rounded-full border border-white/60 shrink-0"
                    style={{ backgroundColor: visitColor }}
                  />
                </span>
                <span className="text-[10px] font-normal opacity-80">Activo</span>
              </button>
            </div>

            <div className="space-y-3 pt-1">
              <div>
                <div className="flex justify-between text-xs font-semibold mb-1.5 tabular-nums">
                  <span className="text-sky-400">Local 1T: {l1}%</span>
                  <span className="text-slate-400">1T</span>
                  <span className="text-amber-400">Visitante 1T: {100 - l1}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={l1}
                  onChange={(e) => onUpdatePossessionSlider('1T', Number(e.target.value))}
                  className="w-full accent-emerald-500 h-2 bg-slate-800 rounded-lg cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold mb-1.5 tabular-nums">
                  <span className="text-sky-400">Local 2T: {l2}%</span>
                  <span className="text-slate-400">2T</span>
                  <span className="text-amber-400">Visitante 2T: {100 - l2}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={l2}
                  onChange={(e) => onUpdatePossessionSlider('2T', Number(e.target.value))}
                  className="w-full accent-emerald-500 h-2 bg-slate-800 rounded-lg cursor-pointer"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-800 space-y-2">
              <div className="flex justify-between text-xs font-bold tabular-nums">
                <span className="text-sky-400">Total Local: {totL}%</span>
                <span className="text-amber-400">Total Visitante: {totV}%</span>
              </div>
              <div
                className="w-full h-3.5 rounded-full overflow-hidden flex border border-slate-700"
                style={{ backgroundColor: visitColor }}
              >
                <div
                  className="h-full transition-all duration-200"
                  style={{ width: `${totL}%`, backgroundColor: localColor }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Acciones registradas en Eventos */}
      {actionSummary.length > 0 && (
        <div className="bg-slate-900 border border-indigo-500/35 rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
            <h3 className="text-sm font-bold text-indigo-300 flex items-center gap-2">
              <Activity className="w-4 h-4 text-indigo-400" />
              Acciones Registradas en Eventos
            </h3>
            <span className="text-[11px] text-slate-400">
              Filtro: <strong className="text-slate-200">{periodFilter === 'all' ? 'Todo' : periodFilter}</strong>
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {actionSummary.map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-2 bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2 text-xs"
              >
                <span className="font-mono font-bold text-sky-400 w-6 text-left tabular-nums">
                  {item.local}
                </span>
                <div className="min-w-0 text-center flex-1">
                  <div className="inline-flex items-center gap-1.5 font-semibold text-slate-100 max-w-full">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: item.dotColor }}
                    />
                    <span className="truncate">{item.accion}</span>
                  </div>
                  <div className="text-[10px] text-slate-500">{item.categoria}</div>
                </div>
                <span className="font-mono font-bold text-amber-400 w-6 text-right tabular-nums">
                  {item.visitante}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
