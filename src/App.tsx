import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Cloud,
  CloudOff,
  FileText,
  FolderOpen,
  LogIn,
  LogOut,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  RotateCcw,
  Shield,
  Shirt,
  Target,
  Timer,
  TriangleAlert,
  WifiOff,
  X,
} from 'lucide-react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  enableFirestoreNetwork,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './firebase';
import type {
  ClockPeriod,
  MatchMediaItem,
  MatchSheet,
  PossessionOwner,
  StatKey,
  TabKey,
  TeamSheet,
  TeamSide,
} from './types';
import {
  buildFirestoreMatchPayload,
  buildUserProfilePayload,
  createBlankMatch,
  ensureMatchSchema,
  formatPlayerLabel,
  getComputedScore,
  getContrastTextColor,
  getFormattedClockInfo,
  getPenaltyScore,
  getTeamUniformColor,
  inferStatPeriodField,
} from './utils/matchHelpers';
import { SignaturePad } from './components/SignaturePad';
import { TeamRosterTab } from './components/TeamRosterTab';
import { StatsTab } from './components/StatsTab';
import { EventsTab } from './components/EventsTab';
import { PenaltiesTab } from './components/PenaltiesTab';
import { OfficialSheetTab } from './components/OfficialSheetTab';
import { MatchesModal } from './components/MatchesModal';
import { ConfirmModal } from './components/ConfirmModal';

const STORAGE_KEY_MATCHES = 'datapro_ccp_matches_v2';
const STORAGE_KEY_ACTIVE_ID = 'datapro_ccp_active_id_v2';
const STORAGE_KEY_SYNC_QUEUE = 'datapro_ccp_sync_queue_v2';

function loadInitialMatches(): {
  matches: Record<string, MatchSheet>;
  activeId: string;
  queue: string[];
} {
  try {
    const rawMatches = localStorage.getItem(STORAGE_KEY_MATCHES);
    const parsed: Record<string, MatchSheet> = {};
    if (rawMatches) {
      const obj = JSON.parse(rawMatches) as Record<string, Partial<MatchSheet>>;
      Object.keys(obj).forEach((k) => {
        const normalized = ensureMatchSchema({ ...obj[k], id: obj[k]?.id || k });
        parsed[normalized.id] = normalized;
      });
    }
    const rawQueue = localStorage.getItem(STORAGE_KEY_SYNC_QUEUE);
    const queue = rawQueue ? (JSON.parse(rawQueue) as string[]) : [];
    const savedActiveId = localStorage.getItem(STORAGE_KEY_ACTIVE_ID);

    if (Object.keys(parsed).length === 0) {
      const initial = createBlankMatch();
      parsed[initial.id] = initial;
      return { matches: parsed, activeId: initial.id, queue: [initial.id] };
    }

    const activeId = savedActiveId && parsed[savedActiveId] ? savedActiveId : Object.keys(parsed)[0];
    return { matches: parsed, activeId, queue };
  } catch {
    const fallback = createBlankMatch();
    return { matches: { [fallback.id]: fallback }, activeId: fallback.id, queue: [fallback.id] };
  }
}

function isTransientOfflineError(err: unknown): boolean {
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    msg.includes('client is offline') ||
    msg.includes('failed to get document because the client is offline') ||
    msg.includes('network-request-failed') ||
    msg.includes('fetch')
  );
}

function isTransientStreamError(err: unknown): boolean {
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    msg.includes('target id already exists') ||
    code === 'aborted' ||
    code === 'cancelled'
  );
}

function getFirestoreErrorCode(err: unknown): string {
  return typeof err === 'object' && err !== null && 'code' in err
    ? String((err as { code?: unknown }).code)
    : '';
}

