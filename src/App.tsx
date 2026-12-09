import { useCallback, useEffect, useRef, useState } from 'react';
import { BarChart3, QrCode, RefreshCw, UserCheck } from 'lucide-react';
import { AdminDashboardView } from './components/AdminDashboardView';
import { ContestantPortalView } from './components/ContestantPortalView';
import { StaffScannerView } from './components/StaffScannerView';
import { DEFAULT_SYSTEM_CONFIG, SAMPLE_PARTICIPANTS } from './data/defaults';
import {
  clearCheckInInSheet,
  fetchParticipantsFromSheet,
  loadLocalConfig,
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

interface ParsedLocation {
  route: PortalRoute;
  isKiosk: boolean;
  initialCode: string;
}

function parseHashLocation(): ParsedLocation {
  const hash = window.location.hash || '';
  const searchParams = new URLSearchParams(window.location.search);

  // Split hash into path and hash-query (e.g. "#/thi-sinh?kiosk=1&code=E28001")
  const cleanedHash = hash.replace(/^#\/?/, '');
  const [hashPath, hashQuery] = cleanedHash.split('?');
  const hashParams = new URLSearchParams(hashQuery || '');

  const modeParam = (
    hashPath ||
    hashParams.get('mode') ||
    searchParams.get('mode') ||
    'diem-danh'
  ).toLowerCase();

  let route: PortalRoute = 'diem-danh';
  if (modeParam === 'thi-sinh' || modeParam === 'contestant') {
    route = 'thi-sinh';
  } else if (modeParam === 'quan-tri' || modeParam === 'admin') {
    route = 'quan-tri';
  }

  const isKiosk =
    hashParams.get('kiosk') === '1' ||
    searchParams.get('kiosk') === '1';

  const initialCode =
    hashParams.get('code') || searchParams.get('code') || '';

  return { route, isKiosk, initialCode };
}

export default function App() {
  const [locationState, setLocationState] = useState<ParsedLocation>(() =>
    parseHashLocation()
  );
  const [config, setConfig] = useState<SystemConfig>(() =>
    loadLocalConfig(DEFAULT_SYSTEM_CONFIG)
  );
  const [participants, setParticipants] = useState<Record<string, ParticipantRecord>>({});
  const [isDbLoaded, setIsDbLoaded] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [isDemoMode, setIsDemoMode] = useState<boolean>(false);
  const [isLegacyScript, setIsLegacyScript] = useState<boolean>(false);
  const [connectionError, setConnectionError] = useState<string>('');

  const participantsRef = useRef(participants);
  participantsRef.current = participants;

  const configRef = useRef(config);
  configRef.current = config;

  const isDemoRef = useRef(isDemoMode);
  isDemoRef.current = isDemoMode;

  useEffect(() => {
    const onHashChange = () => {
      setLocationState(parseHashLocation());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigateTo = (nextRoute: PortalRoute) => {
    window.location.hash = `#/${nextRoute}`;
    setLocationState((prev) => ({ ...prev, route: nextRoute, isKiosk: false }));
  };

  const syncFromGoogleSheet = useCallback(
    async (options?: { silent?: boolean; forceLive?: boolean }) => {
      if (isDemoRef.current && !options?.forceLive) return;
      if (!options?.silent) setIsSyncing(true);

      const result = await fetchParticipantsFromSheet(configRef.current.apiUrl);

      if (result.ok) {
        setParticipants(result.records);
        setIsDbLoaded(true);
        setIsLegacyScript(result.isLegacyScript);
        setConnectionError('');
        setIsDemoMode(false);

        // Apply remote admin config if returned by upgraded Code.gs
        if (result.remoteConfig && typeof result.remoteConfig === 'object') {
          setConfig((prev) => {
            const merged: SystemConfig = {
              ...prev,
              ...result.remoteConfig,
              apiUrl: prev.apiUrl,
            };
            saveLocalConfig(merged);
            return merged;
          });
        }
      } else {
        setConnectionError(result.error || 'Không thể kết nối Google Sheet');
        // On initial boot with empty state, offer seamless demo fallback so all features work immediately
        if (Object.keys(participantsRef.current).length === 0) {
          setParticipants(SAMPLE_PARTICIPANTS);
          setIsDbLoaded(true);
          setIsDemoMode(true);
        }
      }

      if (!options?.silent) setIsSyncing(false);
    },
    []
  );

  useEffect(() => {
    void syncFromGoogleSheet({ silent: false });
    const interval = window.setInterval(() => {
      if (!isDemoRef.current) {
        void syncFromGoogleSheet({ silent: true });
      }
    }, 30000);
    return () => window.clearInterval(interval);
  }, [syncFromGoogleSheet]);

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
      return {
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
    });
  };

  const handlePerformCheckIn = async (
    rawCode: string,
    session: CheckInSessionConfig
  ): Promise<ScanResultPayload> => {
    const code = String(rawCode || '').trim().toUpperCase();
    const nowStr = formatNowVN();
    const currentMap = participantsRef.current;

    if (!code) {
      return {
        status: 'ERROR',
        message: 'Mã thẻ không hợp lệ.',
        sessionColumn: session.columnName,
        sessionLabel: session.label,
        scannedAt: Date.now(),
      };
    }

    const existingPerson = currentMap[code];

    // Fast path with loaded RAM database
    if (isDbLoaded) {
      if (!existingPerson) {
        playFeedbackTone('ERROR');
        return {
          status: 'NOT_FOUND',
          message: `Không tìm thấy mã số thẻ "${code}" trong danh sách thí sinh.`,
          sessionColumn: session.columnName,
          sessionLabel: session.label,
          scannedAt: Date.now(),
        };
      }

      const priorTime = getParticipantCheckinTime(existingPerson, session.columnName);
      if (priorTime !== '') {
        playFeedbackTone('WARN');
        return {
          status: 'ALREADY_CHECKED',
          message: `Cảnh báo: Thí sinh đã điểm danh mục "${session.label}" trước đó!`,
          sessionColumn: session.columnName,
          sessionLabel: session.label,
          checkTime: priorTime,
          participant: existingPerson,
          syncState: isDemoRef.current ? 'offline' : 'synced',
          scannedAt: Date.now(),
        };
      }

      // Optimistically mark checked-in immediately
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
          scannedAt: Date.now(),
        };
      }

      // Sync to Google Sheet in background / await authoritative response
      const remoteRes = await submitCheckInToSheet(
        configRef.current.apiUrl,
        code,
        session.columnName,
        nowStr
      );

      if (remoteRes.status === 'ALREADY_CHECKED') {
        const authTime = remoteRes.checkTime || nowStr;
        updateParticipantCheckinLocal(code, session.columnName, authTime);
        playFeedbackTone('WARN');
        return {
          status: 'ALREADY_CHECKED',
          message: `Cảnh báo: Thí sinh đã điểm danh mục "${session.label}" trước đó!`,
          sessionColumn: session.columnName,
          sessionLabel: session.label,
          checkTime: authTime,
          participant: remoteRes.participant || optimisticParticipant,
          syncState: 'synced',
          scannedAt: Date.now(),
        };
      }

      if (remoteRes.status === 'SUCCESS') {
        const confirmedTime = remoteRes.checkTime || nowStr;
        if (remoteRes.participant) {
          setParticipants((prev) => ({
            ...prev,
            [code]: remoteRes.participant!,
          }));
        }
        return {
          status: 'SUCCESS',
          message: 'Điểm danh thành công!',
          sessionColumn: session.columnName,
          sessionLabel: session.label,
          checkTime: confirmedTime,
          participant: remoteRes.participant || optimisticParticipant,
          syncState: 'synced',
          scannedAt: Date.now(),
        };
      }

      return {
        status: 'SUCCESS',
        message: 'Đã ghi nhận tạm trên máy (lỗi đồng bộ Google Sheet)',
        sessionColumn: session.columnName,
        sessionLabel: session.label,
        checkTime: nowStr,
        participant: optimisticParticipant,
        syncState: 'error',
        scannedAt: Date.now(),
      };
    }

    // Online-only fallback if RAM list hasn't finished loading yet
    const remoteRes = await submitCheckInToSheet(
      configRef.current.apiUrl,
      code,
      session.columnName,
      nowStr
    );

    if (remoteRes.status === 'SUCCESS') {
      playFeedbackTone('SUCCESS');
      if (remoteRes.participant) {
        setParticipants((prev) => ({ ...prev, [code]: remoteRes.participant! }));
      }
      return {
        status: 'SUCCESS',
        message: 'Điểm danh thành công!',
        sessionColumn: session.columnName,
        sessionLabel: session.label,
        checkTime: remoteRes.checkTime || nowStr,
        participant: remoteRes.participant,
        syncState: 'synced',
        scannedAt: Date.now(),
      };
    }

    if (remoteRes.status === 'ALREADY_CHECKED') {
      playFeedbackTone('WARN');
      return {
        status: 'ALREADY_CHECKED',
        message: `Cảnh báo: Thí sinh đã điểm danh mục "${session.label}" trước đó!`,
        sessionColumn: session.columnName,
        sessionLabel: session.label,
        checkTime: remoteRes.checkTime,
        participant: remoteRes.participant,
        syncState: 'synced',
        scannedAt: Date.now(),
      };
    }

    playFeedbackTone('ERROR');
    return {
      status: 'NOT_FOUND',
      message: remoteRes.message || `Không tìm thấy mã thẻ "${code}".`,
      sessionColumn: session.columnName,
      sessionLabel: session.label,
      scannedAt: Date.now(),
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

  const { route, isKiosk, initialCode } = locationState;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#/diem-danh"
            onClick={(e) => {
              if (!isKiosk) {
                e.preventDefault();
                navigateTo('diem-danh');
              }
            }}
            className="text-base sm:text-lg font-bold tracking-tight text-[#0B3D78] whitespace-nowrap shrink-0"
          >
            Euréka 28 · 2026
          </a>

          {/* Zone 2: Clean Single-Line Navigation Links (hidden in dedicated kiosk links) */}
          {!isKiosk && (
            <nav
              aria-label="Chuyển đổi phân hệ"
              className="hidden sm:flex items-center gap-6 h-full text-sm font-medium"
            >
              {(
                [
                  { id: 'diem-danh', label: 'Điểm danh' },
                  { id: 'thi-sinh', label: 'Thí sinh' },
                  { id: 'quan-tri', label: 'Quản trị' },
                ] as const
              ).map((navItem) => {
                const isActive = route === navItem.id;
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

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => void syncFromGoogleSheet({ silent: false, forceLive: true })}
              disabled={isSyncing}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#0B3D78] hover:bg-[#082D5A] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? 'Đang đồng bộ' : 'Đồng bộ'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Viewport */}
      <main className={`flex-1 ${!isKiosk ? 'pb-16 sm:pb-6' : 'pb-6'}`}>
        {route === 'diem-danh' && (
          <StaffScannerView
            config={config}
            participants={participants}
            isDbLoaded={isDbLoaded}
            isDemoMode={isDemoMode}
            onPerformCheckIn={handlePerformCheckIn}
          />
        )}

        {route === 'thi-sinh' && (
          <ContestantPortalView
            config={config}
            participants={participants}
            isSyncing={isSyncing}
            isDemoMode={isDemoMode}
            initialCode={initialCode}
            onRefreshData={() => syncFromGoogleSheet({ silent: false, forceLive: !isDemoMode })}
          />
        )}

        {route === 'quan-tri' && (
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
          />
        )}
      </main>

      {/* Mobile Bottom Tab Bar (Thumb-Zone Navigation, hidden in kiosk mode) */}
      {!isKiosk && (
        <nav
          aria-label="Điều hướng di động"
          className="sm:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-3"
        >
          {(
            [
              { id: 'diem-danh', label: 'Điểm danh', Icon: QrCode },
              { id: 'thi-sinh', label: 'Thí sinh', Icon: UserCheck },
              { id: 'quan-tri', label: 'Quản trị', Icon: BarChart3 },
            ] as const
          ).map(({ id, label, Icon }) => {
            const isActive = route === id;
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
