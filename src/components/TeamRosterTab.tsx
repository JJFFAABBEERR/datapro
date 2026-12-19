import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Camera,
  CheckCircle2,
  ClipboardCopy,
  FileSpreadsheet,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Trash2,
  TriangleAlert,
  Upload,
} from 'lucide-react';
import type {
  MatchMediaItem,
  PlayerCategory,
  PlayerEntry,
  ScanRosterResponse,
  SubEvent,
  TeamSheet,
  TeamSide,
} from '../types';
import {
  compressImageFile,
  compressThumbnailDataUrl,
  FORMATIONS,
  formatPlayerLabel,
  getContrastTextColor,
  getTeamUniformColor,
  getUniformColorLabel,
  parseRosterCsv,
  ROSTER_CSV_EXTRACTION_PROMPT,
  TEAM_UNIFORM_COLORS,
} from '../utils/matchHelpers';

interface TeamRosterTabProps {
  side: TeamSide;
  team: TeamSheet;
  mediaItems: MatchMediaItem[];
  teamSubs: SubEvent[];
  onChangeTeam: (nextTeam: TeamSheet) => void;
  onSaveMediaThumbnail: (side: TeamSide, fileName: string, mimeType: string, dataUrl: string) => Promise<void>;
  onDeleteMedia: (mediaId: string) => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'warning' | 'error') => void;
}

