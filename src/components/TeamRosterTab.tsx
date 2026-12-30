import React, { useRef, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Camera,
  CheckCircle2,
  ClipboardCopy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Image as ImageIcon,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  TriangleAlert,
  Upload,
  X,
} from 'lucide-react';
import type {
  ArrivalEvent,
  MatchMediaItem,
  PlayerCategory,
  PlayerEntry,
  ScanRosterResponse,
  SubEvent,
  TeamSheet,
  TeamSide,
} from '../types';
import {
  ARRIVAL_ACTION_CATALOG,
  buildRosterCsv,
  buildRosterCsvFilename,
  compressImageFile,
  compressThumbnailDataUrl,
  FORMATIONS,
  formatPlayerLabel,
  getContrastTextColor,
  getTeamUniformColor,
  getUniformColorLabel,
  parseRosterCsv,
  ROSTER_CSV_EXTRACTION_PROMPT,
  type RosterCsvRow,
  TEAM_UNIFORM_COLORS,
} from '../utils/matchHelpers';
import { runLocalRosterOcr } from '../utils/localOcr';

interface TeamRosterTabProps {
  side: TeamSide;
  team: TeamSheet;
  mediaItems: MatchMediaItem[];
  teamSubs: SubEvent[];
  teamArrivals?: ArrivalEvent[];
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
  teamArrivals = [],
  onChangeTeam,
  onSaveMediaThumbnail,
  onDeleteMedia,
  onNotify,
}) => {
  const csvFileInputRef = useRef<HTMLInputElement | null>(null);
  const toolFileInputRef = useRef<HTMLInputElement | null>(null);
  const csvReviewRef = useRef<HTMLDivElement | null>(null);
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
  const [csvReviewOpen, setCsvReviewOpen] = useState(false);
  const [csvRows, setCsvRows] = useState<RosterCsvRow[]>([]);
  const [csvMeta, setCsvMeta] = useState<{
    equipo: string;
    dt: string;
    at: string;
    pf: string;
    formacion: string;
  }>({
    equipo: '',
    dt: '',
    at: '',
    pf: '',
    formacion: '',
  });
  const [showRawCsv, setShowRawCsv] = useState(false);
  const [ocrState, setOcrState] = useState<{
    running: boolean;
    status: string;
    progress: number;
    rawText: string;
  }>({
    running: false,
    status: '',
    progress: 0,
    rawText: '',
  });
  const [showOcrRawText, setShowOcrRawText] = useState(false);
  const [htmlToolOpen, setHtmlToolOpen] = useState(false);
  const [toolPhotoUrl, setToolPhotoUrl] = useState('');
  const [toolPhotoMeta, setToolPhotoMeta] = useState<{
    base64: string;
    mimeType: string;
    fileName: string;
  } | null>(null);
  const [toolExtracting, setToolExtracting] = useState(false);
  const [toolStatusMsg, setToolStatusMsg] = useState('');
  const [toolStatusIsError, setToolStatusIsError] = useState(false);
  const toolFileInputId = `planilla-csv-file-${side}`;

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

  const applyExtractedToTeam = (
    extractedRows: RosterCsvRow[],
    nextMeta: {
      equipo: string;
      dt: string;
      at: string;
      pf: string;
      formacion: string;
    },
    overwriteTeamName: boolean
  ): { titulares: number; suplentes: number } => {
    const generatedCsv = buildRosterCsv(extractedRows, nextMeta);
    let appliedCounts = { titulares: 0, suplentes: 0 };

    if (extractedRows.length > 0) {
      const parsed = parseRosterCsv(generatedCsv);
      appliedCounts = {
        titulares: parsed.titulares.length,
        suplentes: parsed.suplentes.length,
      };
      const nextTitulares = team.titulares.map((existing, i) => {
        const item = parsed.titulares[i];
        if (!item) return existing;
        return {
          ...existing,
          num: item.num || existing.num,
          nombre: item.nombre,
        };
      });
      const nextSuplentes = Array.from({ length: 11 }, (_, i) => {
        const existing = team.suplentes[i] ?? {
          num: String(i + 12),
          nombre: '',
          categoria: '' as PlayerCategory,
          camb: false,
          gol: 0,
          ta: false,
          tr: false,
        };
        const item = parsed.suplentes[i];
        if (!item) return existing;
        return {
          ...existing,
          num: item.num || existing.num,
          nombre: item.nombre,
        };
      });
      onChangeTeam({
        ...team,
        nombre: overwriteTeamName && nextMeta.equipo.trim() ? nextMeta.equipo.trim() : team.nombre,
        dt: parsed.dt || nextMeta.dt || team.dt,
        at: parsed.at || nextMeta.at || team.at,
        pf: parsed.pf || nextMeta.pf || team.pf,
        formacion: nextMeta.formacion || team.formacion,
        titulares: nextTitulares,
        suplentes: nextSuplentes,
      });
    } else if (overwriteTeamName || nextMeta.dt || nextMeta.at || nextMeta.pf) {
      onChangeTeam({
        ...team,
        nombre: overwriteTeamName && nextMeta.equipo.trim() ? nextMeta.equipo.trim() : team.nombre,
        dt: nextMeta.dt || team.dt,
        at: nextMeta.at || team.at,
        pf: nextMeta.pf || team.pf,
        formacion: nextMeta.formacion || team.formacion,
      });
    }
    return appliedCounts;
  };

  const handleConvertPhotoLocalOcr = async (
    sourceDataUrl?: string
  ): Promise<{ ok: boolean; count: number; error?: string }> => {
    const imgUrl = sourceDataUrl || scanState.previewUrl;
    if (!imgUrl) {
      const msg = 'Primero selecciona una foto en Fototeca o Cámara.';
      onNotify(msg, 'warning');
      return { ok: false, count: 0, error: msg };
    }

    setCsvReviewOpen(true);
    setOcrState({
      running: true,
      status: 'Preparando imagen para OCR local...',
      progress: 5,
      rawText: '',
    });

    try {
      const result = await runLocalRosterOcr(imgUrl, (info) => {
        setOcrState((prev) => ({
          ...prev,
          running: true,
          status: info.status,
          progress: info.progress,
        }));
      });

      const nextMeta = {
        equipo: result.equipo || csvMeta.equipo || team.nombre,
        dt: result.dt || csvMeta.dt || team.dt,
        at: result.at || csvMeta.at || team.at,
        pf: result.pf || csvMeta.pf || team.pf,
        formacion: csvMeta.formacion || team.formacion,
      };

      const rowsToSet: RosterCsvRow[] =
        result.rows.length > 0 ? result.rows : [{ num: '', nombre: '', rol: 'Titular' }];

      setCsvMeta(nextMeta);
      setCsvRows(rowsToSet);
      setShowRawCsv(true);
      setOcrState({
        running: false,
        status:
          result.rows.length > 0
            ? `Listo: ${result.rows.length} filas detectadas en la foto`
            : 'No se detectaron filas automáticas; revisa el texto bruto detectado abajo.',
        progress: 100,
        rawText: result.rawText,
      });

      if (result.rows.length > 0) {
        const applied = applyExtractedToTeam(result.rows, nextMeta, Boolean(result.equipo));
        setScanState((prev) => ({
          status: 'done',
          previewUrl: prev.previewUrl || imgUrl,
          message: `${result.rows.length} jugadores convertidos a CSV (OCR local)`,
          detail: `${applied.titulares} titulares y ${applied.suplentes} suplentes cargados. Revisa posibles errores de escritura manuscrita y pulsa "Descargar CSV".`,
        }));
        onNotify(
          `Foto convertida a CSV: ${result.rows.length} jugadores detectados. Revisa y descarga el archivo CSV.`,
          'success'
        );
      } else {
        setShowOcrRawText(true);
        setScanState((prev) => ({
          status: 'error',
          previewUrl: prev.previewUrl || imgUrl,
          message: 'La foto no arrojó filas automáticas',
          detail: 'Revisa el texto detectado abajo o edita las filas manualmente y pulsa "Descargar CSV".',
        }));
        onNotify(
          'OCR finalizado, pero la foto requiere revisión manual. Revisa el texto detectado para completar el CSV.',
          'warning'
        );
      }

      setTimeout(() => {
        csvReviewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }, 120);

      return { ok: true, count: result.rows.length };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo ejecutar la lectura local OCR.';
      setOcrState({
        running: false,
        status: msg,
        progress: 0,
        rawText: '',
      });
      setScanState((prev) => ({
        status: 'error',
        previewUrl: prev.previewUrl || imgUrl,
        message: 'Error en OCR local',
        detail: msg,
      }));
      onNotify(msg, 'error');
      return { ok: false, count: 0, error: msg };
    }
  };

  const handleImageSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    let compressedPreview = '';
    try {
      const compressed = await compressImageFile(file, 1800, 0.85);
      compressedPreview = compressed.dataUrl;
      setScanState({
        status: 'scanning',
        previewUrl: compressed.dataUrl,
        message: 'Leyendo la planilla y generando CSV...',
        detail: `Archivo: ${file.name} (${Math.round(file.size / 1024)} KB)`,
      });

      try {
        const healthResp = await fetch('/api/health');
        if (healthResp.ok) {
          const health = (await healthResp.json()) as {
            geminiConfigured?: boolean;
            geminiBillingRequired?: boolean;
          };
          if (health.geminiBillingRequired || health.geminiConfigured === false) {
            onNotify(
              'Gemini requiere facturación activa en este proyecto. Convirtiendo foto a CSV con OCR local...',
              'warning'
            );
            await handleConvertPhotoLocalOcr(compressed.dataUrl);
            return;
          }
        }
      } catch {
        // Proceed to normal scan attempt
      }

      const response = await fetch('/api/scan-roster', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: compressed.base64,
          mimeType: compressed.mimeType,
        }),
      });

      const rawRespText = await response.text();
      let payload: (ScanRosterResponse & { error?: string; code?: string }) | null = null;
      try {
        payload = JSON.parse(rawRespText) as ScanRosterResponse & { error?: string; code?: string };
      } catch {
        throw new Error(
          'El servidor de escaneo no respondió correctamente. Usando lectura local OCR...'
        );
      }
      if (!response.ok || !payload) {
        throw new Error(payload?.error || `Error del servidor (${response.status})`);
      }

      const extractedRows: RosterCsvRow[] = [];
      if (Array.isArray(payload.titulares)) {
        for (const item of payload.titulares) {
          const num = String(item?.num ?? '').trim();
          const nombre = String(item?.nombre ?? '').trim();
          if (num || nombre) {
            extractedRows.push({ num, nombre, rol: 'Titular' });
          }
        }
      }
      if (Array.isArray(payload.suplentes)) {
        for (const item of payload.suplentes) {
          const num = String(item?.num ?? '').trim();
          const nombre = String(item?.nombre ?? '').trim();
          if (num || nombre) {
            extractedRows.push({ num, nombre, rol: 'Sustituto' });
          }
        }
      }

      const nextMeta = {
        equipo: payload.nombreEquipo?.trim() || team.nombre,
        dt: payload.dt !== undefined ? payload.dt.trim() : team.dt,
        at: payload.at !== undefined ? payload.at.trim() : team.at,
        pf: payload.pf !== undefined ? payload.pf.trim() : team.pf,
        formacion:
          payload.formacion && FORMATIONS[payload.formacion.trim()]
            ? payload.formacion.trim()
            : team.formacion,
      };

      setCsvRows(extractedRows);
      setCsvMeta(nextMeta);
      setCsvReviewOpen(true);
      setShowRawCsv(true);

      const appliedCounts = applyExtractedToTeam(
        extractedRows,
        nextMeta,
        Boolean(payload.nombreEquipo?.trim())
      );

      const thumbDataUrl = await compressThumbnailDataUrl(compressed.dataUrl, 480);
      if (thumbDataUrl) {
        await onSaveMediaThumbnail(side, file.name, 'image/jpeg', thumbDataUrl);
      }

      setScanState({
        status: 'done',
        previewUrl: compressed.dataUrl,
        message: `${extractedRows.length} jugadores encontrados · CSV generado y cargado`,
        detail: `${appliedCounts.titulares} titulares y ${appliedCounts.suplentes} suplentes aplicados automáticamente. Revisa, corrige o descarga el CSV abajo.`,
      });
      onNotify(
        `CSV automático cargado: ${appliedCounts.titulares} titulares y ${appliedCounts.suplentes} suplentes en ${nextMeta.equipo}.`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo analizar la imagen.';
      setCsvMeta((prev) => ({
        equipo: prev.equipo || team.nombre,
        dt: prev.dt || team.dt,
        at: prev.at || team.at,
        pf: prev.pf || team.pf,
        formacion: prev.formacion || team.formacion,
      }));
      setScanState((prev) => ({
        status: 'error',
        previewUrl: compressedPreview || prev.previewUrl,
        message: 'Gemini IA no disponible · Convirtiendo foto a CSV con OCR local',
        detail: msg,
      }));
      if (compressedPreview) {
        onNotify('Gemini requiere facturación; iniciando conversión local de la foto a CSV...', 'warning');
        await handleConvertPhotoLocalOcr(compressedPreview);
      } else {
        onNotify(msg, 'error');
      }
    }
  };

  const generatedCsvPreview = buildRosterCsv(csvRows, csvMeta);

  const handleApplyReviewedCsv = () => {
    try {
      const parsed = parseRosterCsv(generatedCsvPreview);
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
          categoria: '' as PlayerCategory,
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
      onChangeTeam({
        ...team,
        nombre: csvMeta.equipo.trim() || team.nombre,
        dt: csvMeta.dt.trim(),
        at: csvMeta.at.trim(),
        pf: csvMeta.pf.trim(),
        formacion:
          csvMeta.formacion && FORMATIONS[csvMeta.formacion]
            ? csvMeta.formacion
            : team.formacion,
        titulares: nextTitulares,
        suplentes: nextSuplentes,
      });
      onNotify(
        `Cambios aplicados: ${parsed.titulares.length} titulares y ${parsed.suplentes.length} suplentes actualizados.`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo aplicar el CSV generado.';
      onNotify(msg, 'error');
    }
  };

  const handleDownloadGeneratedCsv = () => {
    const filename = buildRosterCsvFilename(csvMeta.equipo || team.nombre);
    const blob = new Blob([generatedCsvPreview], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify(`Archivo listo: ${filename}`, 'success');
  };

  const handleCopyGeneratedCsv = async () => {
    try {
      await navigator.clipboard.writeText(generatedCsvPreview);
      onNotify('CSV copiado al portapapeles.', 'success');
    } catch {
      onNotify('No se pudo copiar automáticamente; revisa permisos del navegador.', 'warning');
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
    const playerLabel = formatPlayerLabel(p);
    const playerArrivals = teamArrivals.filter((ev) => ev.jugador && ev.jugador === playerLabel);

    return (
      <div
        key={`${group}-${idx}`}
        className={`rounded-xl p-1.5 border transition-colors space-y-1.5 ${
          isSubbed
            ? 'bg-sky-950/25 border-sky-500/40'
            : 'bg-slate-950/80 border-slate-800'
        }`}
      >
        <div className="flex items-center gap-1.5">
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
        {playerArrivals.length > 0 && (
          <div className="flex flex-wrap items-center gap-1 pl-1 pt-0.5 border-t border-slate-800/70">
            {playerArrivals.map((ev) => {
              const actionMeta = ARRIVAL_ACTION_CATALOG[ev.categoria]?.find(
                (item) => item.label === ev.accion
              );
              return (
                <span
                  key={ev.id}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-900 border border-slate-700/80 text-[10px] text-slate-200"
                >
                  {actionMeta && (
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: actionMeta.dotColor }}
                    />
                  )}
                  <span className="font-mono text-indigo-300 font-bold">{ev.minuto}</span>
                  <span>{ev.accion}</span>
                </span>
              );
            })}
          </div>
        )}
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
            <a
              href="https://claude.ai/artifact/BW3NhY7akb729oVXyTp4iQ"
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-3.5 py-2 rounded-xl border font-semibold text-xs flex items-center gap-2 transition-all whitespace-nowrap shrink-0 bg-slate-800 hover:bg-slate-700 border-amber-500/50 text-amber-300"
            >
              <ExternalLink className="w-4 h-4" />
              Planilla a CSV
            </a>
          </div>
        </div>

        {htmlToolOpen && (
          <div className="bg-slate-950 border border-amber-500/40 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-amber-300 flex items-center gap-1.5">
                  <FileSpreadsheet className="w-4 h-4 shrink-0" />
                  Planilla a CSV
                </h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  Toma o sube la foto de la planilla, pulsa <strong className="text-emerald-300">Extraer jugadores</strong> y se generará el CSV y se cargará al equipo.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href="/assets/aistudio/Planilla_a_CSV_84d75ac2.html"
                  download="Planilla_a_CSV.html"
                  className="h-9 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  HTML original
                </a>
                <button
                  type="button"
                  aria-label="Cerrar herramienta Planilla a CSV"
                  onClick={() => setHtmlToolOpen(false)}
                  className="w-9 h-9 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <input
              ref={toolFileInputRef}
              id={toolFileInputId}
              type="file"
              accept="image/*,.csv,text/csv"
              className="sr-only"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                // Si el usuario selecciona directamente un archivo CSV, importarlo al equipo de inmediato
                if (
                  file.name.toLowerCase().endsWith('.csv') ||
                  file.type === 'text/csv'
                ) {
                  try {
                    const text = await file.text();
                    const parsed = parseRosterCsv(text);
                    const loadedRows: RosterCsvRow[] = [
                      ...parsed.titulares.map((p) => ({ num: p.num, nombre: p.nombre, rol: 'Titular' as const })),
                      ...parsed.suplentes.map((p) => ({ num: p.num, nombre: p.nombre, rol: 'Sustituto' as const })),
                    ];
                    setCsvRows(loadedRows);
                    setCsvMeta({
                      equipo: team.nombre,
                      dt: parsed.dt || team.dt,
                      at: parsed.at || team.at,
                      pf: parsed.pf || team.pf,
                      formacion: team.formacion,
                    });
                    setShowRawCsv(true);
                    setCsvReviewOpen(true);
                    applyCsvText(text);
                    setToolStatusIsError(false);
                    setToolStatusMsg(
                      `CSV "${file.name}" cargado en ${titleLabel}: ${parsed.titulares.length} titulares y ${parsed.suplentes.length} suplentes.`
                    );
                    setTimeout(() => {
                      csvReviewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                    }, 120);
                  } catch (err) {
                    const msg = err instanceof Error ? err.message : 'No se pudo leer el archivo CSV seleccionado.';
                    setToolStatusIsError(true);
                    setToolStatusMsg(msg);
                  }
                  return;
                }
                try {
                  setToolStatusIsError(false);
                  setToolStatusMsg('Preparando imagen...');
                  const compressed = await compressImageFile(file, 1800, 0.85);
                  setToolPhotoUrl(compressed.dataUrl);
                  setToolPhotoMeta({
                    base64: compressed.base64,
                    mimeType: compressed.mimeType,
                    fileName: file.name,
                  });
                  setScanState({
                    status: 'idle',
                    previewUrl: compressed.dataUrl,
                    message: '',
                    detail: '',
                  });
                  setToolStatusMsg(`Foto lista (${file.name}). Pulsa "Extraer jugadores".`);
                } catch {
                  setToolStatusIsError(true);
                  setToolStatusMsg('No se pudo leer la imagen seleccionada.');
                }
              }}
            />

            <div className="space-y-3">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => toolFileInputRef.current?.click()}
                  className="flex-1 min-h-[46px] px-4 py-3 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                >
                  <Camera className="w-4 h-4 text-amber-400" />
                  Tomar o elegir foto
                </button>
                {(toolPhotoUrl || scanState.previewUrl) && (
                  <button
                    type="button"
                    aria-label="Limpiar foto seleccionada"
                    onClick={() => {
                      setToolPhotoUrl('');
                      setToolPhotoMeta(null);
                      setToolStatusMsg('');
                      setToolStatusIsError(false);
                      setScanState({ status: 'idle', previewUrl: '', message: '', detail: '' });
                    }}
                    className="min-h-[46px] px-3 rounded-xl border border-slate-700 bg-slate-900 hover:bg-rose-950/50 text-slate-300 hover:text-rose-300 text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Trash2 className="w-4 h-4" />
                    Limpiar
                  </button>
                )}
              </div>

              {(toolPhotoUrl || scanState.previewUrl) && (
                <div className="flex justify-center bg-slate-900/70 border border-slate-800 rounded-xl p-2">
                  <img
                    src={toolPhotoUrl || scanState.previewUrl}
                    alt="Vista previa de la planilla"
                    className="max-h-56 w-auto object-contain rounded-lg"
                  />
                </div>
              )}

              <button
                type="button"
                disabled={toolExtracting || ocrState.running || !(toolPhotoUrl || scanState.previewUrl)}
                onClick={async () => {
                  const activeUrl = toolPhotoUrl || scanState.previewUrl;
                  if (!activeUrl) {
                    setToolStatusIsError(true);
                    setToolStatusMsg('Primero elige una foto de la planilla.');
                    return;
                  }

                  setToolExtracting(true);
                  setToolStatusIsError(false);
                  setToolStatusMsg('Leyendo la planilla...');

                  try {
                    // Verificar si Gemini tiene facturación activa
                    let tryGemini = Boolean(toolPhotoMeta);
                    if (tryGemini) {
                      try {
                        const healthResp = await fetch('/api/health');
                        if (healthResp.ok) {
                          const health = (await healthResp.json()) as {
                            geminiConfigured?: boolean;
                            geminiBillingRequired?: boolean;
                          };
                          if (health.geminiBillingRequired || health.geminiConfigured === false) {
                            tryGemini = false;
                          }
                        }
                      } catch {
                        tryGemini = false;
                      }
                    }

                    if (tryGemini && toolPhotoMeta) {
                      const resp = await fetch('/api/scan-roster', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          imageBase64: toolPhotoMeta.base64,
                          mimeType: toolPhotoMeta.mimeType,
                        }),
                      });
                      if (resp.ok) {
                        const payload = (await resp.json()) as ScanRosterResponse;
                        const extractedRows: RosterCsvRow[] = [];
                        if (Array.isArray(payload.titulares)) {
                          for (const item of payload.titulares) {
                            const num = String(item?.num ?? '').trim();
                            const nombre = String(item?.nombre ?? '').trim();
                            if (num || nombre) extractedRows.push({ num, nombre, rol: 'Titular' });
                          }
                        }
                        if (Array.isArray(payload.suplentes)) {
                          for (const item of payload.suplentes) {
                            const num = String(item?.num ?? '').trim();
                            const nombre = String(item?.nombre ?? '').trim();
                            if (num || nombre) extractedRows.push({ num, nombre, rol: 'Sustituto' });
                          }
                        }
                        const nextMeta = {
                          equipo: payload.nombreEquipo?.trim() || team.nombre,
                          dt: payload.dt !== undefined ? payload.dt.trim() : team.dt,
                          at: payload.at !== undefined ? payload.at.trim() : team.at,
                          pf: payload.pf !== undefined ? payload.pf.trim() : team.pf,
                          formacion:
                            payload.formacion && FORMATIONS[payload.formacion.trim()]
                              ? payload.formacion.trim()
                              : team.formacion,
                        };
                        setCsvRows(extractedRows);
                        setCsvMeta(nextMeta);
                        setShowRawCsv(true);
                        setCsvReviewOpen(true);
                        const applied = applyExtractedToTeam(
                          extractedRows,
                          nextMeta,
                          Boolean(payload.nombreEquipo?.trim())
                        );
                        setToolStatusMsg(
                          `${extractedRows.length} jugadores encontrados y cargados (${applied.titulares} titulares, ${applied.suplentes} suplentes).`
                        );
                        onNotify(
                          `Planilla a CSV lista: ${extractedRows.length} jugadores cargados.`,
                          'success'
                        );
                        return;
                      }
                    }

                    // Fallback automático con OCR local real en español (funciona sin facturación)
                    setToolStatusMsg('Procesando foto en tu dispositivo con OCR local...');
                    const ocrOutcome = await handleConvertPhotoLocalOcr(activeUrl);
                    if (!ocrOutcome.ok) {
                      setToolStatusIsError(true);
                      setToolStatusMsg(
                        ocrOutcome.error || 'No se pudo ejecutar la lectura local OCR.'
                      );
                    } else if (ocrOutcome.count > 0) {
                      setToolStatusIsError(false);
                      setToolStatusMsg(
                        `Conversión completada: ${ocrOutcome.count} filas detectadas y cargadas. Revisa la tabla y el CSV abajo para corregir o descargar.`
                      );
                    } else {
                      setToolStatusIsError(true);
                      setToolStatusMsg(
                        'La foto se leyó, pero no se identificaron filas automáticamente. Revisa el texto detectado abajo o edita la tabla manualmente.'
                      );
                    }
                  } catch {
                    setToolStatusIsError(true);
                    setToolStatusMsg(
                      'No se pudo extraer automáticamente. Intenta con una foto más nítida o edita las filas abajo.'
                    );
                    setCsvReviewOpen(true);
                  } finally {
                    setToolExtracting(false);
                  }
                }}
                className="w-full min-h-[46px] px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
              >
                {toolExtracting || ocrState.running ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Extrayendo jugadores...
                  </>
                ) : (
                  <>
                    <FileSpreadsheet className="w-4 h-4" />
                    Extraer jugadores
                  </>
                )}
              </button>

              {(toolStatusMsg || ocrState.running) && (
                <div className="space-y-1.5">
                  <div
                    className={`text-xs font-medium ${
                      toolStatusIsError ? 'text-rose-400' : 'text-emerald-300'
                    }`}
                  >
                    {ocrState.running ? `${ocrState.status} (${ocrState.progress}%)` : toolStatusMsg}
                  </div>
                  {ocrState.running && (
                    <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-emerald-400 transition-all duration-200"
                        style={{ width: `${ocrState.progress}%` }}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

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
                className="w-16 h-16 object-cover rounded-lg border border-slate-700 shrink-0"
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
            {scanState.status === 'done' && csvRows.length > 0 && !csvReviewOpen && (
              <button
                type="button"
                onClick={() => setCsvReviewOpen(true)}
                className="h-9 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-emerald-300 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Ver CSV
              </button>
            )}
            {scanState.status === 'error' && scanState.previewUrl && !csvReviewOpen && (
              <button
                type="button"
                onClick={() => {
                  setCsvMeta((prev) => ({
                    equipo: prev.equipo || team.nombre,
                    dt: prev.dt || team.dt,
                    at: prev.at || team.at,
                    pf: prev.pf || team.pf,
                    formacion: prev.formacion || team.formacion,
                  }));
                  if (csvRows.length === 0) {
                    setCsvRows([{ num: '', nombre: '', rol: 'Titular' }]);
                  }
                  setCsvReviewOpen(true);
                }}
                className="h-9 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Abrir editor CSV
              </button>
            )}
          </div>
        )}

        {/* Planilla a CSV: revisión editable, descarga y reaplicación automática */}
        {csvReviewOpen && (
          <div
            ref={csvReviewRef}
            className="bg-slate-950 border border-emerald-500/40 rounded-xl p-3.5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
              <div>
                <h4 className="text-xs font-bold text-emerald-400 flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4" />
                  Planilla a CSV ({csvRows.length} jugadores)
                </h4>
                <p className="text-[11px] text-slate-400">
                  Los datos ya se cargaron al equipo. Revisa, edita o descarga el archivo CSV si lo necesitas.
                </p>
              </div>
              <button
                type="button"
                aria-label="Cerrar panel Planilla a CSV"
                onClick={() => setCsvReviewOpen(false)}
                className="w-8 h-8 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-400 hover:text-white flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {scanState.previewUrl && (
              <div className="space-y-2.5 bg-slate-900/70 border border-slate-800 rounded-lg p-2.5">
                <div className="flex justify-center">
                  <img
                    src={scanState.previewUrl}
                    alt="Planilla de partido seleccionada"
                    className="max-h-52 w-auto object-contain rounded"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    disabled={ocrState.running}
                    onClick={() => void handleConvertPhotoLocalOcr()}
                    className="h-9 px-3.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 text-xs font-bold flex items-center gap-1.5 transition-colors"
                  >
                    {ocrState.running ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                    )}
                    {ocrState.running
                      ? 'Convirtiendo foto a CSV...'
                      : 'Convertir foto a CSV (OCR local)'}
                  </button>
                  <label
                    htmlFor={galleryInputId}
                    className="h-9 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-amber-400" />
                    Elegir otra foto
                  </label>
                </div>
                {(ocrState.running || ocrState.status) && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-slate-300">
                      <span>{ocrState.status}</span>
                      {ocrState.progress > 0 && (
                        <span className="font-mono font-bold text-amber-300">
                          {ocrState.progress}%
                        </span>
                      )}
                    </div>
                    {ocrState.running && (
                      <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full bg-amber-400 transition-all duration-200"
                          style={{ width: `${ocrState.progress}%` }}
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="overflow-x-auto border border-slate-800 rounded-lg">
              <table className="w-full min-w-[460px] text-xs border-collapse">
                <thead className="bg-slate-900 text-slate-400">
                  <tr>
                    <th className="text-left px-2 py-2 w-16">N.º</th>
                    <th className="text-left px-2 py-2">Nombre</th>
                    <th className="text-left px-2 py-2 w-32">Rol</th>
                    <th className="w-10 px-2 py-2" aria-label="Eliminar" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {csvRows.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="text-center text-slate-500 py-3">
                        No se detectaron jugadores. Agrega filas manualmente o sube una foto más nítida.
                      </td>
                    </tr>
                  ) : (
                    csvRows.map((row, idx) => (
                      <tr key={`csv-row-${idx}`} className="bg-slate-950/60">
                        <td className="p-1.5">
                          <input
                            type="text"
                            value={row.num}
                            aria-label="Número"
                            onChange={(e) =>
                              setCsvRows((prev) =>
                                prev.map((r, i) => (i === idx ? { ...r, num: e.target.value } : r))
                              )
                            }
                            className="w-14 h-9 bg-slate-900 border border-slate-700 rounded-lg px-2 text-center font-mono font-bold text-white focus:border-emerald-500 focus:outline-none"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="text"
                            value={row.nombre}
                            aria-label="Nombre del jugador"
                            onChange={(e) =>
                              setCsvRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, nombre: e.target.value } : r
                                )
                              )
                            }
                            className="w-full h-9 bg-slate-900 border border-slate-700 rounded-lg px-2.5 text-white focus:border-emerald-500 focus:outline-none"
                          />
                        </td>
                        <td className="p-1.5">
                          <select
                            aria-label="Rol del jugador"
                            value={row.rol}
                            onChange={(e) =>
                              setCsvRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx
                                    ? {
                                        ...r,
                                        rol:
                                          e.target.value === 'Titular' ? 'Titular' : 'Sustituto',
                                      }
                                    : r
                                )
                              )
                            }
                            className="w-full h-9 bg-slate-900 border border-slate-700 rounded-lg px-2 text-white focus:border-emerald-500 focus:outline-none"
                          >
                            <option value="Titular">Titular</option>
                            <option value="Sustituto">Sustituto</option>
                          </select>
                        </td>
                        <td className="p-1.5 text-center">
                          <button
                            type="button"
                            aria-label="Eliminar fila"
                            onClick={() =>
                              setCsvRows((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="w-8 h-8 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-900 inline-flex items-center justify-center"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Equipo</label>
                <input
                  type="text"
                  value={csvMeta.equipo}
                  onChange={(e) => setCsvMeta((m) => ({ ...m, equipo: e.target.value }))}
                  className="w-full h-9 bg-slate-900 border border-slate-700 rounded-lg px-2.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Técnico</label>
                <input
                  type="text"
                  value={csvMeta.dt}
                  onChange={(e) => setCsvMeta((m) => ({ ...m, dt: e.target.value }))}
                  className="w-full h-9 bg-slate-900 border border-slate-700 rounded-lg px-2.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Asistente</label>
                <input
                  type="text"
                  value={csvMeta.at}
                  onChange={(e) => setCsvMeta((m) => ({ ...m, at: e.target.value }))}
                  className="w-full h-9 bg-slate-900 border border-slate-700 rounded-lg px-2.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Preparador</label>
                <input
                  type="text"
                  value={csvMeta.pf}
                  onChange={(e) => setCsvMeta((m) => ({ ...m, pf: e.target.value }))}
                  className="w-full h-9 bg-slate-900 border border-slate-700 rounded-lg px-2.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setCsvRows((prev) => [...prev, { num: '', nombre: '', rol: 'Sustituto' }])
                }
                className="h-9 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Agregar jugador
              </button>
              <button
                type="button"
                disabled={csvRows.length === 0}
                onClick={handleApplyReviewedCsv}
                className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Aplicar cambios al equipo
              </button>
              <button
                type="button"
                disabled={csvRows.length === 0}
                onClick={handleDownloadGeneratedCsv}
                className="h-9 px-3.5 rounded-lg bg-sky-600 hover:bg-sky-500 disabled:opacity-45 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Descargar CSV
              </button>
              <button
                type="button"
                disabled={csvRows.length === 0}
                onClick={() => void handleCopyGeneratedCsv()}
                className="h-9 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-45 border border-slate-700 text-amber-300 text-xs font-semibold flex items-center gap-1.5"
              >
                <ClipboardCopy className="w-3.5 h-3.5" />
                Copiar CSV
              </button>
              <button
                type="button"
                onClick={() => setShowRawCsv((prev) => !prev)}
                className="h-9 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-xs font-medium ml-auto"
              >
                {showRawCsv ? 'Ocultar vista previa CSV' : 'Ver vista previa CSV'}
              </button>
            </div>

            {showRawCsv && (
              <pre className="bg-slate-900 border border-slate-800 rounded-lg p-3 text-[11px] font-mono text-emerald-200 overflow-x-auto whitespace-pre max-h-56">
                {generatedCsvPreview}
              </pre>
            )}

            {ocrState.rawText && (
              <div className="space-y-2 pt-1 border-t border-slate-800">
                <div className="bg-amber-950/35 border border-amber-500/40 rounded-lg p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-amber-200">
                  <span>
                    <strong>Nota sobre letra manuscrita:</strong> el OCR local gratuito suele confundir trazos a mano y líneas de tabla. Para máxima precisión activa facturación de Gemini en <strong>Settings &gt; Secrets</strong>, o copia el prompt CSV para convertir la foto en tu IA y pégala en <strong>Importar CSV</strong>.
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleCopyPrompt()}
                      className="h-8 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-amber-500/40 text-amber-200 font-semibold whitespace-nowrap inline-flex items-center gap-1"
                    >
                      <ClipboardCopy className="w-3 h-3" />
                      Copiar prompt CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => setCsvPanelOpen(true)}
                      className="h-8 px-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold whitespace-nowrap"
                    >
                      Importar CSV
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowOcrRawText((prev) => !prev)}
                  className="text-[11px] font-semibold text-amber-300 hover:text-amber-200 underline underline-offset-2"
                >
                  {showOcrRawText
                    ? 'Ocultar texto bruto detectado de la foto (OCR)'
                    : 'Ver texto bruto detectado de la foto (OCR)'}
                </button>
                {showOcrRawText && (
                  <pre className="bg-slate-900 border border-slate-800 rounded-lg p-3 text-[11px] font-mono text-slate-300 overflow-x-auto whitespace-pre-wrap max-h-48">
                    {ocrState.rawText}
                  </pre>
                )}
              </div>
            )}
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

      {/* Eventos registrados del equipo */}
      {teamArrivals.length > 0 && (
        <div className="bg-slate-900 border border-indigo-500/35 rounded-2xl p-4 space-y-2.5">
          <h3 className="text-xs font-bold text-indigo-300 flex items-center gap-2">
            <Activity className="w-4 h-4 text-indigo-400" />
            Eventos Registrados del Equipo ({teamArrivals.length})
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {[...teamArrivals].reverse().map((ev) => {
              const actionMeta = ARRIVAL_ACTION_CATALOG[ev.categoria]?.find(
                (item) => item.label === ev.accion
              );
              return (
                <div
                  key={ev.id}
                  className="flex flex-wrap items-center gap-2 bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2 text-xs"
                >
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
                    className={`ml-auto px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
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
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
