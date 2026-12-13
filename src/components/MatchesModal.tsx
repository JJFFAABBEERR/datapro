import React, { useRef } from 'react';
import { Cloud, CloudOff, FileDown, FileUp, FolderOpen, Plus, Trash2, X } from 'lucide-react';
import type { MatchSheet } from '../types';
import { getComputedScore } from '../utils/matchHelpers';

interface MatchesModalProps {
  open: boolean;
  matches: MatchSheet[];
  activeMatchId: string;
  pendingSyncIds: Set<string>;
  onClose: () => void;
  onSelectMatch: (id: string) => void;
  onCreateMatch: () => void;
  onDeleteMatch: (id: string) => void;
  onExportCurrent: () => void;
  onImportJson: (file: File) => void;
}

export const MatchesModal: React.FC<MatchesModalProps> = ({
  open,
  matches,
  activeMatchId,
  pendingSyncIds,
  onClose,
  onSelectMatch,
  onCreateMatch,
  onDeleteMatch,
  onExportCurrent,
  onImportJson,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const sorted = [...matches].sort((a, b) => (b.updatedAtLocal || 0) - (a.updatedAtLocal || 0));

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 no-print">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg max-h-[85vh] flex flex-col overflow-hidden">
        <div className="p-4 border-b border-slate-800 flex items-center justify-between bg-slate-950">
          <div className="flex items-center gap-2">
            <FolderOpen className="w-5 h-5 text-amber-400" />
            <h2 className="font-bold text-base text-white">Gestor de Planillas</h2>
          </div>
          <button
            type="button"
            aria-label="Cerrar gestor de planillas"
            onClick={onClose}
            className="w-10 h-10 rounded-full bg-slate-800 text-slate-300 hover:text-white flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 bg-slate-900 border-b border-slate-800 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={onCreateMatch}
            className="min-h-[42px] bg-emerald-600 hover:bg-emerald-500 text-white font-semibold py-2 px-3 rounded-xl flex items-center justify-center gap-1.5 text-xs transition-colors"
          >
            <Plus className="w-4 h-4" />
            Nuevo
          </button>
          <button
            type="button"
            onClick={onExportCurrent}
            className="min-h-[42px] bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold py-2 px-3 rounded-xl flex items-center justify-center gap-1.5 text-xs border border-slate-700 transition-colors"
          >
            <FileDown className="w-4 h-4 text-amber-400" />
            Exportar
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[42px] bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold py-2 px-3 rounded-xl flex items-center justify-center gap-1.5 text-xs border border-slate-700 transition-colors"
          >
            <FileUp className="w-4 h-4 text-sky-400" />
            Importar
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) onImportJson(f);
            }}
            className="hidden"
          />
        </div>

        <div className="p-4 overflow-y-auto space-y-2.5 flex-1">
          {sorted.map((m) => {
            const isSelected = m.id === activeMatchId;
            const scoreL = getComputedScore(m, 'local');
            const scoreV = getComputedScore(m, 'visitante');
            const isPending = pendingSyncIds.has(m.id);

            return (
              <div
                key={m.id}
                className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                  isSelected
                    ? 'bg-slate-800/90 border-emerald-500'
                    : 'bg-slate-950 border-slate-800'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectMatch(m.id)}
                  className="flex-1 text-left min-w-0"
                >
                  <div className="flex items-center gap-2 text-xs text-slate-400 mb-1">
                    <span className="text-amber-400 font-semibold">{m.fecha || 'Sin fecha'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{m.torneo}</span>
                    <span aria-hidden="true">·</span>
                    {isPending ? (
                      <span className="text-amber-400 inline-flex items-center gap-1 shrink-0">
                        <CloudOff className="w-3 h-3" /> Local
                      </span>
                    ) : (
                      <span className="text-emerald-400 inline-flex items-center gap-1 shrink-0">
                        <Cloud className="w-3 h-3" /> Nube
                      </span>
                    )}
                  </div>
                  <div className="font-semibold text-sm text-white truncate">
                    {m.local.nombre}{' '}
                    <span className="text-emerald-400 font-mono mx-1 tabular-nums">
                      {scoreL} - {scoreV}
                    </span>{' '}
                    {m.visitante.nombre}
                  </div>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onSelectMatch(m.id)}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 text-xs font-semibold"
                  >
                    Abrir
                  </button>
                  {sorted.length > 1 && (
                    <button
                      type="button"
                      aria-label="Eliminar planilla"
                      onClick={() => onDeleteMatch(m.id)}
                      className="w-9 h-9 rounded-lg bg-rose-950/60 hover:bg-rose-900 text-rose-400 flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