export const TeamRosterTab: React.FC<TeamRosterTabProps> = ({
  side,
  team,
  mediaItems,
  teamSubs,
  onChangeTeam,
  onSaveMediaThumbnail,
  onDeleteMedia,
  onNotify,
}) => {
  const csvFileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputId = `roster-camera-${side}`;
  const galleryInputId = `roster-gallery-${side}`;

  const [scanState, setScanState] = useState<{
    status: 'idle' | 'scanning' | 'done' | 'error';
    previewUrl: string;
    message: string;
    detail: string;
  }>({
    status: 'idle',
    previewUrl: '',
    message: '',
    detail: '',
  });
  const [csvPanelOpen, setCsvPanelOpen] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [csvError, setCsvError] = useState('');

  const isLocal = side === 'local';
  const titleLabel = isLocal ? 'Equipo Local' : 'Equipo Visitante';
  const accentText = isLocal ? 'text-sky-400' : 'text-amber-400';
  const uniformColor = getTeamUniformColor(team, side);
  const uniformTextColor = getContrastTextColor(uniformColor);
  const uniformLabel = getUniformColorLabel(uniformColor);

  const lines = FORMATIONS[team.formacion] || [1, 4, 4, 2];
  let idxCursor = 0;
  const lineSlices = lines
    .map((count) => {
      const slice = team.titulares
        .slice(idxCursor, idxCursor + count)
        .map((player, offset) => ({ player, realIdx: idxCursor + offset }));
      idxCursor += count;
      return slice;
    })
    .reverse();

  const cycleCategory = (current?: PlayerCategory): PlayerCategory => {
    if (current === 'M') return 'P';
    if (current === 'P') return '';
    return 'M';
  };

  const updateTeamField = (field: keyof Omit<TeamSheet, 'titulares' | 'suplentes'>, value: string) => {
    onChangeTeam({ ...team, [field]: value });
  };

  const updatePlayer = (
    group: 'titulares' | 'suplentes',
    idx: number,
    updater: (p: PlayerEntry) => PlayerEntry
  ) => {
    const nextGroup = team[group].map((p, i) => (i === idx ? updater(p) : p));
    onChangeTeam({ ...team, [group]: nextGroup });
  };

  const handleImageSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const compressed = await compressImageFile(file, 1400, 0.85);
      setScanState({
        status: 'scanning',
        previewUrl: compressed.dataUrl,
        message: 'Analizando planilla con Gemini IA...',
        detail: `Archivo: ${file.name} (${Math.round(file.size / 1024)} KB)`,
      });

      const response = await fetch('/api/scan-roster', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: compressed.base64,
          mimeType: compressed.mimeType,
        }),
      });

      const rawRespText = await response.text();
      let payload: (ScanRosterResponse & { error?: string }) | null = null;
      try {
        payload = JSON.parse(rawRespText) as ScanRosterResponse & { error?: string };
      } catch {
        throw new Error(
          'El servidor de escaneo no respondió correctamente. Usa "Importar CSV" para cargar los jugadores de inmediato.'
        );
      }
      if (!response.ok || !payload) {
        throw new Error(payload?.error || `Error del servidor (${response.status})`);
      }

      const nextTitulares = [...team.titulares];
      if (Array.isArray(payload.titulares)) {
        for (let i = 0; i < 11; i++) {
          const item = payload.titulares[i];
          if (item) {
            nextTitulares[i] = {
              ...nextTitulares[i],
              num: item.num ? String(item.num).trim() : nextTitulares[i].num,
              nombre: item.nombre ? String(item.nombre).trim() : nextTitulares[i].nombre,
            };
          }
        }
      }

      const nextSuplentes = Array.from({ length: 11 }, (_, i) => {
        const existing = team.suplentes[i] ?? {
          num: String(i + 12),
          nombre: '',
          camb: false,
          gol: 0,
          ta: false,
          tr: false,
        };
        const item = Array.isArray(payload?.suplentes) ? payload.suplentes[i] : undefined;
        if (!item) return existing;
        return {
          ...existing,
          num: item.num ? String(item.num).trim() : existing.num,
          nombre: item.nombre ? String(item.nombre).trim() : existing.nombre,
        };
      });

      const nextTeam: TeamSheet = {
        ...team,
        nombre: payload.nombreEquipo?.trim() ? payload.nombreEquipo.trim() : team.nombre,
        dt: payload.dt !== undefined ? payload.dt.trim() : team.dt,
        at: payload.at !== undefined ? payload.at.trim() : team.at,
        pf: payload.pf !== undefined ? payload.pf.trim() : team.pf,
        formacion:
          payload.formacion && FORMATIONS[payload.formacion.trim()]
            ? payload.formacion.trim()
            : team.formacion,
        titulares: nextTitulares,
        suplentes: nextSuplentes,
      };

      onChangeTeam(nextTeam);

      const thumbDataUrl = await compressThumbnailDataUrl(compressed.dataUrl, 480);
      if (thumbDataUrl) {
        await onSaveMediaThumbnail(side, file.name, 'image/jpeg', thumbDataUrl);
      }

      setScanState({
        status: 'done',
        previewUrl: compressed.dataUrl,
        message: 'Nómina extraída y aplicada',
        detail: 'Verifica los dorsales y nombres; puedes editar cualquier campo directamente.',
      });
      onNotify(`Nómina de ${nextTeam.nombre} cargada con éxito`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo analizar la imagen.';
      setScanState((prev) => ({
        status: 'error',
        previewUrl: prev.previewUrl,
        message: 'No se pudo leer la imagen',
        detail: msg,
      }));
      onNotify(msg, 'error');
    }
  };

  const applyCsvText = (rawContent: string) => {
    setCsvError('');
    try {
      const parsed = parseRosterCsv(rawContent);
      const nextTitulares = team.titulares.map((existing, idx) => {
        const item = parsed.titulares[idx];
        if (!item) return existing;
        return {
          ...existing,
          num: item.num || existing.num,
          nombre: item.nombre,
        };
      });
      const nextSuplentes = Array.from({ length: 11 }, (_, idx) => {
        const existing = team.suplentes[idx] ?? {
          num: String(idx + 12),
          nombre: '',
          camb: false,
          gol: 0,
          ta: false,
          tr: false,
        };
        const item = parsed.suplentes[idx];
        if (!item) return existing;
        return {
          ...existing,
          num: item.num || existing.num,
          nombre: item.nombre,
        };
      });

      const nextTeam: TeamSheet = {
        ...team,
        dt: parsed.dt || team.dt,
        at: parsed.at || team.at,
        pf: parsed.pf || team.pf,
        titulares: nextTitulares,
        suplentes: nextSuplentes,
      };
      onChangeTeam(nextTeam);
      setCsvPanelOpen(false);
      setCsvText('');
      onNotify(
        `CSV importado: ${parsed.titulares.length} titulares y ${parsed.suplentes.length} suplentes cargados.`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo leer el formato CSV.';
      setCsvError(msg);
      onNotify(msg, 'error');
    }
  };

  const handleCsvFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      setCsvText(text);
      applyCsvText(text);
    } catch {
      const msg = 'No se pudo leer el archivo CSV seleccionado.';
      setCsvError(msg);
      onNotify(msg, 'error');
    }
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(ROSTER_CSV_EXTRACTION_PROMPT);
      onNotify('Prompt de extracción CSV copiado al portapapeles.', 'success');
    } catch {
      onNotify('No se pudo copiar automáticamente; revisa permisos del navegador.', 'warning');
    }
  };

  const sideMedia = mediaItems.filter((item) => item.side === side);

  const findPlayerSub = (group: 'titulares' | 'suplentes', p: PlayerEntry): SubEvent | undefined => {
    const label = formatPlayerLabel(p);
    return teamSubs.find((s) =>
      group === 'titulares' ? s.sale === label : s.entra === label
    );
  };

  const renderPlayerRow = (group: 'titulares' | 'suplentes', idx: number, p: PlayerEntry) => {
    const linkedSub = findPlayerSub(group, p);
    const isSubbed = p.camb || Boolean(linkedSub);

    return (
      <div
        key={`${group}-${idx}`}
        className={`flex items-center gap-1.5 rounded-xl p-1.5 border transition-colors ${
          isSubbed
            ? 'bg-sky-950/25 border-sky-500/40'
            : 'bg-slate-950/80 border-slate-800'
        }`}
      >
        <input
          type="text"
          value={p.num}
          placeholder="#"
          aria-label="Dorsal"
          onChange={(e) => updatePlayer(group, idx, (prev) => ({ ...prev, num: e.target.value }))}
          className="w-10 h-10 bg-slate-900 border border-slate-700 rounded-lg text-center font-mono font-bold text-xs text-white shrink-0 focus:border-emerald-500 focus:outline-none"
        />
        <input
          type="text"
          value={p.nombre}
          placeholder="Nombre del jugador..."
          aria-label="Nombre del jugador"
          onChange={(e) => updatePlayer(group, idx, (prev) => ({ ...prev, nombre: e.target.value }))}
          className="flex-1 min-w-0 h-10 bg-slate-900 border border-slate-700 rounded-lg px-2.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
        />
        <button
          type="button"
          title="Categoría: M (Menor) / P (Profesional)"
          aria-label={`Categoría jugador ${p.nombre || p.num}`}
          onClick={() =>
            updatePlayer(group, idx, (prev) => ({
              ...prev,
              categoria: cycleCategory(prev.categoria),
            }))
          }
          className={`w-9 h-10 rounded-lg font-mono font-extrabold text-xs flex items-center justify-center shrink-0 transition-colors border ${
            p.categoria === 'M'
              ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
              : p.categoria === 'P'
                ? 'bg-violet-500/25 border-violet-400 text-violet-200'
                : 'bg-slate-900 border-slate-800 text-slate-500 hover:text-slate-200'
          }`}
        >
          {p.categoria || '—'}
        </button>
        <button
          type="button"
          title={
            linkedSub
              ? `${group === 'titulares' ? 'Salió' : 'Ingresó'} (${linkedSub.minuto})`
              : 'Cambio'
          }
          onClick={() => updatePlayer(group, idx, (prev) => ({ ...prev, camb: !prev.camb }))}
          className={`w-10 h-10 rounded-lg font-bold text-[10px] flex flex-col items-center justify-center shrink-0 transition-colors ${
            isSubbed
              ? 'bg-sky-600 text-white'
              : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-white'
          }`}
        >
          <RefreshCw className="w-3 h-3" />
          {isSubbed && (
            <span className="leading-none mt-0.5 font-mono">
              {group === 'titulares' ? 'SAL' : 'ENT'}
            </span>
          )}
        </button>
      <button
        type="button"
        title="Goles (clic suma, clic derecho resta)"
        onClick={() =>
          updatePlayer(group, idx, (prev) => ({
            ...prev,
            gol: prev.gol >= 5 ? 0 : prev.gol + 1,
          }))
        }
        onContextMenu={(e) => {
          e.preventDefault();
          updatePlayer(group, idx, (prev) => ({
            ...prev,
            gol: Math.max(0, prev.gol - 1),
          }));
        }}
        className={`w-11 h-10 rounded-lg font-mono font-bold text-xs flex items-center justify-center shrink-0 transition-colors ${
          p.gol > 0
            ? 'bg-emerald-600 text-white'
            : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-white'
        }`}
      >
        {p.gol}
      </button>
      <button
        type="button"
        title="Tarjeta Amarilla"
        onClick={() => updatePlayer(group, idx, (prev) => ({ ...prev, ta: !prev.ta }))}
        className={`w-10 h-10 rounded-lg font-bold text-xs flex items-center justify-center shrink-0 transition-colors ${
          p.ta
            ? 'bg-amber-400 text-slate-950'
            : 'bg-slate-900 text-slate-500 border border-slate-800'
        }`}
      >
        <span className={`w-3 h-4 rounded-[2px] ${p.ta ? 'bg-slate-950' : 'bg-amber-400/50'}`} />
      </button>
      <button
        type="button"
        title="Tarjeta Roja"
        onClick={() => updatePlayer(group, idx, (prev) => ({ ...prev, tr: !prev.tr }))}
        className={`w-10 h-10 rounded-lg font-bold text-xs flex items-center justify-center shrink-0 transition-colors ${
          p.tr
            ? 'bg-rose-600 text-white'
            : 'bg-slate-900 text-slate-500 border border-slate-800'
        }`}
      >
        <span className={`w-3 h-4 rounded-[2px] ${p.tr ? 'bg-white' : 'bg-rose-500/50'}`} />
      </button>
    </div>
    );
  };

  return (
    <div className="space-y-4">
      <input
        id={cameraInputId}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleImageSelected}
        className="sr-only"
      />
      <input
        id={galleryInputId}
        type="file"
        accept="image/*"
        onChange={handleImageSelected}
        className="sr-only"
      />
      <input
        ref={csvFileInputRef}
        type="file"
        accept=".csv,text/csv,.txt"
        onChange={handleCsvFileSelected}
        className="sr-only"
      />

      {/* Escáner de Planilla e Importación CSV */}
      <div className="bg-slate-900 border border-emerald-500/35 rounded-2xl p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-emerald-400 flex items-center gap-2">
              <Camera className="w-4 h-4" />
              Escaneo de Nómina o Importación CSV
            </h3>
            <p className="text-xs text-slate-300 mt-0.5">
              Escanea la planilla con Gemini IA o sube/pega directamente los datos en formato CSV.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label
              htmlFor={cameraInputId}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 active:scale-[0.98] text-white font-semibold text-xs flex items-center gap-2 transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              Cámara
            </label>
            <label
              htmlFor={galleryInputId}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 active:scale-[0.98] text-slate-200 border border-slate-700 font-semibold text-xs flex items-center gap-2 transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ImageIcon className="w-4 h-4 text-amber-400" />
              Fototeca
            </label>
            <button
              type="button"
              onClick={() => {
                setCsvPanelOpen((prev) => !prev);
                setCsvError('');
              }}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl border font-semibold text-xs flex items-center gap-2 transition-all whitespace-nowrap shrink-0 ${
                csvPanelOpen
                  ? 'bg-sky-600 border-sky-400 text-white'
                  : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-sky-300'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4" />
              Importar CSV
            </button>
          </div>
        </div>

        {csvPanelOpen && (
          <div className="bg-slate-950/90 border border-sky-500/35 rounded-xl p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="text-xs text-slate-300">
                Pega el bloque CSV (<span className="font-mono text-sky-300">Numero,Nombre,Rol,Tecnico,Asistente,Preparador</span> o <span className="font-mono text-sky-300">Numero,Nombre</span>) o sube un archivo <span className="font-mono">.csv</span>.
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCopyPrompt()}
                  className="h-9 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <ClipboardCopy className="w-3.5 h-3.5 text-amber-400" />
                  Copiar prompt CSV
                </button>
                <button
                  type="button"
                  onClick={() => csvFileInputRef.current?.click()}
                  className="h-9 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-sky-300 text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Subir .csv
                </button>
              </div>
            </div>

            <textarea
              rows={5}
              value={csvText}
              onChange={(e) => {
                setCsvText(e.target.value);
                if (csvError) setCsvError('');
              }}
              placeholder={`Numero,Nombre,Rol,Tecnico,Asistente,Preparador\n1,Carlos Pérez,Titular,Luis Gómez,Jorge Ruiz,Andrés Díaz\n12,Mateo Silva,Sustituto,Luis Gómez,Jorge Ruiz,Andrés Díaz`}
              className="w-full bg-slate-900 border border-slate-700 rounded-xl p-2.5 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />

            {csvError && (
              <div className="text-xs text-rose-400 flex items-center gap-1.5">
                <TriangleAlert className="w-3.5 h-3.5 shrink-0" />
                <span>{csvError}</span>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setCsvPanelOpen(false);
                  setCsvError('');
                }}
                className="h-9 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs font-medium transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!csvText.trim()}
                onClick={() => applyCsvText(csvText)}
                className="h-9 px-4 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-semibold transition-colors"
              >
                Aplicar CSV a la Nómina
              </button>
            </div>
          </div>
        )}

        {scanState.status !== 'idle' && (
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 flex items-center gap-3">
            {scanState.previewUrl && (
              <img
                src={scanState.previewUrl}
                alt="Vista previa de planilla escaneada"
                className="w-14 h-14 object-cover rounded-lg border border-slate-700 shrink-0"
              />
            )}
            <div className="min-w-0 flex-1">
              <div
                className={`text-xs font-bold flex items-center gap-2 ${
                  scanState.status === 'error' ? 'text-rose-400' : 'text-emerald-400'
                }`}
              >
                {scanState.status === 'scanning' && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
                {scanState.status === 'done' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                {scanState.status === 'error' && <TriangleAlert className="w-4 h-4 shrink-0" />}
                <span>{scanState.message}</span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5 break-words">{scanState.detail}</p>
            </div>
          </div>
        )}

        {sideMedia.length > 0 && (
          <div className="pt-2 border-t border-slate-800 space-y-2">
            <div className="text-xs font-semibold text-slate-400">
              Imágenes de planilla guardadas en Firestore ({sideMedia.length})
            </div>
            <div className="flex flex-wrap gap-2">
              {sideMedia.map((media) => (
                <div
                  key={media.id}
                  className="relative group bg-slate-950 border border-slate-800 rounded-lg p-1.5 flex items-center gap-2"
                >
                  <img
                    src={media.dataUrl}
                    alt={media.fileName}
                    className="w-10 h-10 object-cover rounded"
                  />
                  <span className="text-xs text-slate-300 max-w-[120px] truncate">
                    {media.fileName}
                  </span>
                  <button
                    type="button"
                    aria-label="Eliminar imagen"
                    onClick={() => void onDeleteMedia(media.id)}
                    className="w-7 h-7 rounded-md bg-slate-900 hover:bg-rose-950 text-slate-400 hover:text-rose-400 flex items-center justify-center transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Datos y Pizarra Táctica en grid responsivo para escritorio */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2.5 gap-2">
            <h2 className={`text-sm font-bold ${accentText}`}>{titleLabel}</h2>
            <div className="flex items-center gap-2">
              <label htmlFor={`formation-${side}`} className="text-xs font-medium text-slate-400">
                Formación:
              </label>
              <select
                id={`formation-${side}`}
                value={team.formacion}
                onChange={(e) => updateTeamField('formacion', e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-emerald-400 focus:outline-none focus:border-emerald-500"
              >
                {Object.keys(FORMATIONS).map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Nombre del Equipo
              </label>
              <input
                type="text"
                value={team.nombre}
                onChange={(e) => updateTeamField('nombre', e.target.value)}
                className="w-full h-10 bg-slate-950 border border-slate-700 rounded-xl px-3 text-sm font-semibold text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Director Técnico (DT)
              </label>
              <input
                type="text"
                value={team.dt}
                placeholder="Nombre del DT"
                onChange={(e) => updateTeamField('dt', e.target.value)}
                className="w-full h-10 bg-slate-950 border border-slate-700 rounded-xl px-3 text-xs text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Asistente (AT)
                </label>
                <input
                  type="text"
                  value={team.at}
                  placeholder="Nombre AT"
                  onChange={(e) => updateTeamField('at', e.target.value)}
                  className="w-full h-10 bg-slate-950 border border-slate-700 rounded-xl px-2.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Prep. Físico (PF)
                </label>
                <input
                  type="text"
                  value={team.pf}
                  placeholder="Nombre PF"
                  onChange={(e) => updateTeamField('pf', e.target.value)}
                  className="w-full h-10 bg-slate-950 border border-slate-700 rounded-xl px-2.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-400 mb-1.5">
                Color de Uniforme:{' '}
                <span className="text-white font-semibold">{uniformLabel}</span>
              </label>
              <div className="flex flex-wrap items-center gap-2 bg-slate-950 border border-slate-800 rounded-xl p-2">
                {TEAM_UNIFORM_COLORS.map((c) => {
                  const active = uniformColor === c.hex.toLowerCase();
                  return (
                    <button
                      key={c.hex}
                      type="button"
                      title={c.name}
                      aria-label={`Color de uniforme ${c.name}`}
                      onClick={() => updateTeamField('colorUniforme', c.hex)}
                      style={{ backgroundColor: c.hex }}
                      className={`w-7 h-7 rounded-full border-2 transition-transform ${
                        active
                          ? 'scale-110 border-emerald-400 ring-2 ring-emerald-400/40'
                          : 'border-slate-600 hover:scale-105'
                      }`}
                    />
                  );
                })}
                <label className="ml-auto flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer bg-slate-900 border border-slate-700 rounded-lg px-2 py-1">
                  <span>Personalizado</span>
                  <input
                    type="color"
                    aria-label="Selector personalizado de color de uniforme"
                    value={uniformColor}
                    onChange={(e) => updateTeamField('colorUniforme', e.target.value)}
                    className="w-6 h-5 rounded cursor-pointer bg-transparent border-0 p-0"
                  />
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* Pizarra Táctica */}
        <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-emerald-400 flex items-center gap-2">
              <span
                className="w-3 h-3 rounded-full border border-white/60 inline-block"
                style={{ backgroundColor: uniformColor }}
              />
              Pizarra Táctica · {team.formacion}
            </span>
            <span className="text-[11px] text-slate-400">
              Toca dorsal: <strong className="text-cyan-300">M</strong> Menor ·{' '}
              <strong className="text-violet-300">P</strong> Prof.
            </span>
          </div>
          <div className="soccer-pitch rounded-xl h-72 flex flex-col justify-between py-3 px-2 overflow-hidden">
            <div className="absolute inset-x-0 top-1/2 border-t border-white/50 pointer-events-none" />
            <div className="w-16 h-16 rounded-full border border-white/50 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none" />
            {lineSlices.map((row, rIdx) => (
              <div key={rIdx} className="flex justify-around items-center w-full z-10">
                {row.map(({ player: p, realIdx }) => (
                  <button
                    key={`pitch-${realIdx}`}
                    type="button"
                    title="Toca para marcar M (Menor), P (Profesional) o quitar"
                    onClick={() =>
                      updatePlayer('titulares', realIdx, (prev) => ({
                        ...prev,
                        categoria: cycleCategory(prev.categoria),
                      }))
                    }
                    className="flex flex-col items-center relative group cursor-pointer focus:outline-none"
                  >
                    <div className="relative flex items-center">
                      <div
                        style={{
                          backgroundColor: uniformColor,
                          color: uniformTextColor,
                          borderColor: uniformTextColor === '#0f172a' ? '#0f172a' : '#ffffff',
                        }}
                        className={`min-w-[34px] h-8 px-1.5 rounded-full border-2 flex items-center justify-center gap-0.5 font-mono font-bold text-xs shadow transition-transform group-hover:scale-105 ${
                          p.camb ? 'opacity-80 ring-2 ring-sky-400' : ''
                        }`}
                      >
                        <span>{p.num || '?'}</span>
                        {p.categoria && (
                          <span
                            className={`px-1 rounded text-[9px] font-black leading-tight ${
                              p.categoria === 'M'
                                ? 'bg-cyan-400 text-slate-950'
                                : 'bg-violet-500 text-white'
                            }`}
                          >
                            {p.categoria}
                          </span>
                        )}
                      </div>
                      {p.gol > 0 && (
                        <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-emerald-500 border border-slate-950 text-[9px] font-mono font-bold text-white flex items-center justify-center">
                          {p.gol}
                        </span>
                      )}
                    </div>
                    <span className="mt-0.5 px-1.5 py-0.5 bg-slate-950/90 text-white text-[10px] font-medium rounded max-w-[74px] truncate">
                      {p.nombre || 'Titular'}
                    </span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Tablas de Jugadores */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs pb-1 border-b border-slate-800">
            <h3 className="font-bold text-white">Titulares (11)</h3>
            <div className="flex gap-1.5 text-[10px] font-bold text-slate-400">
              <span className="w-9 text-center text-cyan-300">M/P</span>
              <span className="w-10 text-center">CAMB</span>
              <span className="w-11 text-center text-emerald-400">GOL</span>
              <span className="w-10 text-center text-amber-400">TA</span>
              <span className="w-10 text-center text-rose-400">TR</span>
            </div>
          </div>
          <div className="space-y-2">
            {team.titulares.map((p, idx) => renderPlayerRow('titulares', idx, p))}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs pb-1 border-b border-slate-800">
            <h3 className="font-bold text-slate-200">Suplentes ({team.suplentes.length})</h3>
            <div className="flex gap-1.5 text-[10px] font-bold text-slate-400">
              <span className="w-9 text-center text-cyan-300">M/P</span>
              <span className="w-10 text-center">CAMB</span>
              <span className="w-11 text-center text-emerald-400">GOL</span>
              <span className="w-10 text-center text-amber-400">TA</span>
              <span className="w-10 text-center text-rose-400">TR</span>
            </div>
          </div>
          <div className="space-y-2">
            {team.suplentes.map((p, idx) => renderPlayerRow('suplentes', idx, p))}
          </div>
        </div>
      </div>

      {/* Sustituciones registradas del equipo */}
      {teamSubs.length > 0 && (
        <div className="bg-slate-900 border border-sky-500/35 rounded-2xl p-4 space-y-2.5">
          <h3 className="text-xs font-bold text-sky-400 flex items-center gap-2">
            <ArrowLeftRight className="w-4 h-4" />
            Sustituciones Aplicadas ({teamSubs.length})
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {teamSubs.map((s) => (
              <div
                key={s.id}
                className="flex flex-wrap items-center gap-2 bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2 text-xs"
              >
                <span className="font-mono font-bold text-sky-400 shrink-0">{s.minuto}</span>
                <span className="text-rose-400 inline-flex items-center gap-1">
                  <ArrowDown className="w-3 h-3" /> {s.sale}
                </span>
                <span className="text-emerald-400 inline-flex items-center gap-1">
                  <ArrowUp className="w-3 h-3" /> {s.entra}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
