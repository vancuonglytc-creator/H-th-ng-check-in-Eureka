import { useCallback, useEffect, useRef, useState } from 'react';
import { BarChart3, Eye, QrCode, RefreshCw, UserCheck } from 'lucide-react';
import {
  AdminPasswordGate,
  InvalidRouteView,
  RootGateView,
} from './components/AccessGates';
import { AdminDashboardView } from './components/AdminDashboardView';
import { ContestantPortalView } from './components/ContestantPortalView';
import { StaffScannerView } from './components/StaffScannerView';
import { DEFAULT_SYSTEM_CONFIG, SAMPLE_PARTICIPANTS } from './data/defaults';
import {
  ADMIN_SESSION_KEY,
  parseStrictHashLocation,
  ROUTE_PATHS,
  type ParsedStrictLocation,
} from './data/routes';
import {
  clearCheckInInSheet,
  fetchParticipantsFromSheet,
  loadCachedParticipants,
  loadLocalConfig,
  saveCachedParticipants,
  saveConfigToSheet,
  saveLocalConfig,
  submitCheckInToSheet,
} from './services/sheetApi';
import type {
  CheckInSessionConfig,
  ParticipantRecord,
  PortalRoute,
  ScanResultPayload,
  SystemConfig,
} from './types/eureka';
import {
  formatNowVN,
  getParticipantCheckinTime,
  playFeedbackTone,
} from './utils/helpers';

