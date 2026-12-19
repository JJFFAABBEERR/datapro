import React from 'react';
import { Printer } from 'lucide-react';
import type { MatchSheet, PenaltyKick, TeamSheet, TeamSide } from '../types';
import {
  FORMATIONS,
  getComputedScore,
  getPenaltyScore,
  getTeamUniformColor,
  getUniformColorLabel,
  STAT_METRICS,
} from '../utils/matchHelpers';

interface OfficialSheetTabProps {
  match: MatchSheet;
}

export const OfficialSheetTab: React.FC<OfficialSheetTabProps> = ({ match }) => {
  const scoreL = getComputedScore(match, 'local');
  const scoreV = getComputedScore(match, 'visitante');
  const penCobros = match.penales?.cobros ?? [];
  const hasPenalties = penCobros.length > 0;
  const penL = getPenaltyScore(match, 'local');
  const penV = getPenaltyScore(match, 'visitante');

  const penaltyRounds = React.useMemo(() => {
    const map = new Map<number, { local?: PenaltyKick; visitante?: PenaltyKick }>();
    penCobros.forEach((kick) => {
      const entry = map.get(kick.ronda) || {};
      entry[kick.team] = kick;
      map.set(kick.ronda, entry);
    });
    return Array.from(map.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([ronda, entry]) => ({ ronda, ...entry }));
  }, [penCobros]);

  const goalsLocalTxt = match.golesEventos
    .filter((g) => g.team === 'local')
    .map((g) => `${g.minuto} ${g.jugador}`)
    .join(', ');
  const goalsVisitTxt = match.golesEventos
    .filter((g) => g.team === 'visitante')
    .map((g) => `${g.minuto} ${g.jugador}`)
    .join(', ');
  const subsLocalTxt = match.cambiosEventos
    .filter((s) => s.team === 'local')
    .map((s) => `${s.minuto}${s.ventana ? ` [${s.ventana}]` : ''} (${s.sale} ↔ ${s.entra})`)
    .join(', ');
  const subsVisitTxt = match.cambiosEventos
    .filter((s) => s.team === 'visitante')
    .map((s) => `${s.minuto}${s.ventana ? ` [${s.ventana}]` : ''} (${s.sale} ↔ ${s.entra})`)
    .join(', ');

  const l1 = match.posesion.local1T;
  const l2 = match.posesion.local2T;
  const totPosL = Math.round((l1 + l2) / 2);

  const renderTeamColumn = (team: TeamSheet, side: TeamSide, headerTitle: string) => {
    const lines = FORMATIONS[team.formacion] || [1, 4, 4, 2];
    const uniformColor = getTeamUniformColor(team, side);
    const uniformLabel = getUniformColorLabel(uniformColor);
    let idx = 0;
    const slices = lines
      .map((count) => {
        const s = team.titulares.slice(idx, idx + count);
        idx += count;
        return s;
      })
      .reverse();

    return (
      <div className="border border-black p-2">
        <div className="font-bold text-xs border-b border-black pb-1 mb-1.5 uppercase">
          {headerTitle}
        </div>
        <div className="mb-1">
          <strong>EQUIPO:</strong> {team.nombre}
        </div>
        <div className="mb-1 flex items-center gap-1.5">
          <strong>UNIFORME:</strong>
          <span
            className="inline-block w-3 h-3 border border-black align-middle"
            style={{ backgroundColor: uniformColor }}
          />
          <span>{uniformLabel}</span>
        </div>
        <div className="mb-2">
          <strong>DT:</strong> {team.dt}
        </div>

        <div className="border border-black h-40 mb-2 relative flex flex-col justify-between p-1.5 bg-gray-50">
          <div className="border-b border-black/40 w-full absolute top-1/2 left-0" />
          <div className="w-8 h-8 rounded-full border border-black/40 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2" />
          {slices.map((row, rIdx) => (
            <div key={rIdx} className="flex justify-around items-center z-10">
              {row.map((p, pIdx) => (
                <div
                  key={pIdx}
                  className="border border-black bg-white px-1.5 py-0.5 text-[9px] font-bold min-w-[26px] text-center"
                >
                  {p.num}
                  {p.categoria ? ` ${p.categoria}` : ''}
                </div>
              ))}
            </div>
          ))}
        </div>

        <table className="w-full border-collapse text-[10px] mb-2">
          <thead>
            <tr className="border-b border-black">
              <th className="text-left py-0.5">TITULARES</th>
              <th className="w-8 text-center">CAMB</th>
              <th className="w-8 text-center">GOL</th>
              <th className="w-7 text-center">TA</th>
              <th className="w-7 text-center">TR</th>
            </tr>
          </thead>
          <tbody>
            {team.titulares.map((p, i) => (
              <tr key={i} className="border-b border-gray-300">
                <td className="py-0.5">
                  • <strong>{p.num}</strong>
                  {p.categoria ? <span className="font-bold"> ({p.categoria})</span> : ''} {p.nombre}
                </td>
                <td className="border border-black text-center font-bold">
                  {p.camb ? 'X' : ''}
                </td>
                <td className="border border-black text-center font-bold">
                  {p.gol > 0 ? p.gol : ''}
                </td>
                <td className="border border-black text-center font-bold">
                  {p.ta ? 'X' : ''}
                </td>
                <td className="border border-black text-center font-bold">
                  {p.tr ? 'X' : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <table className="w-full border-collapse text-[10px] mb-2">
          <thead>
            <tr className="border-b border-black">
              <th className="text-left py-0.5">SUPLENTES</th>
              <th className="w-8 text-center">CAMB</th>
              <th className="w-8 text-center">GOL</th>
              <th className="w-7 text-center">TA</th>
              <th className="w-7 text-center">TR</th>
            </tr>
          </thead>
          <tbody>
            {team.suplentes.map((p, i) => (
              <tr key={i} className="border-b border-gray-300">
                <td className="py-0.5">
                  • <strong>{p.num}</strong>
                  {p.categoria ? <span className="font-bold"> ({p.categoria})</span> : ''} {p.nombre}
                </td>
                <td className="border border-black text-center font-bold">
                  {p.camb ? 'X' : ''}
                </td>
                <td className="border border-black text-center font-bold">
                  {p.gol > 0 ? p.gol : ''}
                </td>
                <td className="border border-black text-center font-bold">
                  {p.ta ? 'X' : ''}
                </td>
                <td className="border border-black text-center font-bold">
                  {p.tr ? 'X' : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="text-[10px] space-y-0.5 pt-1 border-t border-black">
          <div className="font-bold">CUERPO TÉCNICO:</div>
          <div>DT: {team.dt}</div>
          <div>AT: {team.at}</div>
          <div>PF: {team.pf}</div>
          <div className="pt-0.5">
            <strong>FORMACIÓN:</strong> {team.formacion}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 no-print">
        <div>
          <h2 className="text-sm font-bold text-white">Vista Previa de Planilla Oficial</h2>
          <p className="text-xs text-slate-400">
            Formato listo para imprimir o guardar como PDF oficial.
          </p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="min-h-[42px] bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-4 py-2 rounded-xl text-xs flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
        >
          <Printer className="w-4 h-4" />
          Imprimir / Guardar PDF
        </button>
      </div>

      <div className="overflow-x-auto pb-4">
        <div
          id="official-sheet-print-area"
          className="bg-white text-black p-4 rounded-lg min-w-[780px] max-w-[850px] mx-auto border border-gray-400 text-[11px] leading-tight"
        >
          <div className="border border-black p-2 mb-1.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="font-black text-lg tracking-tight">DataPro</div>
              <div className="border-l border-black pl-2">
                <div className="font-bold text-xs uppercase">{match.torneo}</div>
                <div className="text-[9px] font-semibold">ANALYTICS COACH · PLANILLA OFICIAL</div>
              </div>
            </div>
            <div className="border border-black px-2 py-1 text-center">
              <div className="font-bold text-[10px]">DataPro</div>
              <div className="text-[8px]">COACHING DATA</div>
            </div>
          </div>

          <div className="border border-black p-1.5 mb-2 text-[10px] space-y-1">
            <div className="flex flex-wrap justify-between gap-2">
              <span>
                <strong>FECHA:</strong> {match.fecha}
              </span>
              <span>
                <strong>HORA:</strong> {match.hora}
              </span>
              <span>
                <strong>CANCHA:</strong> {match.cancha || '____________________'}
              </span>
              <span>
                <strong>CATEGORÍA:</strong> {match.categoria}
              </span>
            </div>
            <div className="flex flex-wrap justify-between gap-2">
              <span>
                <strong>TORNEO:</strong> {match.torneo}
              </span>
              <span>
                <strong>ÁRBITRO:</strong> {match.arbitro || '______________________________'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 mb-2">
            {renderTeamColumn(match.local, 'local', `LOCAL · ${match.torneo || 'COPA CIUDAD PEREIRA'}`)}
            {renderTeamColumn(match.visitante, 'visitante', 'EQUIPO VISITANTE')}
          </div>

          <div className="bg-black text-white font-bold px-2 py-1 text-xs">
            DataPro · {match.torneo} · Analytics Coach
          </div>
          <div className="border border-black p-2 mb-2">
            <table className="w-full text-[10px] border-collapse">
              <thead>
                <tr className="border-b border-black">
                  <th className="text-left py-1">ESTADÍSTICA</th>
                  <th className="text-center py-1">LOCAL (1T | 2T | TOTAL)</th>
                  <th className="text-center py-1">VISITANTE (1T | 2T | TOTAL)</th>
                </tr>
              </thead>
              <tbody>
                {STAT_METRICS.map((metric) => {
                  const s = match.stats[metric.key];
                  const totL = s.local1T + s.local2T;
                  const totV = s.visit1T + s.visit2T;
                  return (
                    <tr key={metric.key} className="border-b border-gray-200">
                      <td className="py-0.5 font-semibold uppercase">{metric.label}</td>
                      <td className="py-0.5 text-center font-mono">
                        <span className="inline-block border border-black px-2">{s.local1T}</span>
                        <span className="inline-block border border-black px-2">{s.local2T}</span>
                        <span className="inline-block border border-black px-2 font-bold bg-gray-100">
                          {totL}
                        </span>
                      </td>
                      <td className="py-0.5 text-center font-mono">
                        <span className="inline-block border border-black px-2">{s.visit1T}</span>
                        <span className="inline-block border border-black px-2">{s.visit2T}</span>
                        <span className="inline-block border border-black px-2 font-bold bg-gray-100">
                          {totV}
                        </span>
                      </td>
                    </tr>
                  );
                })}
                <tr>
                  <td className="py-0.5 font-semibold">POSESIÓN %</td>
                  <td className="py-0.5 text-center font-mono">
                    <span className="inline-block border border-black px-1.5">{l1}%</span>
                    <span className="inline-block border border-black px-1.5">{l2}%</span>
                    <span className="inline-block border border-black px-1.5 font-bold bg-gray-100">
                      {totPosL}%
                    </span>
                  </td>
                  <td className="py-0.5 text-center font-mono">
                    <span className="inline-block border border-black px-1.5">{100 - l1}%</span>
                    <span className="inline-block border border-black px-1.5">{100 - l2}%</span>
                    <span className="inline-block border border-black px-1.5 font-bold bg-gray-100">
                      {100 - totPosL}%
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>

            <div className="mt-2 pt-1.5 border-t border-black text-[10px] space-y-1">
              <div>
                <strong>GOLES · MINUTO / JUGADOR:</strong>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <strong>LOCAL:</strong> {goalsLocalTxt || '_______________________'}
                </div>
                <div>
                  <strong>VISITANTE:</strong> {goalsVisitTxt || '_______________________'}
                </div>
              </div>
              <div>
                <strong>CAMBIOS · MINUTO / SALE / ENTRA:</strong>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <strong>LOCAL:</strong> {subsLocalTxt || '_______________________'}
                </div>
                <div>
                  <strong>VISITANTE:</strong> {subsVisitTxt || '_______________________'}
                </div>
              </div>
              <div>
                <strong>OBSERVACIONES:</strong>{' '}
                {match.observaciones ||
                  '_________________________________________________________________'}
              </div>
            </div>
          </div>

          {hasPenalties && (
            <div className="border border-black p-2 mb-2 text-[10px]">
              <div className="flex items-center justify-between border-b border-black pb-1 mb-1.5 font-bold uppercase">
                <span>
                  DEFINICIÓN POR PENALES (INICIÓ:{' '}
                  {match.penales?.primerCobrador === 'visitante'
                    ? match.visitante.nombre || 'VISITANTE'
                    : match.local.nombre || 'LOCAL'}
                  )
                </span>
                <span className="font-mono">
                  LOCAL {penL} - {penV} VISITANTE
                </span>
              </div>
              <table className="w-full border-collapse text-[9.5px]">
                <thead>
                  <tr className="border-b border-black bg-gray-100">
                    <th className="border border-black px-1.5 py-0.5 text-center w-12">RONDA</th>
                    <th className="border border-black px-1.5 py-0.5 text-left">
                      LOCAL ({match.local.nombre || 'LOCAL'})
                    </th>
                    <th className="border border-black px-1.5 py-0.5 text-center w-16">RES.</th>
                    <th className="border border-black px-1.5 py-0.5 text-left">
                      VISITANTE ({match.visitante.nombre || 'VISITANTE'})
                    </th>
                    <th className="border border-black px-1.5 py-0.5 text-center w-16">RES.</th>
                  </tr>
                </thead>
                <tbody>
                  {penaltyRounds.map((row) => {
                    const formatRes = (res?: PenaltyKick['resultado']) =>
                      res === 'gol' ? 'GOL' : res === 'fallado' ? 'FALLADO' : '—';
                    return (
                      <tr key={`sheet-pk-${row.ronda}`}>
                        <td className="border border-black px-1.5 py-0.5 text-center font-mono font-bold">
                          #{row.ronda}
                        </td>
                        <td className="border border-black px-1.5 py-0.5">
                          {row.local?.jugador || '—'}
                        </td>
                        <td className="border border-black px-1.5 py-0.5 text-center font-bold">
                          {formatRes(row.local?.resultado)}
                        </td>
                        <td className="border border-black px-1.5 py-0.5">
                          {row.visitante?.jugador || '—'}
                        </td>
                        <td className="border border-black px-1.5 py-0.5 text-center font-bold">
                          {formatRes(row.visitante?.resultado)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="grid grid-cols-3 gap-3 mb-2 text-[10px] text-center">
            <div>
              <div className="h-12 border-b border-black flex items-center justify-center">
                {match.firmas.dtLocal && (
                  <img
                    src={match.firmas.dtLocal}
                    alt="Firma DT Local"
                    className="max-h-11 object-contain"
                  />
                )}
              </div>
              <div className="font-bold mt-0.5">FIRMA DT LOCAL</div>
            </div>
            <div>
              <div className="h-12 border-b border-black flex items-center justify-center">
                {match.firmas.dtVisitante && (
                  <img
                    src={match.firmas.dtVisitante}
                    alt="Firma DT Visitante"
                    className="max-h-11 object-contain"
                  />
                )}
              </div>
              <div className="font-bold mt-0.5">FIRMA DT VISITANTE</div>
            </div>
            <div>
              <div className="h-12 border-b border-black flex items-center justify-center">
                {match.firmas.arbitro && (
                  <img
                    src={match.firmas.arbitro}
                    alt="Firma Árbitro"
                    className="max-h-11 object-contain"
                  />
                )}
              </div>
              <div className="font-bold mt-0.5">FIRMA ÁRBITRO</div>
            </div>
          </div>

          <div className="border-t-2 border-black pt-2 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 border border-black rounded flex items-center justify-center font-black text-xs">
                DP
              </div>
              <div className="font-bold text-sm">DataPro · Analytics Coach</div>
            </div>
            <div className="font-bold text-xs tracking-wide flex flex-wrap items-center gap-2 justify-end">
              <span>
                MARCADOR FINAL: LOCAL{' '}
                <span className="border border-black px-2 py-0.5 mx-1 font-mono text-sm">
                  {scoreL}
                </span>{' '}
                -{' '}
                <span className="border border-black px-2 py-0.5 mx-1 font-mono text-sm">
                  {scoreV}
                </span>{' '}
                VISITANTE
              </span>
              {hasPenalties && (
                <span className="border border-black px-2 py-0.5 font-mono text-xs bg-gray-100">
                  PENALES: {penL} - {penV}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