export default function App() {
  const initialState = useMemo(() => loadInitialMatches(), []);

  const [matchesMap, setMatchesMap] = useState<Record<string, MatchSheet>>(initialState.matches);
  const [activeMatchId, setActiveMatchId] = useState<string>(initialState.activeId);
  const [pendingSyncIds, setPendingSyncIds] = useState<Set<string>>(
    () => new Set(initialState.queue)
  );
  const [activeTab, setActiveTab] = useState<TabKey>('datos');

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudSyncActive, setCloudSyncActive] = useState(false);
  const [profileReady, setProfileReady] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [mediaItems, setMediaItems] = useState<MatchMediaItem[]>([]);
  const [fatalError, setFatalError] = useState<Error | null>(null);

  const [matchesModalOpen, setMatchesModalOpen] = useState(false);
  const [clockEditOpen, setClockEditOpen] = useState(false);
  const [clockEditMinutes, setClockEditMinutes] = useState('0');
  const [clockEditSeconds, setClockEditSeconds] = useState('0');
  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({ open: false, title: '', message: '', onConfirm: () => {} });

  const [toast, setToast] = useState<{
    visible: boolean;
    message: string;
    tone: 'success' | 'warning' | 'error';
  }>({ visible: false, message: '', tone: 'success' });

  const toastTimerRef = useRef<number | null>(null);
  const syncDebounceRef = useRef<number | null>(null);
  const syncInFlightRef = useRef(false);
  const syncQueuedAgainRef = useRef(false);
  const profileInFlightRef = useRef(false);
  const matchesRef = useRef(matchesMap);
  const pendingRef = useRef(pendingSyncIds);
  const userRef = useRef(user);
  const cloudSyncActiveRef = useRef(cloudSyncActive);
  const profileReadyRef = useRef(profileReady);
  const isOnlineRef = useRef(isOnline);

  matchesRef.current = matchesMap;
  pendingRef.current = pendingSyncIds;
  userRef.current = user;
  cloudSyncActiveRef.current = cloudSyncActive;
  profileReadyRef.current = profileReady;
  isOnlineRef.current = isOnline;

  if (fatalError) {
    throw fatalError;
  }

  const showToast = useCallback(
    (message: string, tone: 'success' | 'warning' | 'error' = 'success') => {
      setToast({ visible: true, message, tone });
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => {
        setToast((prev) => ({ ...prev, visible: false }));
      }, tone === 'error' ? 6000 : 3200);
    },
    []
  );

  const currentMatch = matchesMap[activeMatchId] || Object.values(matchesMap)[0];

  const verifyConnectivity = useCallback(async (): Promise<boolean> => {
    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      if (res.ok) {
        if (!isOnlineRef.current) {
          await enableFirestoreNetwork();
        }
        setIsOnline(true);
        isOnlineRef.current = true;
        return true;
      }
    } catch {
      // Ignore fetch failure; check navigator.onLine below
    }
    const online = typeof navigator !== 'undefined' ? navigator.onLine : false;
    setIsOnline(online);
    isOnlineRef.current = online;
    return online;
  }, []);

  // Persist local state
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_MATCHES, JSON.stringify(matchesMap));
      localStorage.setItem(STORAGE_KEY_ACTIVE_ID, activeMatchId);
      localStorage.setItem(STORAGE_KEY_SYNC_QUEUE, JSON.stringify(Array.from(pendingSyncIds)));
    } catch (err) {
      console.warn('No se pudo guardar en localStorage:', err);
    }
  }, [matchesMap, activeMatchId, pendingSyncIds]);

  // Online/offline listeners & initial connectivity check
  useEffect(() => {
    if (!navigator.onLine) {
      void verifyConnectivity();
    }
    const onOnline = async () => {
      setIsOnline(true);
      isOnlineRef.current = true;
      if (cloudSyncActiveRef.current) {
        await enableFirestoreNetwork();
        showToast('Conexión restaurada. Sincronizando cambios...', 'success');
      }
    };
    const onOffline = () => {
      setIsOnline(false);
      isOnlineRef.current = false;
      showToast('Sin conexión. Tus cambios se guardan localmente.', 'warning');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [showToast, verifyConnectivity]);

  // Sync queued matches to Firestore (serialized via syncInFlightRef)
  const processSyncQueue = useCallback(async () => {
    const currentUser = userRef.current;
    if (
      !cloudSyncActiveRef.current ||
      !isOnlineRef.current ||
      !currentUser ||
      !profileReadyRef.current ||
      pendingRef.current.size === 0
    ) {
      return;
    }

    if (syncInFlightRef.current) {
      syncQueuedAgainRef.current = true;
      return;
    }

    syncInFlightRef.current = true;
    setIsSyncing(true);
    const idsToSync = Array.from(pendingRef.current);
    const syncedIds: string[] = [];

    try {
      for (const matchId of idsToSync) {
        const matchData = matchesRef.current[matchId];
        if (!matchData) {
          syncedIds.push(matchId);
          continue;
        }

        const matchPath = `users/${currentUser.uid}/matches/${matchId}`;
        const matchDocRef = doc(db, 'users', currentUser.uid, 'matches', matchId);

        let isCreate = true;
        try {
          const existingSnap = await getDoc(matchDocRef);
          isCreate = !existingSnap.exists();
        } catch (err) {
          if (isTransientOfflineError(err)) {
            setIsOnline(false);
            isOnlineRef.current = false;
            return;
          }
          if (isTransientStreamError(err)) {
            console.warn('Error transitorio de stream en Firestore al leer partido:', err);
            syncQueuedAgainRef.current = true;
            return;
          }
          try {
            handleFirestoreError(err, OperationType.GET, matchPath);
          } catch (structuredErr) {
            setFatalError(structuredErr as Error);
            return;
          }
        }

        let payload = buildFirestoreMatchPayload(matchData, currentUser.uid, isCreate, matchId);

        try {
          if (isCreate) {
            await setDoc(matchDocRef, payload);
          } else {
            try {
              await updateDoc(matchDocRef, payload);
            } catch (updateErr) {
              if (getFirestoreErrorCode(updateErr) === 'not-found') {
                isCreate = true;
                payload = buildFirestoreMatchPayload(matchData, currentUser.uid, true, matchId);
                await setDoc(matchDocRef, payload);
              } else {
                throw updateErr;
              }
            }
          }
        } catch (err) {
          if (isTransientOfflineError(err)) {
            setIsOnline(false);
            isOnlineRef.current = false;
            return;
          }
          if (isTransientStreamError(err)) {
            console.warn('Error transitorio de stream en Firestore al sincronizar partido:', err);
            syncQueuedAgainRef.current = true;
            return;
          }
          console.error('Match sync failed payload shape:', {
            isCreate,
            matchId,
            idMatches: payload.id === matchId,
            ownerMatches: payload.ownerId === currentUser.uid,
            keysCount: Object.keys(payload).length,
            roomCodeLen: String(payload.roomCode ?? '').length,
            fechaLen: String(payload.fecha ?? '').length,
            horaLen: String(payload.hora ?? '').length,
            canchaLen: String(payload.cancha ?? '').length,
            categoriaLen: String(payload.categoria ?? '').length,
            torneoLen: String(payload.torneo ?? '').length,
            arbitroLen: String(payload.arbitro ?? '').length,
            observacionesLen: String(payload.observaciones ?? '').length,
            autoCalcGoals: payload.autoCalcGoals,
            manualScoreLocal: payload.manualScoreLocal,
            manualScoreVisit: payload.manualScoreVisit,
            firmasLens: {
              dtLocal: String((payload.firmas as { dtLocal?: string })?.dtLocal ?? '').length,
              dtVisitante: String((payload.firmas as { dtVisitante?: string })?.dtVisitante ?? '').length,
              arbitro: String((payload.firmas as { arbitro?: string })?.arbitro ?? '').length,
            },
            golesEventosLen: (payload.golesEventos as unknown[])?.length,
            cambiosEventosLen: (payload.cambiosEventos as unknown[])?.length,
          });
          try {
            handleFirestoreError(
              err,
              isCreate ? OperationType.CREATE : OperationType.UPDATE,
              matchPath
            );
          } catch (structuredErr) {
            setFatalError(structuredErr as Error);
            return;
          }
        }

        syncedIds.push(matchId);
        setMatchesMap((prev) =>
          prev[matchId] ? { ...prev, [matchId]: { ...prev[matchId], hasRemoteRecord: true } } : prev
        );
      }

      if (syncedIds.length > 0) {
        setPendingSyncIds((prev) => {
          const next = new Set(prev);
          syncedIds.forEach((id) => next.delete(id));
          return next;
        });
      }
    } finally {
      syncInFlightRef.current = false;
      setIsSyncing(false);
      if (syncQueuedAgainRef.current) {
        syncQueuedAgainRef.current = false;
        window.setTimeout(() => void processSyncQueue(), 100);
      }
    }
  }, []);

  const ensureUserProfile = useCallback(async (targetUser: User) => {
    if (profileInFlightRef.current) return;
    profileInFlightRef.current = true;
    const userPath = `users/${targetUser.uid}`;
    let currentOp: OperationType = OperationType.GET;
    try {
      if (!isOnlineRef.current) {
        await enableFirestoreNetwork();
      }
      const userRefDoc = doc(db, 'users', targetUser.uid);
      const snap = await getDoc(userRefDoc);
      if (!snap.exists()) {
        currentOp = OperationType.CREATE;
        try {
          await setDoc(userRefDoc, buildUserProfilePayload(targetUser, true));
        } catch (createErr) {
          if (getFirestoreErrorCode(createErr) === 'already-exists') {
            currentOp = OperationType.UPDATE;
            await updateDoc(userRefDoc, buildUserProfilePayload(targetUser, false));
          } else {
            throw createErr;
          }
        }
      } else {
        currentOp = OperationType.UPDATE;
        try {
          await updateDoc(userRefDoc, buildUserProfilePayload(targetUser, false));
        } catch (updateErr) {
          if (getFirestoreErrorCode(updateErr) === 'not-found') {
            currentOp = OperationType.CREATE;
            await setDoc(userRefDoc, buildUserProfilePayload(targetUser, true));
          } else {
            throw updateErr;
          }
        }
      }
      setIsOnline(true);
      isOnlineRef.current = true;
      setProfileReady(true);
      profileReadyRef.current = true;
      setPendingSyncIds((prev) => {
        const next = new Set(prev);
        Object.keys(matchesRef.current).forEach((id) => {
          if (!matchesRef.current[id].hasRemoteRecord) {
            next.add(id);
          }
        });
        return next;
      });
    } catch (err) {
      if (isTransientOfflineError(err)) {
        setIsOnline(false);
        isOnlineRef.current = false;
        showToast('Sin conexión con la nube. Los cambios siguen guardándose en local.', 'warning');
        return;
      }
      if (isTransientStreamError(err)) {
        console.warn('Error transitorio de stream en Firestore al inicializar perfil:', err);
        window.setTimeout(() => {
          if (userRef.current?.uid === targetUser.uid && !profileReadyRef.current) {
            void ensureUserProfile(targetUser);
          }
        }, 1200);
        return;
      }
      try {
        handleFirestoreError(err, currentOp, userPath);
      } catch (structuredErr) {
        setFatalError(structuredErr as Error);
      }
    } finally {
      profileInFlightRef.current = false;
    }
  }, [showToast]);

  // Auth listener (keeps app in local-only mode until user explicitly activates cloud sync)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setProfileReady(false);
      profileReadyRef.current = false;
      setUser(nextUser);
      userRef.current = nextUser;
      setAuthReady(true);

      if (nextUser && cloudSyncActiveRef.current) {
        await ensureUserProfile(nextUser);
      } else if (!nextUser) {
        setCloudSyncActive(false);
        cloudSyncActiveRef.current = false;
        setMediaItems([]);
      }
    });

    return () => unsub();
  }, [ensureUserProfile]);

  // Retry user profile initialization when online and cloud sync is enabled
  useEffect(() => {
    if (cloudSyncActive && isOnline && user && !profileReady) {
      void ensureUserProfile(user);
    }
  }, [cloudSyncActive, isOnline, user, profileReady, ensureUserProfile]);

  // Trigger sync when profile is ready and online
  useEffect(() => {
    if (cloudSyncActive && isOnline && user && profileReady && pendingSyncIds.size > 0) {
      void processSyncQueue();
    }
  }, [cloudSyncActive, isOnline, user, profileReady, pendingSyncIds.size, processSyncQueue]);

  // Firestore real-time matches listener
  useEffect(() => {
    if (!cloudSyncActive || !authReady || !user || !profileReady) return;

    const matchesPath = `users/${user.uid}/matches`;
    const q = query(collection(db, 'users', user.uid, 'matches'), where('ownerId', '==', user.uid));

    const unsub = onSnapshot(
      q,
      (snapshot) => {
        setMatchesMap((prev) => {
          const next = { ...prev };
          let changed = false;

          snapshot.forEach((docSnap) => {
            const data = docSnap.data() as Partial<MatchSheet> & {
              updatedAt?: { toMillis?: () => number };
            };
            const remoteUpdatedMs = data.updatedAt?.toMillis ? data.updatedAt.toMillis() : 0;
            const localMatch = prev[docSnap.id];
            const isLocallyDirty = pendingRef.current.has(docSnap.id);

            if (!isLocallyDirty) {
              if (!localMatch || !localMatch.hasRemoteRecord || remoteUpdatedMs >= (localMatch.updatedAtLocal || 0)) {
                next[docSnap.id] = ensureMatchSchema({
                  ...data,
                  id: docSnap.id,
                  updatedAtLocal: remoteUpdatedMs || Date.now(),
                  hasRemoteRecord: true,
                });
                changed = true;
              }
            }
          });

          return changed ? next : prev;
        });
      },
      (err) => {
        if (isTransientOfflineError(err) || isTransientStreamError(err)) {
          console.warn('Error transitorio en listener de partidos:', err);
          return;
        }
        try {
          handleFirestoreError(err, OperationType.LIST, matchesPath);
        } catch (structuredErr) {
          setFatalError(structuredErr as Error);
        }
      }
    );

    return () => unsub();
  }, [authReady, user, profileReady]);

  // Firestore real-time media listener for active match
  useEffect(() => {
    if (!cloudSyncActive || !authReady || !user || !profileReady || !activeMatchId) {
      setMediaItems([]);
      return;
    }

    const mediaPath = `users/${user.uid}/matches/${activeMatchId}/media`;
    const q = query(
      collection(db, 'users', user.uid, 'matches', activeMatchId, 'media'),
      where('ownerId', '==', user.uid)
    );

    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const items: MatchMediaItem[] = [];
        snapshot.forEach((d) => {
          items.push({ ...(d.data() as Omit<MatchMediaItem, 'id'>), id: d.id });
        });
        setMediaItems(items);
      },
      (err) => {
        if (isTransientOfflineError(err) || isTransientStreamError(err)) {
          console.warn('Error transitorio en listener de multimedia:', err);
          return;
        }
        try {
          handleFirestoreError(err, OperationType.LIST, mediaPath);
        } catch (structuredErr) {
          setFatalError(structuredErr as Error);
        }
      }
    );

    return () => unsub();
  }, [authReady, user, profileReady, activeMatchId]);

  // Update active match helper
  const updateCurrentMatch = useCallback(
    (updater: (prev: MatchSheet) => MatchSheet, immediateSync = false) => {
      setMatchesMap((prev) => {
        const existing = prev[activeMatchId];
        if (!existing) return prev;
        const updated = ensureMatchSchema({
          ...updater(existing),
          updatedAtLocal: Date.now(),
        });
        return { ...prev, [activeMatchId]: updated };
      });

      setPendingSyncIds((prev) => {
        const next = new Set(prev);
        next.add(activeMatchId);
        return next;
      });

      if (immediateSync) {
        window.setTimeout(() => void processSyncQueue(), 50);
      } else {
        if (syncDebounceRef.current) window.clearTimeout(syncDebounceRef.current);
        syncDebounceRef.current = window.setTimeout(() => {
          void processSyncQueue();
        }, 900);
      }
    },
    [activeMatchId, processSyncQueue]
  );

  // Live Clock & Possession ticker
  useEffect(() => {
    const timer = window.setInterval(() => {
      setMatchesMap((prev) => {
        const m = prev[activeMatchId];
        if (!m || !m.reloj.running) return prev;

        const now = Date.now();
        const last = m.reloj.lastTickTimestamp || now;
        const deltaSec = Math.floor((now - last) / 1000);
        if (deltaSec < 1) return prev;

        const nextReloj = {
          ...m.reloj,
          lastTickTimestamp: last + deltaSec * 1000,
          elapsed1T: m.reloj.periodo === '1T' ? m.reloj.elapsed1T + deltaSec : m.reloj.elapsed1T,
          elapsed2T: m.reloj.periodo === '2T' ? m.reloj.elapsed2T + deltaSec : m.reloj.elapsed2T,
          elapsedAdic:
            m.reloj.periodo === 'ADICIONAL' ? m.reloj.elapsedAdic + deltaSec : m.reloj.elapsedAdic,
        };

        const nextPosesion = { ...m.posesion };
        if (m.reloj.possessionOwner === 'local' || m.reloj.possessionOwner === 'visitante') {
          if (m.reloj.periodo === '1T') {
            if (m.reloj.possessionOwner === 'local') nextPosesion.secLocal1T += deltaSec;
            else nextPosesion.secVisit1T += deltaSec;
            const tot = nextPosesion.secLocal1T + nextPosesion.secVisit1T;
            if (tot > 0) nextPosesion.local1T = Math.round((nextPosesion.secLocal1T / tot) * 100);
          } else {
            if (m.reloj.possessionOwner === 'local') nextPosesion.secLocal2T += deltaSec;
            else nextPosesion.secVisit2T += deltaSec;
            const tot = nextPosesion.secLocal2T + nextPosesion.secVisit2T;
            if (tot > 0) nextPosesion.local2T = Math.round((nextPosesion.secLocal2T / tot) * 100);
          }
        }

        return {
          ...prev,
          [activeMatchId]: {
            ...m,
            reloj: nextReloj,
            posesion: nextPosesion,
            updatedAtLocal: Date.now(),
          },
        };
      });
    }, 250);

    return () => window.clearInterval(timer);
  }, [activeMatchId]);

  // Auth handlers
  const handleGoogleSignIn = async () => {
    if (isSigningIn) return;
    setIsSigningIn(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      setCloudSyncActive(true);
      cloudSyncActiveRef.current = true;
      setUser(cred.user);
      userRef.current = cred.user;
      if (!isOnlineRef.current) {
        await enableFirestoreNetwork();
      }
      setIsOnline(true);
      isOnlineRef.current = true;
      await ensureUserProfile(cred.user);
      if (profileReadyRef.current) {
        showToast('Sesión iniciada. Sincronización en tiempo real activa.', 'success');
      }
    } catch (err) {
      console.error('Google Sign-In error:', err);
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      let msg = err instanceof Error ? err.message : 'No se pudo iniciar sesión.';
      if (code === 'auth/popup-blocked') {
        msg = 'El navegador bloqueó la ventana de Google. Habilita ventanas emergentes (popups) e intenta de nuevo.';
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        msg = 'Inicio de sesión cancelado. Toca "Conectar Google" para intentarlo de nuevo.';
      } else if (code === 'auth/unauthorized-domain') {
        msg = `Este dominio (${window.location.hostname}) no está autorizado en Firebase Auth.`;
      } else if (code === 'auth/operation-not-allowed') {
        msg = 'El inicio de sesión con Google está deshabilitado en Firebase. Actívalo en Authentication → Sign-in method → Google.';
      } else if (code === 'auth/network-request-failed') {
        msg = 'Error de red al conectar con Google. Revisa tu conexión e intenta de nuevo.';
      }
      showToast(msg, 'error');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    try {
      setCloudSyncActive(false);
      cloudSyncActiveRef.current = false;
      setProfileReady(false);
      profileReadyRef.current = false;
      setMediaItems([]);
      await signOut(auth);
      showToast('Sesión cerrada. Modo solo local activo.', 'warning');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al cerrar sesión.';
      showToast(msg, 'error');
    }
  };

  // Match actions
  const handleCreateMatch = () => {
    const newMatch = createBlankMatch();
    setMatchesMap((prev) => ({ ...prev, [newMatch.id]: newMatch }));
    setActiveMatchId(newMatch.id);
    setPendingSyncIds((prev) => new Set(prev).add(newMatch.id));
    setMatchesModalOpen(false);
    window.setTimeout(() => void processSyncQueue(), 80);
    showToast('Nueva planilla creada.', 'success');
  };

  const handleDeleteMatch = (id: string) => {
    setConfirmDialog({
      open: true,
      title: 'Eliminar planilla',
      message: '¿Seguro que deseas eliminar este partido de forma permanente?',
      onConfirm: async () => {
        setConfirmDialog((prev) => ({ ...prev, open: false }));
        setMatchesMap((prev) => {
          const next = { ...prev };
          delete next[id];
          if (activeMatchId === id) {
            const firstId = Object.keys(next)[0];
            if (firstId) setActiveMatchId(firstId);
          }
          return next;
        });
        setPendingSyncIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });

        if (cloudSyncActiveRef.current && user) {
          const matchPath = `users/${user.uid}/matches/${id}`;
          try {
            await deleteDoc(doc(db, 'users', user.uid, 'matches', id));
          } catch (err) {
            try {
              handleFirestoreError(err, OperationType.DELETE, matchPath);
            } catch (structuredErr) {
              setFatalError(structuredErr as Error);
              return;
            }
          }
        }
        showToast('Planilla eliminada.', 'warning');
      },
    });
  };

  const handleExportCurrent = () => {
    if (!currentMatch) return;
    const dataStr =
      'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(currentMatch, null, 2));
    const a = document.createElement('a');
    a.href = dataStr;
    a.download = `DataPro_${currentMatch.local.nombre}_vs_${currentMatch.visitante.nombre}_${currentMatch.fecha}.json`.replace(
      /\s+/g,
      '_'
    );
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast('Archivo JSON exportado.', 'success');
  };

  const handleImportJson = (file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const raw = JSON.parse(String(e.target?.result ?? '{}')) as Partial<MatchSheet>;
        const imported = ensureMatchSchema({
          ...raw,
          id: raw.id || `match_${Date.now()}`,
          hasRemoteRecord: false,
        });
        setMatchesMap((prev) => ({ ...prev, [imported.id]: imported }));
        setActiveMatchId(imported.id);
        setPendingSyncIds((prev) => new Set(prev).add(imported.id));
        setMatchesModalOpen(false);
        window.setTimeout(() => void processSyncQueue(), 80);
        showToast('Planilla importada y puesta en cola de sincronización.', 'success');
      } catch {
        showToast('El archivo JSON no tiene un formato válido.', 'error');
      }
    };
    reader.readAsText(file);
  };

  // Media attachment persistence to Firestore
  const handleSaveMediaThumbnail = async (
    side: TeamSide,
    fileName: string,
    mimeType: string,
    dataUrl: string
  ) => {
    if (!cloudSyncActiveRef.current || !user || !currentMatch) return;

    // Ensure parent match document exists before writing media subcollection (Master Gate)
    if (!currentMatch.hasRemoteRecord) {
      await processSyncQueue();
    }

    const mediaPath = `users/${user.uid}/matches/${currentMatch.id}/media`;
    try {
      const colRef = collection(db, 'users', user.uid, 'matches', currentMatch.id, 'media');
      const tempDocRef = doc(colRef);
      await setDoc(tempDocRef, {
        id: tempDocRef.id,
        ownerId: user.uid,
        matchId: currentMatch.id,
        side,
        fileName: fileName.slice(0, 160),
        mimeType: mimeType.slice(0, 64),
        dataUrl: dataUrl.slice(0, 248000),
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, mediaPath);
      } catch (structuredErr) {
        setFatalError(structuredErr as Error);
      }
    }
  };

  const handleDeleteMedia = async (mediaId: string) => {
    if (!cloudSyncActiveRef.current || !user || !currentMatch) return;
    const mediaDocPath = `users/${user.uid}/matches/${currentMatch.id}/media/${mediaId}`;
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'matches', currentMatch.id, 'media', mediaId));
      showToast('Imagen eliminada de Firestore.', 'warning');
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.DELETE, mediaDocPath);
      } catch (structuredErr) {
        setFatalError(structuredErr as Error);
      }
    }
  };

  // Score, clock, stats & event handlers
  const adjustMainScore = (side: TeamSide, delta: number) => {
    updateCurrentMatch((m) => {
      if (m.autoCalcGoals) {
        const key1 = side === 'local' ? 'local1T' : 'visit1T';
        const key2 = side === 'local' ? 'local2T' : 'visit2T';
        const nextGoles = { ...m.stats.goles };
        if (delta > 0) {
          nextGoles[key2] += 1;
        } else if (nextGoles[key2] > 0) {
          nextGoles[key2] -= 1;
        } else if (nextGoles[key1] > 0) {
          nextGoles[key1] -= 1;
        }
        return { ...m, stats: { ...m.stats, goles: nextGoles } };
      }

      return side === 'local'
        ? { ...m, manualScoreLocal: Math.max(0, m.manualScoreLocal + delta) }
        : { ...m, manualScoreVisit: Math.max(0, m.manualScoreVisit + delta) };
    });
  };

  const toggleClock = () => {
    updateCurrentMatch(
      (m) => ({
        ...m,
        reloj: {
          ...m.reloj,
          running: !m.reloj.running,
          lastTickTimestamp: !m.reloj.running ? Date.now() : null,
        },
      }),
      true
    );
  };

  const setClockPeriod = (periodo: ClockPeriod) => {
    updateCurrentMatch(
      (m) => ({
        ...m,
        reloj: {
          ...m.reloj,
          periodo,
          lastTickTimestamp: m.reloj.running ? Date.now() : null,
        },
      }),
      true
    );
  };

  const resetCurrentPeriodClock = () => {
    if (!currentMatch) return;
    setConfirmDialog({
      open: true,
      title: 'Reiniciar periodo',
      message: `¿Deseas reiniciar a 00:00 el cronómetro del periodo ${currentMatch.reloj.periodo}?`,
      onConfirm: () => {
        setConfirmDialog((prev) => ({ ...prev, open: false }));
        updateCurrentMatch(
          (m) => ({
            ...m,
            reloj: {
              ...m.reloj,
              elapsed1T: m.reloj.periodo === '1T' ? 0 : m.reloj.elapsed1T,
              elapsed2T: m.reloj.periodo === '2T' ? 0 : m.reloj.elapsed2T,
              elapsedAdic: m.reloj.periodo === 'ADICIONAL' ? 0 : m.reloj.elapsedAdic,
              running: false,
              lastTickTimestamp: null,
            },
          }),
          true
        );
        showToast('Cronómetro reiniciado a 00:00.', 'warning');
      },
    });
  };

  const getActivePeriodSeconds = (m: MatchSheet): number => {
    if (m.reloj.periodo === '1T') return m.reloj.elapsed1T;
    if (m.reloj.periodo === '2T') return m.reloj.elapsed2T;
    return m.reloj.elapsedAdic;
  };

  const setActivePeriodSeconds = (totalSec: number) => {
    const clamped = Math.max(0, Math.min(10000, Math.round(totalSec)));
    updateCurrentMatch(
      (m) => ({
        ...m,
        reloj: {
          ...m.reloj,
          elapsed1T: m.reloj.periodo === '1T' ? clamped : m.reloj.elapsed1T,
          elapsed2T: m.reloj.periodo === '2T' ? clamped : m.reloj.elapsed2T,
          elapsedAdic: m.reloj.periodo === 'ADICIONAL' ? clamped : m.reloj.elapsedAdic,
          lastTickTimestamp: m.reloj.running ? Date.now() : null,
        },
      }),
      true
    );
    setClockEditMinutes(String(Math.floor(clamped / 60)));
    setClockEditSeconds(String(clamped % 60).padStart(2, '0'));
  };

  const openClockEditor = () => {
    if (!currentMatch) return;
    if (clockEditOpen) {
      setClockEditOpen(false);
      return;
    }
    const sec = getActivePeriodSeconds(currentMatch);
    setClockEditMinutes(String(Math.floor(sec / 60)));
    setClockEditSeconds(String(sec % 60).padStart(2, '0'));
    setClockEditOpen(true);
  };

  const applyManualClockTime = (e: React.FormEvent) => {
    e.preventDefault();
    const mins = Math.max(0, Math.min(166, Number.parseInt(clockEditMinutes, 10) || 0));
    const secs = Math.max(0, Math.min(59, Number.parseInt(clockEditSeconds, 10) || 0));
    const total = mins * 60 + secs;
    setActivePeriodSeconds(total);
    setClockEditOpen(false);
    showToast(
      `Cronómetro ajustado a ${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.`,
      'success'
    );
  };

  const adjustClockSeconds = (deltaSeconds: number) => {
    if (!currentMatch) return;
    const nextSec = Math.max(0, getActivePeriodSeconds(currentMatch) + deltaSeconds);
    setActivePeriodSeconds(nextSec);
  };

  const setPossessionOwner = (owner: PossessionOwner) => {
    updateCurrentMatch(
      (m) => ({
        ...m,
        reloj: {
          ...m.reloj,
          possessionOwner: owner,
          running: owner !== 'neutral' && !m.reloj.running ? true : m.reloj.running,
          lastTickTimestamp:
            owner !== 'neutral' && !m.reloj.running ? Date.now() : m.reloj.lastTickTimestamp,
        },
      }),
      true
    );
  };

  const scoreLocal = currentMatch ? getComputedScore(currentMatch, 'local') : 0;
  const scoreVisit = currentMatch ? getComputedScore(currentMatch, 'visitante') : 0;
  const localUniformColor = getTeamUniformColor(currentMatch?.local, 'local');
  const localUniformText = getContrastTextColor(localUniformColor);
  const visitUniformColor = getTeamUniformColor(currentMatch?.visitante, 'visitante');
  const visitUniformText = getContrastTextColor(visitUniformColor);
  const hasPenalties = Boolean(currentMatch && (currentMatch.penales?.cobros?.length ?? 0) > 0);
  const penLocal = currentMatch ? getPenaltyScore(currentMatch, 'local') : 0;
  const penVisit = currentMatch ? getPenaltyScore(currentMatch, 'visitante') : 0;
  const clockInfo = currentMatch
    ? getFormattedClockInfo(currentMatch)
    : { mmss: '00:00', mins: 0, secs: 0, eventMinuteStr: "1' 1T" };
  const totPosLocal = currentMatch
    ? Math.round((currentMatch.posesion.local1T + currentMatch.posesion.local2T) / 2)
    : 50;
  const totPosVisit = 100 - totPosLocal;

  const navItems: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
    { key: 'datos', label: 'Datos', icon: <ClipboardCheck className="w-4 h-4" /> },
    { key: 'local', label: 'Local', icon: <Shield className="w-4 h-4" /> },
    { key: 'visitante', label: 'Visitante', icon: <Shirt className="w-4 h-4" /> },
    { key: 'estadisticas', label: 'Stats', icon: <BarChart3 className="w-4 h-4" /> },
    { key: 'incidencias', label: 'Eventos', icon: <Timer className="w-4 h-4" /> },
    { key: 'penales', label: 'Penales', icon: <Target className="w-4 h-4" /> },
    { key: 'planilla', label: 'Planilla', icon: <FileText className="w-4 h-4" /> },
  ];

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-100 flex flex-col pb-20 lg:pb-8">
      {/* Toast Notification */}
      {toast.visible && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-md pointer-events-none no-print">
          <div className="bg-slate-900 border border-slate-700 text-white px-4 py-3 rounded-xl shadow-xl flex items-center gap-3 text-xs font-semibold">
            {toast.tone === 'success' && (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            {toast.tone === 'warning' && <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />}
            {toast.tone === 'error' && (
              <TriangleAlert className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <span>{toast.message}</span>
          </div>
        </div>
      )}

      {/* Modals */}
      <MatchesModal
        open={matchesModalOpen}
        matches={Object.values(matchesMap)}
        activeMatchId={activeMatchId}
        pendingSyncIds={pendingSyncIds}
        onClose={() => setMatchesModalOpen(false)}
        onSelectMatch={(id) => {
          setActiveMatchId(id);
          setMatchesModalOpen(false);
          showToast('Partido cargado.', 'success');
        }}
        onCreateMatch={handleCreateMatch}
        onDeleteMatch={handleDeleteMatch}
        onExportCurrent={handleExportCurrent}
        onImportJson={handleImportJson}
      />

      <ConfirmModal
        open={confirmDialog.open}
        title={confirmDialog.title}
        message={confirmDialog.message}
        onCancel={() => setConfirmDialog((prev) => ({ ...prev, open: false }))}
        onConfirm={confirmDialog.onConfirm}
      />

      {/* Top Bar (Single Row, <= 56px on Mobile) */}
      <header className="sticky top-0 z-40 h-14 bg-slate-950/95 backdrop-blur-md border-b border-slate-800 no-print">
        <div className="max-w-7xl mx-auto h-full px-3 sm:px-5 flex items-center justify-between gap-4">
          {/* Zone 1: Brand Title */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="font-display font-extrabold text-base sm:text-lg tracking-tight text-white whitespace-nowrap">
              DataPro
            </span>
          </div>

          {/* Zone 2: Desktop Navigation Links */}
          <nav className="hidden lg:flex items-center gap-1" aria-label="Navegación principal">
            {navItems.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === item.key
                    ? 'bg-emerald-600/20 text-emerald-400 border border-emerald-500/40'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </nav>

          {/* Zone 3: Auth, Sync & Match Manager Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (!cloudSyncActive || !user) {
                  void handleGoogleSignIn();
                  return;
                }
                void (async () => {
                  const ok = await verifyConnectivity();
                  if (!ok) {
                    showToast('Sin acceso a internet en este momento.', 'warning');
                    return;
                  }
                  if (!profileReadyRef.current && userRef.current) {
                    await ensureUserProfile(userRef.current);
                  }
                  await processSyncQueue();
                  showToast('Sincronización en línea actualizada.', 'success');
                })();
              }}
              className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              {!cloudSyncActive || !user ? (
                <>
                  <CloudOff className="w-3.5 h-3.5 text-slate-400" />
                  <span className="text-slate-300 hidden sm:inline">Solo local</span>
                </>
              ) : !isOnline ? (
                <>
                  <WifiOff className="w-3.5 h-3.5 text-amber-400" />
                  <span className="text-amber-300 hidden sm:inline">Sin conexión</span>
                </>
              ) : isSyncing || pendingSyncIds.size > 0 || !profileReady ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 text-sky-400 animate-spin" />
                  <span className="text-sky-300 hidden sm:inline">Sincronizando</span>
                </>
              ) : (
                <>
                  <Cloud className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-300 hidden sm:inline">Sincronizado</span>
                </>
              )}
            </button>

            {!cloudSyncActive || !user ? (
              <button
                type="button"
                disabled={isSigningIn}
                onClick={() => void handleGoogleSignIn()}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>{isSigningIn ? 'Conectando...' : 'Conectar Google'}</span>
              </button>
            ) : (
              user && (
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  title={`Conectado como ${user.email || user.displayName}. Toca para salir.`}
                  className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                >
                  {user.photoURL ? (
                    <img
                      src={user.photoURL}
                      alt={user.displayName || 'Usuario'}
                      referrerPolicy="no-referrer"
                      className="w-5 h-5 rounded-full object-cover"
                    />
                  ) : (
                    <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center">
                      {(user.displayName || user.email || 'U')[0]?.toUpperCase()}
                    </span>
                  )}
                  <span className="hidden md:inline max-w-[110px] truncate">
                    {user.displayName || user.email}
                  </span>
                  <LogOut className="w-3.5 h-3.5 text-slate-400" />
                </button>
              )
            )}

            <button
              type="button"
              onClick={() => setMatchesModalOpen(true)}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">Partidos</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-5 pt-4 space-y-4">
        {/* Live Match Strip: Match Metadata, Scoreboard & Clock */}
        {currentMatch && (
          <section className="bg-slate-900 border border-slate-800 rounded-2xl p-3 sm:p-4 space-y-3 no-print">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              {/* Scoreboard summary + tournament metadata */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 flex-1 min-w-0">
                <div className="flex items-center gap-2 text-xs text-slate-400 min-w-0">
                  <span className="font-semibold text-amber-400 truncate">
                    {currentMatch.torneo || 'COPA CIUDAD PEREIRA'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="shrink-0">{currentMatch.fecha}</span>
                  <span aria-hidden="true">·</span>
                  <span className="shrink-0">{currentMatch.categoria || 'ÚNICA'}</span>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2">
                  <span className="text-xs font-bold text-slate-100 truncate max-w-[130px] flex items-center gap-1.5">
                    <span
                      className="w-3 h-3 rounded-full border border-white/50 shrink-0"
                      style={{ backgroundColor: localUniformColor }}
                      title="Uniforme Local"
                    />
                    <span className="truncate">{currentMatch.local.nombre || 'LOCAL'}</span>
                  </span>
                  <div className="font-mono text-base font-extrabold tabular-nums flex items-center gap-2 shrink-0">
                    <span className="text-sky-400">{scoreLocal}</span>
                    <span className="text-slate-500">-</span>
                    <span className="text-amber-400">{scoreVisit}</span>
                    {hasPenalties && (
                      <span className="text-[11px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-1.5 py-0.5 rounded">
                        PEN {penLocal}-{penVisit}
                      </span>
                    )}
                  </div>
                  <span className="text-xs font-bold text-slate-100 truncate max-w-[130px] text-right flex items-center justify-end gap-1.5">
                    <span className="truncate">{currentMatch.visitante.nombre || 'VISITANTE'}</span>
                    <span
                      className="w-3 h-3 rounded-full border border-white/50 shrink-0"
                      style={{ backgroundColor: visitUniformColor }}
                      title="Uniforme Visitante"
                    />
                  </span>
                </div>
              </div>

              {/* Live Match Clock & Possession Controls */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between lg:justify-end gap-2.5 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-800">
                <div className="flex flex-wrap items-center justify-between sm:justify-start gap-1.5">
                  <div className="flex bg-slate-950 p-0.5 rounded-lg border border-slate-800 text-[11px] font-bold">
                    {(['1T', '2T', 'ADICIONAL'] as ClockPeriod[]).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setClockPeriod(p)}
                        className={`px-2 py-1.5 rounded transition-colors ${
                          currentMatch.reloj.periodo === p
                            ? 'bg-emerald-600 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {p === 'ADICIONAL' ? '+ADIC' : p}
                      </button>
                    ))}
                  </div>

                  <select
                    aria-label="Minutos adicionales"
                    value={currentMatch.reloj.addedMinutes}
                    onChange={(e) =>
                      updateCurrentMatch((m) => ({
                        ...m,
                        reloj: { ...m.reloj, addedMinutes: Number(e.target.value) },
                      }))
                    }
                    className="h-9 bg-slate-950 border border-amber-500/40 rounded-lg px-1.5 text-amber-300 font-mono font-bold text-xs focus:outline-none"
                  >
                    {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((min) => (
                      <option key={min} value={min}>
                        +{min}&apos;
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={openClockEditor}
                    title="Ajustar cronómetro manualmente"
                    className={`bg-slate-950 border px-2.5 h-9 rounded-lg flex items-center gap-1.5 transition-colors ${
                      clockEditOpen
                        ? 'border-emerald-400 ring-1 ring-emerald-400/40'
                        : 'border-slate-700 hover:border-slate-500'
                    }`}
                  >
                    <span
                      className={`font-mono text-sm font-extrabold tabular-nums ${
                        currentMatch.reloj.running ? 'text-emerald-400' : 'text-amber-300'
                      }`}
                    >
                      {clockInfo.mmss}
                    </span>
                    {currentMatch.reloj.addedMinutes > 0 && (
                      <span className="font-mono text-[10px] font-bold text-amber-400">
                        +{currentMatch.reloj.addedMinutes}&apos;
                      </span>
                    )}
                    <Pencil className="w-3 h-3 text-slate-400" />
                  </button>

                  <button
                    type="button"
                    aria-label={currentMatch.reloj.running ? 'Pausar cronómetro' : 'Iniciar cronómetro'}
                    onClick={toggleClock}
                    className={`w-9 h-9 rounded-lg flex items-center justify-center transition-colors ${
                      currentMatch.reloj.running
                        ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                        : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    }`}
                  >
                    {currentMatch.reloj.running ? (
                      <Pause className="w-4 h-4" />
                    ) : (
                      <Play className="w-4 h-4" />
                    )}
                  </button>

                  <button
                    type="button"
                    aria-label="Reiniciar periodo"
                    onClick={resetCurrentPeriodClock}
                    className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 flex items-center justify-center"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Botones de Posesión más grandes y visibles en celular */}
                <div className="grid grid-cols-3 gap-1.5 w-full lg:w-auto bg-slate-950 p-1.5 rounded-xl border border-slate-800">
                  <button
                    type="button"
                    onClick={() => setPossessionOwner('local')}
                    style={
                      currentMatch.reloj.possessionOwner === 'local'
                        ? {
                            backgroundColor: localUniformColor,
                            color: localUniformText,
                          }
                        : undefined
                    }
                    className={`min-h-[48px] lg:min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-lg text-xs sm:text-sm lg:text-xs font-bold font-mono tabular-nums flex items-center justify-center gap-1.5 transition-colors border ${
                      currentMatch.reloj.possessionOwner === 'local'
                        ? 'border-white/40 shadow'
                        : 'border-transparent text-slate-200 hover:bg-slate-900'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-white/60 shrink-0"
                      style={{ backgroundColor: localUniformColor }}
                    />
                    <span>LOC {totPosLocal}%</span>
                  </button>
                  <button
                    type="button"
                    aria-label="Detener posesión"
                    onClick={() => setPossessionOwner('neutral')}
                    className={`min-h-[48px] lg:min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs sm:text-sm lg:text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                      currentMatch.reloj.possessionOwner === 'neutral'
                        ? 'bg-slate-700 text-white'
                        : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                    }`}
                  >
                    <Pause className="w-3.5 h-3.5 shrink-0" />
                    <span className="lg:hidden">Pausa</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPossessionOwner('visitante')}
                    style={
                      currentMatch.reloj.possessionOwner === 'visitante'
                        ? {
                            backgroundColor: visitUniformColor,
                            color: visitUniformText,
                          }
                        : undefined
                    }
                    className={`min-h-[48px] lg:min-h-[38px] px-2.5 sm:px-3 py-1.5 rounded-lg text-xs sm:text-sm lg:text-xs font-bold font-mono tabular-nums flex items-center justify-center gap-1.5 transition-colors border ${
                      currentMatch.reloj.possessionOwner === 'visitante'
                        ? 'border-white/40 shadow'
                        : 'border-transparent text-slate-200 hover:bg-slate-900'
                    }`}
                  >
                    <span>{totPosVisit}% VIS</span>
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-white/60 shrink-0"
                      style={{ backgroundColor: visitUniformColor }}
                    />
                  </button>
                </div>
              </div>
            </div>

            {/* Ajuste manual del cronómetro */}
            {clockEditOpen && (
              <form
                onSubmit={applyManualClockTime}
                className="bg-slate-950 border border-emerald-500/40 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2.5"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-bold text-emerald-400 mr-1">
                    Ajuste manual ({currentMatch.reloj.periodo}):
                  </span>
                  <button
                    type="button"
                    onClick={() => adjustClockSeconds(-60)}
                    className="h-9 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-mono font-bold text-slate-200"
                  >
                    -1m
                  </button>
                  <button
                    type="button"
                    onClick={() => adjustClockSeconds(-10)}
                    className="h-9 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-mono font-bold text-slate-200"
                  >
                    -10s
                  </button>
                  <button
                    type="button"
                    onClick={() => adjustClockSeconds(10)}
                    className="h-9 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-mono font-bold text-emerald-300"
                  >
                    +10s
                  </button>
                  <button
                    type="button"
                    onClick={() => adjustClockSeconds(60)}
                    className="h-9 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-mono font-bold text-emerald-300"
                  >
                    +1m
                  </button>
                </div>

                <div className="flex items-center gap-2 ml-auto">
                  <label className="flex items-center gap-1 text-xs text-slate-400">
                    <span>Min</span>
                    <input
                      type="number"
                      min={0}
                      max={166}
                      value={clockEditMinutes}
                      onChange={(e) => setClockEditMinutes(e.target.value)}
                      className="w-16 h-9 bg-slate-900 border border-slate-700 rounded-lg px-2 text-center font-mono font-bold text-xs text-white focus:border-emerald-500 focus:outline-none"
                    />
                  </label>
                  <span className="font-mono font-bold text-slate-400">:</span>
                  <label className="flex items-center gap-1 text-xs text-slate-400">
                    <span>Seg</span>
                    <input
                      type="number"
                      min={0}
                      max={59}
                      value={clockEditSeconds}
                      onChange={(e) => setClockEditSeconds(e.target.value)}
                      className="w-16 h-9 bg-slate-900 border border-slate-700 rounded-lg px-2 text-center font-mono font-bold text-xs text-white focus:border-emerald-500 focus:outline-none"
                    />
                  </label>
                  <button
                    type="submit"
                    className="h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Aplicar
                  </button>
                  <button
                    type="button"
                    aria-label="Cerrar ajuste de cronómetro"
                    onClick={() => setClockEditOpen(false)}
                    className="w-9 h-9 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-400 hover:text-white flex items-center justify-center"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </form>
            )}
          </section>
        )}

        {/* Tab 1: Datos y Marcador */}
        {currentMatch && activeTab === 'datos' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* Official Scoreboard Card */}
              <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-amber-400">Marcador Oficial</h2>
                  <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={currentMatch.autoCalcGoals}
                      onChange={(e) =>
                        updateCurrentMatch((m) => ({ ...m, autoCalcGoals: e.target.checked }))
                      }
                      className="rounded bg-slate-800 border-slate-600 text-emerald-500 focus:ring-0"
                    />
                    <span>Auto-calcular por 1T/2T</span>
                  </label>
                </div>

                <div className="grid grid-cols-3 items-center gap-2 text-center">
                  <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 space-y-2">
                    <div className="text-xs font-bold text-sky-400 flex items-center justify-center gap-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-white/60 inline-block"
                        style={{ backgroundColor: localUniformColor }}
                      />
                      <span>LOCAL</span>
                    </div>
                    <div className="text-xs text-slate-300 truncate">{currentMatch.local.nombre}</div>
                    <div className="flex items-center justify-center gap-1.5">
                      <button
                        type="button"
                        aria-label="Restar gol local"
                        onClick={() => adjustMainScore('local', -1)}
                        className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold"
                      >
                        -
                      </button>
                      <span className="font-mono text-2xl font-extrabold text-white w-8 tabular-nums">
                        {scoreLocal}
                      </span>
                      <button
                        type="button"
                        aria-label="Sumar gol local"
                        onClick={() => adjustMainScore('local', 1)}
                        style={{
                          backgroundColor: localUniformColor,
                          color: localUniformText,
                        }}
                        className="w-9 h-9 rounded-lg border border-white/25 hover:opacity-90 font-bold"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-col items-center justify-center gap-1">
                    <span className="text-xs font-bold text-slate-500">VS</span>
                    <span className="text-xs font-semibold text-emerald-400">
                      {currentMatch.categoria || 'ÚNICA'}
                    </span>
                  </div>

                  <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 space-y-2">
                    <div className="text-xs font-bold text-amber-400 flex items-center justify-center gap-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-white/60 inline-block"
                        style={{ backgroundColor: visitUniformColor }}
                      />
                      <span>VISITANTE</span>
                    </div>
                    <div className="text-xs text-slate-300 truncate">
                      {currentMatch.visitante.nombre}
                    </div>
                    <div className="flex items-center justify-center gap-1.5">
                      <button
                        type="button"
                        aria-label="Restar gol visitante"
                        onClick={() => adjustMainScore('visitante', -1)}
                        className="w-9 h-9 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold"
                      >
                        -
                      </button>
                      <span className="font-mono text-2xl font-extrabold text-white w-8 tabular-nums">
                        {scoreVisit}
                      </span>
                      <button
                        type="button"
                        aria-label="Sumar gol visitante"
                        onClick={() => adjustMainScore('visitante', 1)}
                        style={{
                          backgroundColor: visitUniformColor,
                          color: visitUniformText,
                        }}
                        className="w-9 h-9 rounded-lg border border-white/25 hover:opacity-90 font-bold"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Match Details Form */}
              <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
                <h2 className="text-sm font-bold text-emerald-400 border-b border-slate-800 pb-2">
                  Datos del Encuentro
                </h2>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1">Fecha</label>
                    <input
                      type="date"
                      value={currentMatch.fecha}
                      onChange={(e) =>
                        updateCurrentMatch((m) => ({ ...m, fecha: e.target.value }))
                      }
                      className="w-full h-10 bg-slate-950 border border-slate-700 rounded-xl px-3 text-xs text-white focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1">Hora</label>
                    <input
                      type="time"
                      value={currentMatch.hora}
                      onChange={(e) =>
                        updateCurrentMatch((m) => ({ ...m, hora: e.target.value }))
                      }
                      className="w-full h-10 bg-slate-950 border border-slate-700 rounded-xl px-3 text-xs text-white focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <label className="block text-xs font-medium text-slate-400 mb-1">Cancha</label>
                    <input
                      type="text"
                      value={currentMatch.cancha}
                      placeholder="Estadio / Cancha"
                      onChange={(e) =>
                        updateCurrentMatch((m) => ({ ...m, cancha: e.target.value }))
                      }
                      className="w-full h-10 bg-slate-950 border border-slate-700 rounded-xl px-3 text-xs text-white focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1">
                      Categoría
                    </label>
                    <input
                      type="text"
                      value={currentMatch.categoria}
                      placeholder="Mayores / Sub-20"
                      onChange={(e) =>
                        updateCurrentMatch((m) => ({ ...m, categoria: e.target.value }))
                      }
                      className="w-full h-10 bg-slate-950 border border-slate-700 rounded-xl px-3 text-xs text-white focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1">Torneo</label>
                    <input
                      type="text"
                      value={currentMatch.torneo}
                      onChange={(e) =>
                        updateCurrentMatch((m) => ({ ...m, torneo: e.target.value }))
                      }
                      className="w-full h-10 bg-slate-950 border border-slate-700 rounded-xl px-3 text-xs text-amber-300 font-semibold focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-400 mb-1">
                      Árbitro Central
                    </label>
                    <input
                      type="text"
                      value={currentMatch.arbitro}
                      placeholder="Nombre del árbitro"
                      onChange={(e) =>
                        updateCurrentMatch((m) => ({ ...m, arbitro: e.target.value }))
                      }
                      className="w-full h-10 bg-slate-950 border border-slate-700 rounded-xl px-3 text-xs text-white focus:border-emerald-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Observaciones */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2">
              <label className="block text-sm font-bold text-amber-400">
                Observaciones del Partido
              </label>
              <textarea
                rows={3}
                value={currentMatch.observaciones}
                placeholder="Novedades disciplinarias, estado del terreno, tiempo de reposición..."
                onChange={(e) =>
                  updateCurrentMatch((m) => ({ ...m, observaciones: e.target.value }))
                }
                className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-xs text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>

            {/* Firmas Digitales */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <h2 className="text-sm font-bold text-sky-400">Firmas Digitales</h2>
                <span className="text-xs text-slate-400">Traza con dedo o cursor</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <SignaturePad
                  label="Firma DT Local"
                  accentClass="text-sky-400"
                  value={currentMatch.firmas.dtLocal}
                  onChange={(dtLocal) =>
                    updateCurrentMatch((m) => ({
                      ...m,
                      firmas: { ...m.firmas, dtLocal },
                    }))
                  }
                />
                <SignaturePad
                  label="Firma DT Visitante"
                  accentClass="text-amber-400"
                  value={currentMatch.firmas.dtVisitante}
                  onChange={(dtVisitante) =>
                    updateCurrentMatch((m) => ({
                      ...m,
                      firmas: { ...m.firmas, dtVisitante },
                    }))
                  }
                />
                <SignaturePad
                  label="Firma Árbitro"
                  accentClass="text-emerald-400"
                  value={currentMatch.firmas.arbitro}
                  onChange={(arbitro) =>
                    updateCurrentMatch((m) => ({
                      ...m,
                      firmas: { ...m.firmas, arbitro },
                    }))
                  }
                />
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Local */}
        {currentMatch && activeTab === 'local' && (
          <TeamRosterTab
            key={`${currentMatch.id}-local`}
            side="local"
            team={currentMatch.local}
            mediaItems={mediaItems}
            teamSubs={currentMatch.cambiosEventos.filter((s) => s.team === 'local')}
            teamArrivals={currentMatch.llegadasEventos.filter((ev) => ev.team === 'local')}
            onChangeTeam={(local: TeamSheet) => updateCurrentMatch((m) => ({ ...m, local }))}
            onSaveMediaThumbnail={handleSaveMediaThumbnail}
            onDeleteMedia={handleDeleteMedia}
            onNotify={showToast}
          />
        )}

        {/* Tab 3: Visitante */}
        {currentMatch && activeTab === 'visitante' && (
          <TeamRosterTab
            key={`${currentMatch.id}-visitante`}
            side="visitante"
            team={currentMatch.visitante}
            mediaItems={mediaItems}
            teamSubs={currentMatch.cambiosEventos.filter((s) => s.team === 'visitante')}
            teamArrivals={currentMatch.llegadasEventos.filter((ev) => ev.team === 'visitante')}
            onChangeTeam={(visitante: TeamSheet) => updateCurrentMatch((m) => ({ ...m, visitante }))}
            onSaveMediaThumbnail={handleSaveMediaThumbnail}
            onDeleteMedia={handleDeleteMedia}
            onNotify={showToast}
          />
        )}

        {/* Tab 4: Estadísticas */}
        {currentMatch && activeTab === 'estadisticas' && (
          <StatsTab
            match={currentMatch}
            onAdjustStat={(key: StatKey, field, delta) =>
              updateCurrentMatch((m) => ({
                ...m,
                stats: {
                  ...m.stats,
                  [key]: {
                    ...m.stats[key],
                    [field]: Math.max(0, (m.stats[key][field] || 0) + delta),
                  },
                },
              }))
            }
            onUpdatePossessionSlider={(period, value) =>
              updateCurrentMatch((m) => ({
                ...m,
                posesion: {
                  ...m.posesion,
                  local1T: period === '1T' ? value : m.posesion.local1T,
                  local2T: period === '2T' ? value : m.posesion.local2T,
                },
              }))
            }
            onSetPossessionOwner={setPossessionOwner}
          />
        )}

        {/* Tab 5: Incidencias */}
        {currentMatch && activeTab === 'incidencias' && (
          <EventsTab
            match={currentMatch}
            onAddSub={(team, minuto, ventana, outIndex, inIndex, sale, entra) => {
              const currentTeamSubCount =
                currentMatch?.cambiosEventos.filter((s) => s.team === team).length ?? 0;
              if (currentTeamSubCount >= 5 && ventana !== 'VE') {
                showToast(
                  'Alerta: el equipo llegó a 5 cambios. Solo se permite otro cambio usando la ventana extra (VE).',
                  'warning'
                );
                return;
              }
              updateCurrentMatch((m) => {
                const targetTeam = m[team];
                const existingCount = m.cambiosEventos.filter((s) => s.team === team).length;
                if (existingCount >= 5 && ventana !== 'VE') {
                  return m;
                }
                const nextTitulares = targetTeam.titulares.map((p, idx) =>
                  idx === outIndex ? { ...p, camb: true } : p
                );
                const nextSuplentes = targetTeam.suplentes.map((p, idx) =>
                  idx === inIndex ? { ...p, camb: true } : p
                );
                const periodField = inferStatPeriodField(team, minuto, m.reloj.periodo);

                return {
                  ...m,
                  [team]: {
                    ...targetTeam,
                    titulares: nextTitulares,
                    suplentes: nextSuplentes,
                  },
                  stats: {
                    ...m.stats,
                    cambios: {
                      ...m.stats.cambios,
                      [periodField]: (m.stats.cambios[periodField] || 0) + 1,
                    },
                  },
                  cambiosEventos: [
                    ...m.cambiosEventos,
                    { id: `s_${Date.now()}`, team, minuto, ventana, sale, entra },
                  ],
                };
              });
              if (currentTeamSubCount + 1 === 5) {
                const teamName =
                  currentMatch?.[team].nombre || (team === 'local' ? 'Local' : 'Visitante');
                showToast(
                  `Alerta: ${teamName} llegó a 5 cambios. Solo se permitirá otro cambio en ventana extra (VE).`,
                  'warning'
                );
              } else {
                showToast(`Sustitución (${ventana}) registrada y aplicada al equipo.`, 'success');
              }
            }}
            onRemoveSub={(id) =>
              updateCurrentMatch((m) => {
                const removed = m.cambiosEventos.find((s) => s.id === id);
                if (!removed) return m;

                const side = removed.team;
                const remainingSubs = m.cambiosEventos.filter((s) => s.id !== id);
                const remainingTeamSubs = remainingSubs.filter((s) => s.team === side);

                const primaryField = inferStatPeriodField(side, removed.minuto, m.reloj.periodo);
                const fallbackField =
                  side === 'local'
                    ? primaryField === 'local1T'
                      ? 'local2T'
                      : 'local1T'
                    : primaryField === 'visit1T'
                      ? 'visit2T'
                      : 'visit1T';

                const nextCambiosStat = { ...m.stats.cambios };
                if (nextCambiosStat[primaryField] > 0) {
                  nextCambiosStat[primaryField] -= 1;
                } else if (nextCambiosStat[fallbackField] > 0) {
                  nextCambiosStat[fallbackField] -= 1;
                }

                const targetTeam = m[side];
                const nextTitulares = targetTeam.titulares.map((p) => {
                  const label = formatPlayerLabel(p);
                  if (label === removed.sale && !remainingTeamSubs.some((s) => s.sale === label)) {
                    return { ...p, camb: false };
                  }
                  return p;
                });
                const nextSuplentes = targetTeam.suplentes.map((p) => {
                  const label = formatPlayerLabel(p);
                  if (label === removed.entra && !remainingTeamSubs.some((s) => s.entra === label)) {
                    return { ...p, camb: false };
                  }
                  return p;
                });

                return {
                  ...m,
                  [side]: {
                    ...targetTeam,
                    titulares: nextTitulares,
                    suplentes: nextSuplentes,
                  },
                  stats: {
                    ...m.stats,
                    cambios: nextCambiosStat,
                  },
                  cambiosEventos: remainingSubs,
                };
              })
            }
            onAddArrival={(arrival) => {
              updateCurrentMatch((m) => {
                const eventId = `ll_${Date.now()}`;
                const side = arrival.team;
                const periodField = inferStatPeriodField(
                  side,
                  arrival.minuto,
                  m.reloj.periodo
                );
                const nextStats = { ...m.stats };
                let nextManualLocal = m.manualScoreLocal;
                let nextManualVisit = m.manualScoreVisit;

                for (const key of arrival.statKeys ?? []) {
                  nextStats[key] = {
                    ...nextStats[key],
                    [periodField]: (nextStats[key][periodField] || 0) + 1,
                  };
                  if (key === 'goles' && !m.autoCalcGoals) {
                    if (side === 'local') {
                      nextManualLocal += 1;
                    } else {
                      nextManualVisit += 1;
                    }
                  }
                }

                const targetTeam = m[side];
                let nextTeam = targetTeam;
                if (
                  arrival.jugador &&
                  (arrival.accion === 'Gol' ||
                    arrival.accion === 'Tarjeta Amarilla' ||
                    arrival.accion === 'Tarjeta Roja')
                ) {
                  let updatedPlayer = false;
                  const applyToPlayerList = (list: TeamSheet['titulares']) =>
                    list.map((p) => {
                      if (!updatedPlayer && formatPlayerLabel(p) === arrival.jugador) {
                        updatedPlayer = true;
                        if (arrival.accion === 'Gol') {
                          return { ...p, gol: Math.min(20, (p.gol || 0) + 1) };
                        }
                        if (arrival.accion === 'Tarjeta Amarilla') {
                          return { ...p, ta: true };
                        }
                        if (arrival.accion === 'Tarjeta Roja') {
                          return { ...p, tr: true };
                        }
                      }
                      return p;
                    });
                  nextTeam = {
                    ...targetTeam,
                    titulares: applyToPlayerList(targetTeam.titulares),
                    suplentes: applyToPlayerList(targetTeam.suplentes),
                  };
                }

                const nextGolesEventos =
                  arrival.accion === 'Gol'
                    ? [
                        ...m.golesEventos,
                        {
                          id: eventId,
                          team: side,
                          minuto: arrival.minuto,
                          jugador: arrival.jugador || 'Sin especificar',
                        },
                      ]
                    : m.golesEventos;

                return {
                  ...m,
                  manualScoreLocal: nextManualLocal,
                  manualScoreVisit: nextManualVisit,
                  [side]: nextTeam,
                  stats: nextStats,
                  golesEventos: nextGolesEventos,
                  llegadasEventos: [
                    ...m.llegadasEventos,
                    { id: eventId, ...arrival },
                  ],
                };
              });
              const teamLabel =
                currentMatch?.[arrival.team].nombre ||
                (arrival.team === 'local' ? 'Local' : 'Visitante');
              showToast(
                `${arrival.accion} registrada en Stats y ${teamLabel}.`,
                'success'
              );
            }}
            onRemoveArrival={(id) =>
              updateCurrentMatch((m) => {
                const removed = m.llegadasEventos.find((ev) => ev.id === id);
                if (!removed) return m;

                const side = removed.team;
                const remainingArrivals = m.llegadasEventos.filter((ev) => ev.id !== id);
                const primaryField = inferStatPeriodField(side, removed.minuto, m.reloj.periodo);
                const fallbackField =
                  side === 'local'
                    ? primaryField === 'local1T'
                      ? 'local2T'
                      : 'local1T'
                    : primaryField === 'visit1T'
                      ? 'visit2T'
                      : 'visit1T';

                const nextStats = { ...m.stats };
                let nextManualLocal = m.manualScoreLocal;
                let nextManualVisit = m.manualScoreVisit;

                for (const key of removed.statKeys ?? []) {
                  const pair = { ...nextStats[key] };
                  if (pair[primaryField] > 0) {
                    pair[primaryField] -= 1;
                  } else if (pair[fallbackField] > 0) {
                    pair[fallbackField] -= 1;
                  }
                  nextStats[key] = pair;

                  if (key === 'goles' && !m.autoCalcGoals) {
                    if (side === 'local') {
                      nextManualLocal = Math.max(0, nextManualLocal - 1);
                    } else {
                      nextManualVisit = Math.max(0, nextManualVisit - 1);
                    }
                  }
                }

                let nextGolesEventos = m.golesEventos;
                if (removed.accion === 'Gol') {
                  const exactIdx = m.golesEventos.findIndex((g) => g.id === removed.id);
                  if (exactIdx >= 0) {
                    nextGolesEventos = m.golesEventos.filter((_, idx) => idx !== exactIdx);
                  } else {
                    const expectedPlayer = removed.jugador || 'Sin especificar';
                    const fallbackIdx = m.golesEventos.findIndex(
                      (g) =>
                        g.team === side &&
                        g.minuto === removed.minuto &&
                        g.jugador === expectedPlayer
                    );
                    if (fallbackIdx >= 0) {
                      nextGolesEventos = m.golesEventos.filter((_, idx) => idx !== fallbackIdx);
                    }
                  }
                }

                const targetTeam = m[side];
                let nextTeam = targetTeam;
                if (
                  removed.jugador &&
                  (removed.accion === 'Gol' ||
                    removed.accion === 'Tarjeta Amarilla' ||
                    removed.accion === 'Tarjeta Roja')
                ) {
                  let revertedPlayer = false;
                  const hasRemainingAction = (accion: string) =>
                    remainingArrivals.some(
                      (ev) =>
                        ev.team === side &&
                        ev.jugador === removed.jugador &&
                        ev.accion === accion
                    );
                  const revertPlayerList = (list: TeamSheet['titulares']) =>
                    list.map((p) => {
                      if (!revertedPlayer && formatPlayerLabel(p) === removed.jugador) {
                        revertedPlayer = true;
                        if (removed.accion === 'Gol' && p.gol > 0) {
                          return { ...p, gol: p.gol - 1 };
                        }
                        if (
                          removed.accion === 'Tarjeta Amarilla' &&
                          !hasRemainingAction('Tarjeta Amarilla')
                        ) {
                          return { ...p, ta: false };
                        }
                        if (
                          removed.accion === 'Tarjeta Roja' &&
                          !hasRemainingAction('Tarjeta Roja')
                        ) {
                          return { ...p, tr: false };
                        }
                      }
                      return p;
                    });
                  nextTeam = {
                    ...targetTeam,
                    titulares: revertPlayerList(targetTeam.titulares),
                    suplentes: revertPlayerList(targetTeam.suplentes),
                  };
                }

                return {
                  ...m,
                  manualScoreLocal: nextManualLocal,
                  manualScoreVisit: nextManualVisit,
                  [side]: nextTeam,
                  stats: nextStats,
                  golesEventos: nextGolesEventos,
                  llegadasEventos: remainingArrivals,
                };
              })
            }
            onNotify={showToast}
          />
        )}

        {/* Tab 6: Definición por Penales */}
        {currentMatch && activeTab === 'penales' && (
          <PenaltiesTab
            match={currentMatch}
            onUpdatePenalties={(nextPenales) =>
              updateCurrentMatch((m) => ({
                ...m,
                penales: nextPenales,
              }))
            }
          />
        )}

        {/* Tab 7: Planilla Oficial */}
        {currentMatch && activeTab === 'planilla' && <OfficialSheetTab match={currentMatch} />}
      </main>

      {/* Mobile Bottom Tab Bar (64px height) */}
      <nav
        aria-label="Navegación móvil"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-16 bg-slate-950/95 backdrop-blur-md border-t border-slate-800 no-print"
      >
        <div className="h-full grid grid-cols-7">
          {navItems.map((item) => {
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`flex flex-col items-center justify-center gap-1 border-t-2 transition-colors px-0.5 ${
                  active
                    ? 'text-emerald-400 border-emerald-400 bg-slate-900/60'
                    : 'text-slate-400 border-transparent hover:text-slate-200'
                }`}
              >
                {item.icon}
                <span className="text-[9px] sm:text-[10px] leading-tight font-semibold truncate max-w-full">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