function readAdminSession(): boolean {
  try {
    return sessionStorage.getItem(ADMIN_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export default function App() {
  const [locationState, setLocationState] = useState<ParsedStrictLocation>(() =>
    parseStrictHashLocation()
  );
  const [isAdminAuthed, setIsAdminAuthed] = useState<boolean>(() => readAdminSession());
  const [config, setConfig] = useState<SystemConfig>(() =>
    loadLocalConfig(DEFAULT_SYSTEM_CONFIG)
  );
  const [participants, setParticipants] = useState<Record<string, ParticipantRecord>>(() =>
    loadCachedParticipants()
  );
  const [isDbLoaded, setIsDbLoaded] = useState<boolean>(
    () => Object.keys(loadCachedParticipants()).length > 0
  );
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [isDemoMode, setIsDemoMode] = useState<boolean>(false);
  const [isLegacyScript, setIsLegacyScript] = useState<boolean>(false);
  const [connectionError, setConnectionError] = useState<string>('');

  const participantsRef = useRef(participants);
  participantsRef.current = participants;

  const isDbLoadedRef = useRef(isDbLoaded);
  isDbLoadedRef.current = isDbLoaded;

  const pendingCheckinsRef = useRef<Map<string, { code: string; col: string; time: string }>>(
    new Map()
  );

  const configRef = useRef(config);
  configRef.current = config;

  const isDemoRef = useRef(isDemoMode);
  isDemoRef.current = isDemoMode;

  const isSyncInFlightRef = useRef(false);

  useEffect(() => {
    const onHashChange = () => {
      setLocationState(parseStrictHashLocation());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigateTo = (nextRoute: PortalRoute) => {
    window.location.hash = `#/${ROUTE_PATHS[nextRoute]}`;
    setLocationState({ kind: 'valid', route: nextRoute, initialCode: '' });
  };

  const handleAdminAuthenticated = () => {
    try {
      sessionStorage.setItem(ADMIN_SESSION_KEY, '1');
    } catch {
      // Ignore storage error
    }
    setIsAdminAuthed(true);
    if (locationState.kind !== 'valid' || locationState.route !== 'quan-tri') {
      navigateTo('quan-tri');
    }
  };

  const handleAdminLogout = () => {
    try {
      sessionStorage.removeItem(ADMIN_SESSION_KEY);
    } catch {
      // Ignore storage error
    }
    setIsAdminAuthed(false);
    window.location.hash = `#/${ROUTE_PATHS['quan-tri']}`;
    setLocationState({ kind: 'valid', route: 'quan-tri', initialCode: '' });
  };

  const isActiveDataRoute =
    locationState.kind === 'valid' &&
    (locationState.route === 'diem-danh' ||
      locationState.route === 'thi-sinh' ||
      locationState.route === 'lanh-dao' ||
      (locationState.route === 'quan-tri' && isAdminAuthed));

  const syncFromGoogleSheet = useCallback(
    async (options?: { silent?: boolean; forceLive?: boolean }) => {
      if (isDemoRef.current && !options?.forceLive) return;
      if (isSyncInFlightRef.current && options?.silent) return;
      isSyncInFlightRef.current = true;
      if (!options?.silent) setIsSyncing(true);

      try {
        const result = await fetchParticipantsFromSheet(configRef.current.apiUrl);

        if (result.ok) {
          const mergedRecords = { ...result.records };
          pendingCheckinsRef.current.forEach(({ code, col, time }) => {
            const rec = mergedRecords[code];
            if (rec && !rec.checkins[col]) {
              mergedRecords[code] = {
                ...rec,
                checkins: { ...rec.checkins, [col]: time },
                extra: { ...rec.extra, [col]: time },
              };
            }
          });
          setParticipants(mergedRecords);
          saveCachedParticipants(mergedRecords);
          setIsDbLoaded(true);
          setIsLegacyScript(result.isLegacyScript);
          setConnectionError('');
          setIsDemoMode(false);

          if (result.remoteConfig && typeof result.remoteConfig === 'object') {
            setConfig((prev) => {
              const merged: SystemConfig = {
                ...prev,
                ...result.remoteConfig,
                apiUrl: prev.apiUrl,
                staffExtraFields: result.remoteConfig?.staffExtraFields?.length
                  ? result.remoteConfig.staffExtraFields
                  : prev.staffExtraFields,
              };
              if (JSON.stringify(merged) === JSON.stringify(prev)) return prev;
              saveLocalConfig(merged);
              return merged;
            });
          }
        } else {
          setConnectionError(result.error || 'Không thể kết nối Google Sheet');
          if (Object.keys(participantsRef.current).length === 0) {
            setParticipants(SAMPLE_PARTICIPANTS);
            setIsDbLoaded(true);
            setIsDemoMode(true);
          }
        }
      } finally {
        isSyncInFlightRef.current = false;
        if (!options?.silent) setIsSyncing(false);
      }
    },
    []
  );

  const activeDataRouteType =
    locationState.kind === 'valid' && isActiveDataRoute ? locationState.route : null;

  useEffect(() => {
    if (!activeDataRouteType) return;
    void syncFromGoogleSheet({ silent: false });

    const intervalMs =
      activeDataRouteType === 'quan-tri' || activeDataRouteType === 'lanh-dao' ? 5000 : 10000;
    const interval = window.setInterval(() => {
      if (!isDemoRef.current && !document.hidden) {
        void syncFromGoogleSheet({ silent: true });
      }
    }, intervalMs);

    const onVisibilityChange = () => {
      if (!document.hidden && !isDemoRef.current) {
        void syncFromGoogleSheet({ silent: true });
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [activeDataRouteType, syncFromGoogleSheet]);

  const handleToggleDemoMode = (useDemo: boolean) => {
    if (useDemo) {
      setIsDemoMode(true);
      setParticipants(SAMPLE_PARTICIPANTS);
      setIsDbLoaded(true);
      setConnectionError('');
    } else {
      setIsDemoMode(false);
      isDemoRef.current = false;
      void syncFromGoogleSheet({ silent: false, forceLive: true });
    }
  };

  const handleUpdateConfig = async (next: SystemConfig, pushToRemote = false) => {
    setConfig(next);
    configRef.current = next;
    saveLocalConfig(next);
    if (pushToRemote && !isDemoRef.current && next.apiUrl) {
      await saveConfigToSheet(next.apiUrl, next);
    }
  };

  const updateParticipantCheckinLocal = (
    cardCode: string,
    columnName: string,
    value: string
  ) => {
    setParticipants((prev) => {
      const target = prev[cardCode];
      if (!target) return prev;
      const next = {
        ...prev,
        [cardCode]: {
          ...target,
          checkins: {
            ...target.checkins,
            [columnName]: value,
          },
          extra: {
            ...target.extra,
            [columnName]: value,
          },
        },
      };
      if (!isDemoRef.current) saveCachedParticipants(next);
      return next;
    });
  };

  const handlePerformCheckIn = async (
    rawCode: string,
    session: CheckInSessionConfig,
    onSyncComplete?: (updated: ScanResultPayload) => void
  ): Promise<ScanResultPayload> => {
    const code = String(rawCode || '').trim().toUpperCase();
    const nowStr = formatNowVN();
    const scanId = Date.now() + Math.random();
    const currentMap = participantsRef.current;

    if (!code) {
      return {
        status: 'ERROR',
        message: 'Mã thẻ không hợp lệ.',
        sessionColumn: session.columnName,
        sessionLabel: session.label,
        scannedAt: scanId,
      };
    }

    const existingPerson = currentMap[code];

    if (isDbLoadedRef.current) {
      if (!existingPerson) {
        playFeedbackTone('ERROR');
        return {
          status: 'NOT_FOUND',
          message: `Không tìm thấy mã số thẻ "${code}" trong danh sách thí sinh.`,
          sessionColumn: session.columnName,
          sessionLabel: session.label,
          scannedAt: scanId,
        };
      }

      const priorTime = getParticipantCheckinTime(existingPerson, session.columnName);
      if (priorTime !== '') {
        playFeedbackTone('WARN');
        return {
          status: 'ALREADY_CHECKED',
          message: `Cảnh báo: Đã điểm danh "${session.label}" trước đó!`,
          sessionColumn: session.columnName,
          sessionLabel: session.label,
          checkTime: priorTime,
          participant: existingPerson,
          syncState: isDemoRef.current ? 'offline' : 'synced',
          scannedAt: scanId,
        };
      }

      updateParticipantCheckinLocal(code, session.columnName, nowStr);
      playFeedbackTone('SUCCESS');

      const optimisticParticipant: ParticipantRecord = {
        ...existingPerson,
        checkins: { ...existingPerson.checkins, [session.columnName]: nowStr },
        extra: { ...existingPerson.extra, [session.columnName]: nowStr },
      };

      if (isDemoRef.current) {
        return {
          status: 'SUCCESS',
          message: 'Điểm danh thành công!',
          sessionColumn: session.columnName,
          sessionLabel: session.label,
          checkTime: nowStr,
          participant: optimisticParticipant,
          syncState: 'offline',
          scannedAt: scanId,
        };
      }

      const optimisticResult: ScanResultPayload = {
        status: 'SUCCESS',
        message: 'Điểm danh thành công!',
        sessionColumn: session.columnName,
        sessionLabel: session.label,
        checkTime: nowStr,
        participant: optimisticParticipant,
        syncState: 'saving',
        scannedAt: scanId,
      };

      // Sync to Google Sheet in the background without blocking the UI (0ms scan response)
      const pendingKey = `${code}::${session.columnName}`;
      pendingCheckinsRef.current.set(pendingKey, {
        code,
        col: session.columnName,
        time: nowStr,
      });

      void submitCheckInToSheet(
        configRef.current.apiUrl,
        code,
        session.columnName,
        nowStr
      ).then((remoteRes) => {
        pendingCheckinsRef.current.delete(pendingKey);

        if (remoteRes.status === 'ALREADY_CHECKED') {
          const authTime = remoteRes.checkTime || nowStr;
          updateParticipantCheckinLocal(code, session.columnName, authTime);
          playFeedbackTone('WARN');
          onSyncComplete?.({
            status: 'ALREADY_CHECKED',
            message: `Cảnh báo: Đã điểm danh "${session.label}" trước đó!`,
            sessionColumn: session.columnName,
            sessionLabel: session.label,
            checkTime: authTime,
            participant: remoteRes.participant || optimisticParticipant,
            syncState: 'synced',
            scannedAt: scanId,
          });
          return;
        }

        if (remoteRes.status === 'SUCCESS') {
          const confirmedTime = remoteRes.checkTime || nowStr;
          if (remoteRes.participant) {
            setParticipants((prev) => {
              const next = { ...prev, [code]: remoteRes.participant! };
              saveCachedParticipants(next);
              return next;
            });
          }
          onSyncComplete?.({
            status: 'SUCCESS',
            message: 'Điểm danh thành công!',
            sessionColumn: session.columnName,
            sessionLabel: session.label,
            checkTime: confirmedTime,
            participant: remoteRes.participant || optimisticParticipant,
            syncState: 'synced',
            scannedAt: scanId,
          });
          return;
        }

        onSyncComplete?.({
          status: 'SUCCESS',
          message: 'Đã ghi nhận tạm trên máy (lỗi đồng bộ Sheet)',
          sessionColumn: session.columnName,
          sessionLabel: session.label,
          checkTime: nowStr,
          participant: optimisticParticipant,
          syncState: 'error',
          scannedAt: scanId,
        });
      });

      return optimisticResult;
    }

    const remoteRes = await submitCheckInToSheet(
      configRef.current.apiUrl,
      code,
      session.columnName,
      nowStr
    );

    if (remoteRes.status === 'SUCCESS') {
      playFeedbackTone('SUCCESS');
      if (remoteRes.participant) {
        setParticipants((prev) => {
          const next = { ...prev, [code]: remoteRes.participant! };
          saveCachedParticipants(next);
          return next;
        });
      }
      return {
        status: 'SUCCESS',
        message: 'Điểm danh thành công!',
        sessionColumn: session.columnName,
        sessionLabel: session.label,
        checkTime: remoteRes.checkTime || nowStr,
        participant: remoteRes.participant,
        syncState: 'synced',
        scannedAt: scanId,
      };
    }

    if (remoteRes.status === 'ALREADY_CHECKED') {
      playFeedbackTone('WARN');
      return {
        status: 'ALREADY_CHECKED',
        message: `Cảnh báo: Đã điểm danh "${session.label}" trước đó!`,
        sessionColumn: session.columnName,
        sessionLabel: session.label,
        checkTime: remoteRes.checkTime,
        participant: remoteRes.participant,
        syncState: 'synced',
        scannedAt: scanId,
      };
    }

    playFeedbackTone('ERROR');
    return {
      status: 'NOT_FOUND',
      message: remoteRes.message || `Không tìm thấy mã thẻ "${code}".`,
      sessionColumn: session.columnName,
      sessionLabel: session.label,
      scannedAt: scanId,
    };
  };

  const handleManualToggleCheckIn = async (
    cardCode: string,
    columnName: string,
    shouldCheckIn: boolean
  ) => {
    const ts = shouldCheckIn ? formatNowVN() : '';
    updateParticipantCheckinLocal(cardCode, columnName, ts);

    if (!isDemoRef.current && configRef.current.apiUrl) {
      if (shouldCheckIn) {
        await submitCheckInToSheet(configRef.current.apiUrl, cardCode, columnName, ts);
      } else {
        await clearCheckInInSheet(configRef.current.apiUrl, cardCode, columnName);
      }
    }
  };

  const showAdminSwitcher = isAdminAuthed && locationState.kind === 'valid';
  const activeRoute = locationState.kind === 'valid' ? locationState.route : null;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <span className="text-base sm:text-lg font-bold tracking-tight text-[#0B3D78] whitespace-nowrap shrink-0 select-none">
            Euréka 28 · 2026
          </span>

          {/* Zone 2: Navigation ONLY visible when authenticated as Admin */}
          {showAdminSwitcher && (
            <nav
              aria-label="Chuyển đổi phân hệ quản trị"
              className="hidden sm:flex items-center gap-6 h-full text-sm font-medium"
            >
              {(
                [
                  { id: 'diem-danh', label: 'Điểm danh' },
                  { id: 'thi-sinh', label: 'Thí sinh' },
                  { id: 'lanh-dao', label: 'Lãnh đạo' },
                  { id: 'quan-tri', label: 'Quản trị' },
                ] as const
              ).map((navItem) => {
                const isActive = activeRoute === navItem.id;
                return (
                  <button
                    key={navItem.id}
                    type="button"
                    onClick={() => navigateTo(navItem.id)}
                    className={`h-full inline-flex items-center border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'border-[#0B3D78] text-[#0B3D78] font-semibold'
                        : 'border-transparent text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {navItem.label}
                  </button>
                );
              })}
            </nav>
          )}

          {/* Zone 3: Single Primary Action (only on active authorized routes) */}
          <div className="flex items-center shrink-0">
            {isActiveDataRoute && (
              <button
                type="button"
                onClick={() => void syncFromGoogleSheet({ silent: false, forceLive: true })}
                disabled={isSyncing}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#0B3D78] hover:bg-[#082D5A] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
                {isSyncing ? 'Đang đồng bộ' : 'Đồng bộ'}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Viewport */}
      <main className={`flex-1 ${showAdminSwitcher ? 'pb-16 sm:pb-6' : 'pb-6'}`}>
        {locationState.kind === 'root' && (
          <RootGateView onAdminAuthenticated={handleAdminAuthenticated} />
        )}

        {locationState.kind === 'invalid' && <InvalidRouteView />}

        {locationState.kind === 'valid' && locationState.route === 'diem-danh' && (
          <StaffScannerView
            config={config}
            participants={participants}
            isDbLoaded={isDbLoaded}
            isDemoMode={isDemoMode}
            onPerformCheckIn={handlePerformCheckIn}
          />
        )}

        {locationState.kind === 'valid' && locationState.route === 'thi-sinh' && (
          <ContestantPortalView
            config={config}
            participants={participants}
            isSyncing={isSyncing}
            isDemoMode={isDemoMode}
            initialCode={locationState.initialCode}
            onRefreshData={() => syncFromGoogleSheet({ silent: false, forceLive: !isDemoMode })}
          />
        )}

        {locationState.kind === 'valid' && locationState.route === 'lanh-dao' && (
          <AdminDashboardView
            config={config}
            participants={participants}
            isSyncing={isSyncing}
            isDemoMode={isDemoMode}
            isLegacyScript={isLegacyScript}
            connectionError={connectionError}
            onUpdateConfig={handleUpdateConfig}
            onToggleDemoMode={handleToggleDemoMode}
            onRefreshData={() => syncFromGoogleSheet({ silent: false, forceLive: true })}
            onManualToggleCheckIn={handleManualToggleCheckIn}
            readOnly
          />
        )}

        {locationState.kind === 'valid' &&
          locationState.route === 'quan-tri' &&
          (!isAdminAuthed ? (
            <AdminPasswordGate onSuccess={handleAdminAuthenticated} />
          ) : (
            <AdminDashboardView
              config={config}
              participants={participants}
              isSyncing={isSyncing}
              isDemoMode={isDemoMode}
              isLegacyScript={isLegacyScript}
              connectionError={connectionError}
              onUpdateConfig={handleUpdateConfig}
              onToggleDemoMode={handleToggleDemoMode}
              onRefreshData={() => syncFromGoogleSheet({ silent: false, forceLive: true })}
              onManualToggleCheckIn={handleManualToggleCheckIn}
              onAdminLogout={handleAdminLogout}
            />
          ))}
      </main>

      {/* Mobile Bottom Nav ONLY visible when authenticated as Admin */}
      {showAdminSwitcher && (
        <nav
          aria-label="Điều hướng di động quản trị"
          className="sm:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-4"
        >
          {(
            [
              { id: 'diem-danh', label: 'Điểm danh', Icon: QrCode },
              { id: 'thi-sinh', label: 'Thí sinh', Icon: UserCheck },
              { id: 'lanh-dao', label: 'Lãnh đạo', Icon: Eye },
              { id: 'quan-tri', label: 'Quản trị', Icon: BarChart3 },
            ] as const
          ).map(({ id, label, Icon }) => {
            const isActive = activeRoute === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => navigateTo(id)}
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                  isActive ? 'text-[#0B3D78]' : 'text-slate-500'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
}
