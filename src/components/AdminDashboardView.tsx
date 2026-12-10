import React, { useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Database,
  Download,
  ExternalLink,
  Link2,
  LogOut,
  Plus,
  RotateCcw,
  Save,
  Search,
  Settings2,
  BarChart3,
  Trash2,
} from 'lucide-react';
import { APPS_SCRIPT_CODE } from '../data/appsScriptTemplate';
import { ALL_SHEET_COLUMNS, DEFAULT_SYSTEM_CONFIG } from '../data/defaults';
import { buildStandaloneGithubHtml } from '../data/githubStandaloneHtml';
import { ROUTE_PATHS } from '../data/routes';
import type {
  CheckInSessionConfig,
  ContestantDisplayFieldConfig,
  ParticipantRecord,
  SystemConfig,
} from '../types/eureka';
import {
  exportToCsv,
  getParticipantCheckinTime,
  getSessionEligibilityDescription,
  isHcmRegion,
  isParticipantEligibleForSession,
  normalizeFieldKey,
  normalizeText,
} from '../utils/helpers';

interface AdminDashboardViewProps {
  config: SystemConfig;
  participants: Record<string, ParticipantRecord>;
  isSyncing: boolean;
  isDemoMode: boolean;
  isLegacyScript: boolean;
  connectionError: string;
  onUpdateConfig: (next: SystemConfig, pushToRemote?: boolean) => Promise<void>;
  onToggleDemoMode: (useDemo: boolean) => void;
  onRefreshData: () => Promise<void>;
  onManualToggleCheckIn: (
    cardCode: string,
    columnName: string,
    shouldCheckIn: boolean
  ) => Promise<void>;
  onAdminLogout?: () => void;
  readOnly?: boolean;
}

type AdminTab = 'stats' | 'config' | 'deploy';

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  config,
  participants,
  isSyncing,
  isDemoMode,
  isLegacyScript,
  connectionError,
  onUpdateConfig,
  onToggleDemoMode,
  onRefreshData,
  onManualToggleCheckIn,
  onAdminLogout,
  readOnly = false,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('stats');
  const effectiveTab: AdminTab = readOnly ? 'stats' : activeTab;

  // --- STATS TAB STATE ---
  const [selectedSessionCol, setSelectedSessionCol] = useState<string>(
    config.sessions[0]?.columnName || 'Check thẻ'
  );
  const [statusFilter, setStatusFilter] = useState<'all' | 'checked' | 'unchecked'>('unchecked');
  const [regionFilter, setRegionFilter] = useState<'all' | 'tinh' | 'hcm'>('all');
  const [fieldFilter, setFieldFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // --- CONFIG TAB STATE ---
  const [draftConfig, setDraftConfig] = useState<SystemConfig>(config);
  const [newSessionCol, setNewSessionCol] = useState<string>('');
  const [newSessionLabel, setNewSessionLabel] = useState<string>('');
  const [newSessionGroup, setNewSessionGroup] = useState<string>('Mục bổ sung');
  const [newExtraCol, setNewExtraCol] = useState<string>('Phòng khách sạn');
  const [newExtraLabel, setNewExtraLabel] = useState<string>('');
  const [newExtraEmpty, setNewExtraEmpty] = useState<string>('Chưa cập nhật');
  const [newStaffExtraCol, setNewStaffExtraCol] = useState<string>('Phòng khách sạn');
  const [newStaffExtraLabel, setNewStaffExtraLabel] = useState<string>('');
  const [newStaffExtraEmpty, setNewStaffExtraEmpty] = useState<string>('Chưa cập nhật');
  const [configSavedNotice, setConfigSavedNotice] = useState<string>('');

  // --- DEPLOY TAB STATE ---
  const [apiUrlDraft, setApiUrlDraft] = useState<string>(config.apiUrl);
  const [copiedKey, setCopiedKey] = useState<string>('');

  const participantList = useMemo(() => Object.values(participants), [participants]);

  const uniqueFields = useMemo(() => {
    const fieldMap = new Map<string, string>();
    const countUpper = (s: string) =>
      Array.from(s).filter((ch) => ch !== ch.toLocaleLowerCase('vi')).length;

    participantList.forEach((p) => {
      const cleaned = String(p.field || '')
        .replace(/\s+/g, ' ')
        .trim();
      if (!cleaned) return;
      const key = normalizeFieldKey(cleaned);
      const existing = fieldMap.get(key);
      if (!existing) {
        fieldMap.set(key, cleaned);
      } else {
        // Prefer properly capitalized Vietnamese label (e.g. "Sinh học" over "sinh học")
        const curUpper = countUpper(cleaned);
        const prevUpper = countUpper(existing);
        const curAllUpper = cleaned === cleaned.toLocaleUpperCase('vi');
        const prevAllUpper = existing === existing.toLocaleUpperCase('vi');
        if ((!curAllUpper && prevAllUpper) || (!curAllUpper && curUpper > prevUpper)) {
          fieldMap.set(key, cleaned);
        }
      }
    });

    return Array.from(fieldMap.entries())
      .map(([key, label]) => ({ key, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'vi'));
  }, [participantList]);

  const regionCounts = useMemo(() => {
    let hcm = 0;
    let tinh = 0;
    participantList.forEach((p) => {
      if (isHcmRegion(p.region)) hcm += 1;
      else tinh += 1;
    });
    return { hcm, tinh };
  }, [participantList]);

  const sessionSummaries = useMemo(() => {
    return config.sessions.map((session) => {
      let eligibleTotal = 0;
      let checked = 0;
      participantList.forEach((p) => {
        if (!isParticipantEligibleForSession(p, session.columnName)) return;
        eligibleTotal += 1;
        if (getParticipantCheckinTime(p, session.columnName) !== '') {
          checked += 1;
        }
      });
      return {
        ...session,
        eligibleTotal,
        checked,
        unchecked: Math.max(0, eligibleTotal - checked),
        pct: eligibleTotal > 0 ? Math.round((checked / eligibleTotal) * 100) : 0,
        eligibilityRule: getSessionEligibilityDescription(session.columnName),
      };
    });
  }, [config.sessions, participantList]);

  const selectedSessionSummary = useMemo(
    () =>
      sessionSummaries.find((s) => s.columnName === selectedSessionCol) ||
      sessionSummaries[0],
    [sessionSummaries, selectedSessionCol]
  );

  const filteredRows = useMemo(() => {
    const q = normalizeText(searchQuery);
    return participantList.filter((p) => {
      if (!isParticipantEligibleForSession(p, selectedSessionCol)) return false;

      const ts = getParticipantCheckinTime(p, selectedSessionCol);
      if (statusFilter === 'checked' && !ts) return false;
      if (statusFilter === 'unchecked' && ts) return false;

      const isHCM = isHcmRegion(p.region);
      if (regionFilter === 'hcm' && !isHCM) return false;
      if (regionFilter === 'tinh' && isHCM) return false;

      if (fieldFilter !== 'all' && normalizeFieldKey(p.field) !== fieldFilter) return false;

      if (q) {
        const haystack = normalizeText(
          `${p.cardCode} ${p.name} ${p.unit} ${p.field} ${p.topics.join(' ')} ${p.phone || ''}`
        );
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [participantList, selectedSessionCol, statusFilter, regionFilter, fieldFilter, searchQuery]);

  const handleExport = (mode: 'all' | 'checked' | 'unchecked') => {
    const rowsToExport = participantList.filter((p) => {
      if (!isParticipantEligibleForSession(p, selectedSessionCol)) return false;

      const ts = getParticipantCheckinTime(p, selectedSessionCol);
      const isHCM = isHcmRegion(p.region);
      if (regionFilter === 'hcm' && !isHCM) return false;
      if (regionFilter === 'tinh' && isHCM) return false;
      if (fieldFilter !== 'all' && normalizeFieldKey(p.field) !== fieldFilter) return false;

      if (mode === 'checked') return ts !== '';
      if (mode === 'unchecked') return ts === '';
      return true;
    });

    const headers = [
      'Mã số thẻ',
      'Họ và tên',
      'Đơn vị',
      'Vai trò',
      'Lĩnh vực chính',
      'Đề tài',
      'Khu vực',
      'Số điện thoại',
      'Phòng thi',
      'Xe di chuyển',
      `Trạng thái (${selectedSessionCol})`,
      'Thời gian điểm danh',
    ];

    const dataRows = rowsToExport.map((p) => {
      const ts = getParticipantCheckinTime(p, selectedSessionCol);
      return [
        p.cardCode,
        p.name,
        p.unit,
        p.role,
        p.field,
        p.topics.join(' | '),
        p.region || '',
        p.phone || '',
        p.examRoom || '',
        p.bus || 'Tự túc di chuyển',
        ts ? 'Đã điểm danh' : 'Chưa điểm danh',
        ts || '',
      ];
    });

    const safeCol = normalizeText(selectedSessionCol).replace(/[^a-z0-9]+/g, '-');
    const suffix =
      mode === 'checked' ? 'da-diem-danh' : mode === 'unchecked' ? 'chua-diem-danh' : 'toan-bo';
    exportToCsv(`eureka28_${safeCol}_${suffix}.csv`, headers, dataRows);
  };

  // --- CONFIG HANDLERS ---
  const handleSaveDraftConfig = async () => {
    await onUpdateConfig(draftConfig, true);
    setConfigSavedNotice('Đã lưu cấu hình hệ thống thành công.');
    window.setTimeout(() => setConfigSavedNotice(''), 3500);
  };

  const handleResetDefaultConfig = async () => {
    const resetCfg: SystemConfig = {
      ...DEFAULT_SYSTEM_CONFIG,
      apiUrl: draftConfig.apiUrl,
    };
    setDraftConfig(resetCfg);
    await onUpdateConfig(resetCfg, true);
    setConfigSavedNotice('Đã khôi phục cấu hình mặc định của VCK Euréka 28.');
    window.setTimeout(() => setConfigSavedNotice(''), 3500);
  };

  const handleToggleSession = (id: string) => {
    setDraftConfig((prev) => ({
      ...prev,
      sessions: prev.sessions.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s)),
    }));
  };

  const handleRenameSession = (id: string, label: string) => {
    setDraftConfig((prev) => ({
      ...prev,
      sessions: prev.sessions.map((s) => (s.id === id ? { ...s, label } : s)),
    }));
  };

  const handleAddSession = () => {
    const col = newSessionCol.trim();
    if (!col) return;
    const label = newSessionLabel.trim() || col;
    const newItem: CheckInSessionConfig = {
      id: `custom-${Date.now()}`,
      columnName: col,
      label,
      group: newSessionGroup.trim() || 'Mục bổ sung',
      enabled: true,
    };
    setDraftConfig((prev) => ({
      ...prev,
      sessions: [...prev.sessions, newItem],
    }));
    setNewSessionCol('');
    setNewSessionLabel('');
  };

  const handleRemoveSession = (id: string) => {
    setDraftConfig((prev) => ({
      ...prev,
      sessions: prev.sessions.filter((s) => s.id !== id),
    }));
  };

  const handleToggleExtraField = (id: string) => {
    setDraftConfig((prev) => ({
      ...prev,
      contestantExtraFields: prev.contestantExtraFields.map((f) =>
        f.id === id ? { ...f, enabled: !f.enabled } : f
      ),
    }));
  };

  const handleUpdateExtraField = (
    id: string,
    patch: Partial<ContestantDisplayFieldConfig>
  ) => {
    setDraftConfig((prev) => ({
      ...prev,
      contestantExtraFields: prev.contestantExtraFields.map((f) =>
        f.id === id ? { ...f, ...patch } : f
      ),
    }));
  };

  const handleAddExtraField = () => {
    const col = newExtraCol.trim();
    if (!col) return;
    const item: ContestantDisplayFieldConfig = {
      id: `extra-${Date.now()}`,
      columnName: col,
      label: newExtraLabel.trim() || col,
      emptyText: newExtraEmpty.trim(),
      enabled: true,
    };
    setDraftConfig((prev) => ({
      ...prev,
      contestantExtraFields: [...prev.contestantExtraFields, item],
    }));
    setNewExtraLabel('');
  };

  const handleRemoveExtraField = (id: string) => {
    setDraftConfig((prev) => ({
      ...prev,
      contestantExtraFields: prev.contestantExtraFields.filter((f) => f.id !== id),
    }));
  };

  const handleToggleStaffExtraField = (id: string) => {
    setDraftConfig((prev) => ({
      ...prev,
      staffExtraFields: (prev.staffExtraFields || []).map((f) =>
        f.id === id ? { ...f, enabled: !f.enabled } : f
      ),
    }));
  };

  const handleUpdateStaffExtraField = (
    id: string,
    patch: Partial<ContestantDisplayFieldConfig>
  ) => {
    setDraftConfig((prev) => ({
      ...prev,
      staffExtraFields: (prev.staffExtraFields || []).map((f) =>
        f.id === id ? { ...f, ...patch } : f
      ),
    }));
  };

  const handleAddStaffExtraField = () => {
    const col = newStaffExtraCol.trim();
    if (!col) return;
    const item: ContestantDisplayFieldConfig = {
      id: `staff-extra-${Date.now()}`,
      columnName: col,
      label: newStaffExtraLabel.trim() || col,
      emptyText: newStaffExtraEmpty.trim(),
      enabled: true,
    };
    setDraftConfig((prev) => ({
      ...prev,
      staffExtraFields: [...(prev.staffExtraFields || []), item],
    }));
    setNewStaffExtraLabel('');
  };

  const handleRemoveStaffExtraField = (id: string) => {
    setDraftConfig((prev) => ({
      ...prev,
      staffExtraFields: (prev.staffExtraFields || []).filter((f) => f.id !== id),
    }));
  };

  const handleToggleTimelineCol = (target: 'tinh' | 'hcm', columnName: string) => {
    setDraftConfig((prev) => {
      const key = target === 'tinh' ? 'tinhTimelineColumns' : 'hcmTimelineColumns';
      const exists = prev[key].includes(columnName);
      const nextList = exists
        ? prev[key].filter((c) => c !== columnName)
        : [...prev[key], columnName];
      return { ...prev, [key]: nextList };
    });
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(''), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const baseUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : '';
  const staffLink = `${baseUrl}#/${ROUTE_PATHS['diem-danh']}`;
  const contestantLink = `${baseUrl}#/${ROUTE_PATHS['thi-sinh']}`;
  const leaderLink = `${baseUrl}#/${ROUTE_PATHS['lanh-dao']}`;
  const adminLink = `${baseUrl}#/${ROUTE_PATHS['quan-tri']}`;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      {/* Header + Segmented Workspace Tabs */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 mb-6 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {readOnly
              ? 'Ban Lãnh đạo · Theo dõi tiến độ VCK Euréka 28 (2026)'
              : 'Ban Tổ chức · Quản trị hệ thống VCK Euréka 28 (2026)'}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight mt-1">
            {readOnly
              ? 'Bảng theo dõi & Thống kê điểm danh'
              : 'Bảng điều khiển & Cấu hình điểm danh'}
          </h1>
        </div>

        {!readOnly && (
          <div className="flex flex-wrap items-center gap-2 self-start md:self-auto max-w-full">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto max-w-full">
              <button
                type="button"
                onClick={() => setActiveTab('stats')}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  effectiveTab === 'stats'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <BarChart3 className="w-4 h-4" />
                Thống kê & Xuất DS
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraftConfig(config);
                  setActiveTab('config');
                }}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  effectiveTab === 'config'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Settings2 className="w-4 h-4" />
                Cấu hình hiển thị
              </button>
              <button
                type="button"
                onClick={() => {
                  setApiUrlDraft(config.apiUrl);
                  setActiveTab('deploy');
                }}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  effectiveTab === 'deploy'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Code2 className="w-4 h-4" />
                Kết nối & Apps Script
              </button>
            </div>
            {onAdminLogout && (
              <button
                type="button"
                onClick={onAdminLogout}
                title="Đăng xuất phiên quản trị"
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-xl border border-slate-200 bg-white hover:bg-red-50 hover:border-red-200 hover:text-red-700 text-slate-600 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Đăng xuất
              </button>
            )}
          </div>
        )}
      </div>

      {/* Connection / Legacy Script Advisory Banner (Admin only, or minimal error on readOnly) */}
      {!readOnly && (connectionError || isLegacyScript || isDemoMode) && (
        <div className="mb-6 rounded-xl bg-amber-50 border border-amber-200 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-amber-950">
          <div>
            {isDemoMode ? (
              <span>
                <strong>Đang xem bằng dữ liệu mẫu Euréka 2026.</strong> Nhấn “Kết nối Google Sheet
                thật” để đồng bộ danh sách chính thức từ Apps Script của bạn.
              </span>
            ) : isLegacyScript ? (
              <span>
                <strong>Đã kết nối Apps Script hiện tại của bạn</strong> ({participantList.length}{' '}
                thẻ), nhưng mã Apps Script cũ mới hỗ trợ 1 cột check-in. Vào mục{' '}
                <strong>Kết nối & Apps Script</strong> để copy mã mới cho đủ 13 cột điểm danh và
                54 cột thông tin thí sinh.
              </span>
            ) : (
              <span>
                <strong>Chưa thể tải Google Sheet:</strong> {connectionError}. Bạn có thể bật dữ
                liệu mẫu để xem trước đầy đủ tính năng hoặc kiểm tra lại quyền triển khai Apps
                Script.
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isDemoMode ? (
              <button
                type="button"
                onClick={() => onToggleDemoMode(false)}
                className="px-3.5 py-2 rounded-lg bg-[#0B3D78] text-white text-xs font-semibold hover:bg-[#082D5A] transition-colors whitespace-nowrap cursor-pointer"
              >
                Kết nối Google Sheet thật
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onToggleDemoMode(true)}
                className="px-3.5 py-2 rounded-lg border border-amber-300 bg-white text-amber-900 text-xs font-semibold hover:bg-amber-100/60 transition-colors whitespace-nowrap cursor-pointer"
              >
                Bật dữ liệu mẫu thử nghiệm
              </button>
            )}
          </div>
        </div>
      )}

      {readOnly && connectionError && (
        <div className="mb-6 rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-950">
          <strong>Chưa thể tải dữ liệu mới nhất:</strong> {connectionError}.
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 1: ANALYTICS & EXPORT                                         */}
      {/* ================================================================= */}
      {effectiveTab === 'stats' && (
        <div className="space-y-6">
          {/* 4-Column KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Tổng số thí sinh / đại biểu</div>
              <div className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums mt-1">
                {participantList.length.toLocaleString('vi-VN')}
              </div>
              <div className="text-xs text-slate-500 mt-1 tabular-nums">
                Tỉnh: {regionCounts.tinh} · HCM: {regionCounts.hcm}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Mục đang theo dõi</div>
              <div className="text-base font-bold text-[#0B3D78] mt-1.5 line-clamp-2 leading-snug">
                {selectedSessionSummary?.label || selectedSessionCol}
              </div>
              <div className="text-xs text-slate-500 mt-1 tabular-nums">
                Diện thống kê: {(selectedSessionSummary?.eligibleTotal || 0).toLocaleString('vi-VN')} người
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Đã điểm danh mục này</div>
              <div className="text-2xl sm:text-3xl font-bold text-emerald-700 tabular-nums mt-1">
                {(selectedSessionSummary?.checked || 0).toLocaleString('vi-VN')}
              </div>
              <div className="text-xs text-slate-500 mt-1 tabular-nums">
                Đạt {selectedSessionSummary?.pct || 0}% trên {(selectedSessionSummary?.eligibleTotal || 0).toLocaleString('vi-VN')} người
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Chưa điểm danh mục này</div>
              <div className="text-2xl sm:text-3xl font-bold text-red-600 tabular-nums mt-1">
                {(selectedSessionSummary?.unchecked || 0).toLocaleString('vi-VN')}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                Sẵn sàng xuất danh sách rà soát
              </div>
            </div>
          </div>

          {/* All Sessions Overview Bar Matrix */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Tổng quan tiến độ {sessionSummaries.length} buổi điểm danh
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Nhấn vào từng buổi để xem chi tiết danh sách đã / chưa điểm danh ở bảng bên dưới.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {sessionSummaries.map((s) => {
                const isSelected = s.columnName === selectedSessionCol;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSelectedSessionCol(s.columnName)}
                    className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-[#0B3D78] bg-sky-50/70'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-sm font-semibold truncate ${
                          isSelected ? 'text-[#0B3D78]' : 'text-slate-900'
                        }`}
                      >
                        {s.label}
                      </span>
                      <span className="text-xs font-mono font-semibold text-slate-700 tabular-nums shrink-0">
                        {s.checked}/{s.eligibleTotal}
                      </span>
                    </div>
                    <div className="mt-2 flex items-center gap-2.5">
                      <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            isSelected ? 'bg-[#0B3D78]' : 'bg-emerald-600'
                          }`}
                          style={{ width: `${s.pct}%` }}
                        />
                      </div>
                      <span className="text-xs text-slate-500 tabular-nums w-9 text-right">
                        {s.pct}%
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Detailed Table & Instant Export Controls */}
          <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 space-y-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Danh sách chi tiết: {selectedSessionSummary?.label || selectedSessionCol}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    Hiển thị {filteredRows.length} kết quả phù hợp bộ lọc hiện tại
                    {selectedSessionSummary?.eligibilityRule
                      ? ` · ${selectedSessionSummary.eligibilityRule}`
                      : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleExport('unchecked')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Xuất chưa điểm danh (.csv)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport('checked')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Xuất đã điểm danh (.csv)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport('all')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Xuất toàn bộ
                  </button>
                </div>
              </div>

              {/* Filter Toolbar */}
              <div className="flex flex-col md:flex-row gap-3">
                {/* Status Segmented Buttons */}
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start shrink-0">
                  {(
                    [
                      { id: 'unchecked', label: 'Chưa điểm danh' },
                      { id: 'checked', label: 'Đã điểm danh' },
                      { id: 'all', label: 'Tất cả' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setStatusFilter(opt.id)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        statusFilter === opt.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {/* Region & Field Dropdowns */}
                <div className="flex flex-wrap sm:flex-nowrap gap-2 flex-1">
                  <select
                    value={regionFilter}
                    onChange={(e) =>
                      setRegionFilter(e.target.value as 'all' | 'tinh' | 'hcm')
                    }
                    className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-slate-50 text-slate-800 focus:outline-none focus:border-[#0B3D78]"
                  >
                    <option value="all">Tất cả khu vực</option>
                    <option value="tinh">Khu vực Tỉnh</option>
                    <option value="hcm">Khu vực TP.HCM</option>
                  </select>

                  <select
                    value={fieldFilter}
                    onChange={(e) => setFieldFilter(e.target.value)}
                    className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-slate-50 text-slate-800 max-w-[200px] focus:outline-none focus:border-[#0B3D78]"
                  >
                    <option value="all">Tất cả lĩnh vực ({uniqueFields.length})</option>
                    {uniqueFields.map((f) => (
                      <option key={f.key} value={f.key}>
                        {f.label}
                      </option>
                    ))}
                  </select>

                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Tìm mã thẻ, họ tên, đơn vị, đề tài..."
                      className="w-full pl-8 pr-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-[#0B3D78]"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* High-Density Data Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4 whitespace-nowrap">Mã thẻ</th>
                    <th className="py-3 px-4">Họ và tên / Đơn vị</th>
                    <th className="py-3 px-4">Lĩnh vực & Đề tài</th>
                    <th className="py-3 px-4 whitespace-nowrap">Khu vực</th>
                    <th className="py-3 px-4 whitespace-nowrap">Trạng thái / Thời gian</th>
                    {!readOnly && (
                      <th className="py-3 px-4 text-right whitespace-nowrap">Thao tác</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredRows.length === 0 ? (
                    <tr>
                      <td colSpan={readOnly ? 5 : 6} className="py-10 text-center text-sm text-slate-500">
                        Không có thí sinh nào phù hợp bộ lọc hiện tại.
                      </td>
                    </tr>
                  ) : (
                    filteredRows.slice(0, 200).map((p) => {
                      const ts = getParticipantCheckinTime(p, selectedSessionCol);
                      return (
                        <tr
                          key={p.cardCode}
                          className="hover:bg-slate-50/80 transition-colors align-top"
                        >
                          <td className="py-3 px-4 font-mono font-bold text-red-600 tabular-nums whitespace-nowrap">
                            {p.cardCode}
                          </td>
                          <td className="py-3 px-4 min-w-[200px]">
                            <div className="font-semibold text-slate-900">{p.name}</div>
                            <div className="text-xs text-slate-500 mt-0.5">
                              {p.unit}
                              {p.role ? ` · ${p.role}` : ''}
                            </div>
                          </td>
                          <td className="py-3 px-4 min-w-[240px]">
                            <div className="text-xs font-semibold text-slate-700">{p.field}</div>
                            <div className="text-xs text-slate-500 mt-0.5 line-clamp-2">
                              {p.topics.join(' · ') || '—'}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs font-medium text-slate-700 whitespace-nowrap">
                            {p.region || '—'}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            {ts ? (
                              <div>
                                <div className="text-xs font-semibold text-emerald-700">
                                  Đã điểm danh
                                </div>
                                <div className="text-xs font-mono text-slate-500 tabular-nums mt-0.5">
                                  {ts}
                                </div>
                              </div>
                            ) : (
                              <span className="text-xs font-medium text-red-600">
                                Chưa điểm danh
                              </span>
                            )}
                          </td>
                          {!readOnly && (
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              {ts ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void onManualToggleCheckIn(p.cardCode, selectedSessionCol, false)
                                  }
                                  className="text-xs font-medium text-slate-500 hover:text-red-700 px-2.5 py-1.5 rounded-md hover:bg-red-50 transition-colors cursor-pointer"
                                >
                                  Hủy
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void onManualToggleCheckIn(p.cardCode, selectedSessionCol, true)
                                  }
                                  className="text-xs font-semibold text-[#0B3D78] hover:text-white hover:bg-[#0B3D78] px-2.5 py-1.5 rounded-md border border-[#0B3D78]/30 transition-colors cursor-pointer"
                                >
                                  Điểm danh tay
                                </button>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
              {filteredRows.length > 200 && (
                <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 text-xs text-slate-500 text-center">
                  Đang hiển thị 200 dòng đầu tiên trên giao diện. Dùng nút <strong>Xuất CSV</strong>{' '}
                  phía trên để tải toàn bộ {filteredRows.length} thí sinh.
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: CONFIGURATION (SESSIONS, CONTESTANT DISPLAY, TIMELINES)    */}
      {/* ================================================================= */}
      {!readOnly && effectiveTab === 'config' && (
        <div className="space-y-6">
          {/* Sticky Save Action Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Thiết lập mục điểm danh & thông tin hiển thị thí sinh
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {configSavedNotice ||
                  'Mọi thay đổi sau khi lưu sẽ áp dụng cho giao diện Cán bộ điểm danh và Thí sinh.'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleResetDefaultConfig()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Khôi phục mặc định
              </button>
              <button
                type="button"
                onClick={() => void handleSaveDraftConfig()}
                className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-lg bg-[#0B3D78] hover:bg-[#082D5A] text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                Lưu cấu hình
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            {/* LEFT: Scanner Check-in Items & Staff Display Fields Config */}
            <div className="space-y-6">
              <section className="bg-white border border-slate-200 rounded-2xl p-5">
                <h3 className="text-base font-bold text-slate-900">
                  1. Các mục điểm danh cho Cán bộ quét QR
                </h3>
                <p className="text-xs text-slate-500 mt-1 mb-4">
                  Bật/tắt mục hiển thị trên màn hình quét, chỉnh tên hiển thị hoặc thêm cột điểm danh
                  mới từ Google Sheet.
                </p>

              <div className="divide-y divide-slate-100">
                {draftConfig.sessions.map((session) => (
                  <div key={session.id} className="py-2.5 flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={session.enabled}
                      onChange={() => handleToggleSession(session.id)}
                      className="w-4 h-4 accent-[#0B3D78] rounded cursor-pointer shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <input
                        type="text"
                        value={session.label}
                        onChange={(e) => handleRenameSession(session.id, e.target.value)}
                        className="w-full text-sm font-medium text-slate-900 bg-transparent border-b border-transparent hover:border-slate-200 focus:border-[#0B3D78] focus:outline-none py-0.5"
                      />
                      <div className="text-[11px] text-slate-400 truncate">
                        Cột Sheet: <span className="font-mono">{session.columnName}</span> ·{' '}
                        {session.group}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveSession(session.id)}
                      title="Xóa mục này"
                      className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-red-50 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              {/* Add New Check-in Session */}
              <div className="mt-4 pt-4 border-t border-slate-200 space-y-2.5">
                <div className="text-xs font-semibold text-slate-700">
                  Thêm mục điểm danh mới
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    list="eureka-sheet-columns"
                    value={newSessionCol}
                    onChange={(e) => setNewSessionCol(e.target.value)}
                    placeholder="Tên cột chính xác trong Sheet..."
                    className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-[#0B3D78]"
                  />
                  <input
                    type="text"
                    value={newSessionLabel}
                    onChange={(e) => setNewSessionLabel(e.target.value)}
                    placeholder="Tên hiển thị cho người quét..."
                    className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-[#0B3D78]"
                  />
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newSessionGroup}
                    onChange={(e) => setNewSessionGroup(e.target.value)}
                    placeholder="Nhóm ngày (VD: Ngày 12/12)"
                    className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-[#0B3D78]"
                  />
                  <button
                    type="button"
                    onClick={handleAddSession}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Thêm mục
                  </button>
                </div>
              </div>
              </section>

              {/* Staff Scanner Extra Display Fields Config */}
              <section className="bg-white border border-slate-200 rounded-2xl p-5">
                <h3 className="text-base font-bold text-slate-900">
                  2. Thông tin hiển thị thêm cho Người điểm danh khi quét QR
                </h3>
                <p className="text-xs text-slate-500 mt-1 mb-4">
                  Ngoài Mã thẻ, Đề tài, Họ tên, Lĩnh vực, Đơn vị, Vai trò mặc định — chọn thêm các
                  cột cần hiện ngay trên màn hình người điểm danh (VD: Phòng khách sạn, Xe di
                  chuyển, Giao lưu 12/12, Ghi chú...).
                </p>

                <div className="divide-y divide-slate-100">
                  {(draftConfig.staffExtraFields || []).map((field) => (
                    <div key={field.id} className="py-2.5 flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={field.enabled}
                        onChange={() => handleToggleStaffExtraField(field.id)}
                        className="w-4 h-4 accent-[#0B3D78] rounded mt-1 cursor-pointer shrink-0"
                      />
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={field.label}
                            onChange={(e) =>
                              handleUpdateStaffExtraField(field.id, { label: e.target.value })
                            }
                            className="flex-1 text-sm font-medium text-slate-900 bg-transparent border-b border-transparent hover:border-slate-200 focus:border-[#0B3D78] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveStaffExtraField(field.id)}
                            title="Xóa trường hiển thị này"
                            className="p-1 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                          <span>
                            Cột Sheet: <strong className="font-mono">{field.columnName}</strong>
                          </span>
                          <span>·</span>
                          <span>Khi trống hiện:</span>
                          <input
                            type="text"
                            value={field.emptyText}
                            onChange={(e) =>
                              handleUpdateStaffExtraField(field.id, { emptyText: e.target.value })
                            }
                            placeholder="(Ẩn nếu trống)"
                            className="px-2 py-0.5 text-[11px] border border-slate-200 rounded bg-slate-50 text-slate-700 w-36 focus:outline-none focus:border-[#0B3D78]"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Add Any Sheet Column to Staff Scanner View */}
                <div className="mt-4 pt-4 border-t border-slate-200 space-y-2.5">
                  <div className="text-xs font-semibold text-slate-700">
                    Thêm cột hiển thị mới cho người điểm danh
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select
                      value={newStaffExtraCol}
                      onChange={(e) => setNewStaffExtraCol(e.target.value)}
                      className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:outline-none focus:border-[#0B3D78]"
                    >
                      {ALL_SHEET_COLUMNS.map((col) => (
                        <option key={`staff-col-${col}`} value={col}>
                          {col}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={newStaffExtraLabel}
                      onChange={(e) => setNewStaffExtraLabel(e.target.value)}
                      placeholder="Nhãn hiển thị (để trống = tên cột)"
                      className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-[#0B3D78]"
                    />
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newStaffExtraEmpty}
                      onChange={(e) => setNewStaffExtraEmpty(e.target.value)}
                      placeholder="Chữ hiển thị nếu ô trống (để trống để ẩn)..."
                      className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-[#0B3D78]"
                    />
                    <button
                      type="button"
                      onClick={handleAddStaffExtraField}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Thêm trường
                    </button>
                  </div>
                </div>
              </section>
            </div>

            {/* RIGHT: Contestant Portal Display Fields & Notice */}
            <div className="space-y-6">
              <section className="bg-white border border-slate-200 rounded-2xl p-5">
                <h3 className="text-base font-bold text-slate-900">
                  3. Thông tin hiển thị thêm cho Thí sinh dự thi
                </h3>
                <p className="text-xs text-slate-500 mt-1 mb-4">
                  Bật thêm các cột như Phòng khách sạn, Số ghế tổng kết, Tầng, Giải thưởng, Ghi
                  chú... để hiển thị ngay trên trang tra cứu của thí sinh.
                </p>

                {/* Contestant Notice Input */}
                <div className="mb-4 pb-4 border-b border-slate-100">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Thông báo chung từ Ban Tổ chức (hiển thị đầu trang Thí sinh)
                  </label>
                  <input
                    type="text"
                    value={draftConfig.contestantNotice}
                    onChange={(e) =>
                      setDraftConfig((prev) => ({ ...prev, contestantNotice: e.target.value }))
                    }
                    placeholder="VD: Thí sinh vui lòng có mặt tại sảnh trước 07:00 sáng 11/12..."
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-[#0B3D78]"
                  />
                </div>

                <div className="divide-y divide-slate-100">
                  {draftConfig.contestantExtraFields.map((field) => (
                    <div key={field.id} className="py-2.5 flex items-start gap-3">
                      <input
                        type="checkbox"
                        checked={field.enabled}
                        onChange={() => handleToggleExtraField(field.id)}
                        className="w-4 h-4 accent-[#0B3D78] rounded mt-1 cursor-pointer shrink-0"
                      />
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={field.label}
                            onChange={(e) =>
                              handleUpdateExtraField(field.id, { label: e.target.value })
                            }
                            className="flex-1 text-sm font-medium text-slate-900 bg-transparent border-b border-transparent hover:border-slate-200 focus:border-[#0B3D78] focus:outline-none"
                          />
                          {!field.isCore && (
                            <button
                              type="button"
                              onClick={() => handleRemoveExtraField(field.id)}
                              className="p-1 text-slate-400 hover:text-red-600 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                          <span>
                            Cột Sheet: <strong className="font-mono">{field.columnName}</strong>
                          </span>
                          <span>·</span>
                          <span>Khi trống hiện:</span>
                          <input
                            type="text"
                            value={field.emptyText}
                            onChange={(e) =>
                              handleUpdateExtraField(field.id, { emptyText: e.target.value })
                            }
                            placeholder="(Ẩn nếu trống)"
                            className="px-2 py-0.5 text-[11px] border border-slate-200 rounded bg-slate-50 text-slate-700 w-36 focus:outline-none focus:border-[#0B3D78]"
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Add Any Sheet Column to Contestant View */}
                <div className="mt-4 pt-4 border-t border-slate-200 space-y-2.5">
                  <div className="text-xs font-semibold text-slate-700">
                    Thêm cột hiển thị mới cho thí sinh
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select
                      value={newExtraCol}
                      onChange={(e) => setNewExtraCol(e.target.value)}
                      className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:outline-none focus:border-[#0B3D78]"
                    >
                      {ALL_SHEET_COLUMNS.map((col) => (
                        <option key={col} value={col}>
                          {col}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={newExtraLabel}
                      onChange={(e) => setNewExtraLabel(e.target.value)}
                      placeholder="Nhãn hiển thị (để trống = tên cột)"
                      className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-[#0B3D78]"
                    />
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newExtraEmpty}
                      onChange={(e) => setNewExtraEmpty(e.target.value)}
                      placeholder="Chữ hiển thị nếu ô trống..."
                      className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:border-[#0B3D78]"
                    />
                    <button
                      type="button"
                      onClick={handleAddExtraField}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Thêm trường
                    </button>
                  </div>
                </div>
              </section>

              {/* Timeline Steps Configuration (Tỉnh vs HCM) */}
              <section className="bg-white border border-slate-200 rounded-2xl p-5">
                <h3 className="text-base font-bold text-slate-900">
                  4. Lộ trình tiến trình điểm danh theo khu vực
                </h3>
                <p className="text-xs text-slate-500 mt-1 mb-4">
                  Tùy chọn các chặng hiển thị trong mục Tiến trình điểm danh của thí sinh Khu vực
                  Tỉnh và TP.HCM (mặc định đã thiết lập đúng theo quy chế VCK Euréka 28).
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <div className="text-xs font-bold text-slate-800 pb-2 mb-2 border-b border-slate-200">
                      Khu vực Tỉnh ({draftConfig.tinhTimelineColumns.length} chặng)
                    </div>
                    <div className="space-y-1.5">
                      {draftConfig.sessions.map((s) => (
                        <label
                          key={`tinh-${s.id}`}
                          className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={draftConfig.tinhTimelineColumns.includes(s.columnName)}
                            onChange={() => handleToggleTimelineCol('tinh', s.columnName)}
                            className="w-3.5 h-3.5 accent-[#0B3D78]"
                          />
                          <span className="truncate">{s.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-bold text-slate-800 pb-2 mb-2 border-b border-slate-200">
                      Khu vực TP.HCM ({draftConfig.hcmTimelineColumns.length} chặng)
                    </div>
                    <div className="space-y-1.5">
                      {draftConfig.sessions.map((s) => (
                        <label
                          key={`hcm-${s.id}`}
                          className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={draftConfig.hcmTimelineColumns.includes(s.columnName)}
                            onChange={() => handleToggleTimelineCol('hcm', s.columnName)}
                            className="w-3.5 h-3.5 accent-[#0B3D78]"
                          />
                          <span className="truncate">{s.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              </section>
            </div>
          </div>

          <datalist id="eureka-sheet-columns">
            {ALL_SHEET_COLUMNS.map((col) => (
              <option key={col} value={col} />
            ))}
          </datalist>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: GOOGLE SHEET CONNECTION, SHARE LINKS & APPS SCRIPT CODE.GS */}
      {/* ================================================================= */}
      {!readOnly && effectiveTab === 'deploy' && (
        <div className="space-y-6">
          {/* One-Click Standalone GitHub Pages Export */}
          <section className="bg-sky-50/75 border border-sky-200 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="max-w-2xl">
              <h2 className="text-base font-bold text-[#0B3D78]">
                Xuất 1 file index.html duy nhất để đưa lên GitHub Pages ngay lập tức
              </h2>
              <p className="text-xs text-slate-700 mt-1 leading-relaxed">
                Không cần cài Node.js hay tải toàn bộ mã nguồn dự án. File <code>index.html</code>{' '}
                này chứa sẵn toàn bộ 4 giao diện (Điểm danh 13 mục, Thí sinh Tỉnh/HCM, Lãnh đạo
                theo dõi, Quản trị xuất CSV) cùng URL Google Apps Script và cấu hình hiện tại của
                bạn. Chỉ cần upload hoặc dán file này vào GitHub repository là chạy ngay.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const html = buildStandaloneGithubHtml({
                    ...config,
                    apiUrl: apiUrlDraft.trim() || config.apiUrl,
                  });
                  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = 'index.html';
                  document.body.appendChild(a);
                  a.click();
                  document.body.removeChild(a);
                  URL.revokeObjectURL(url);
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-[#0B3D78] hover:bg-[#082D5A] text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Tải file index.html cho GitHub
              </button>
              <button
                type="button"
                onClick={() => {
                  const html = buildStandaloneGithubHtml({
                    ...config,
                    apiUrl: apiUrlDraft.trim() || config.apiUrl,
                  });
                  void copyText('standalone-html', html);
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl border border-sky-300 bg-white hover:bg-sky-50 text-[#0B3D78] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                {copiedKey === 'standalone-html' ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-600" />
                    Đã copy toàn bộ mã HTML
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    Copy mã index.html
                  </>
                )}
              </button>
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* API Connection Card */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5">
              <div className="flex items-center gap-2 mb-1">
                <Database className="w-4 h-4 text-[#0B3D78]" />
                <h2 className="text-base font-bold text-slate-900">
                  Kết nối Google Apps Script
                </h2>
              </div>
              <p className="text-xs text-slate-500 mb-4">
                Đường dẫn Web App (<code>/exec</code>) kết nối trực tiếp đến Google Sheet danh sách
                54 cột của bạn.
              </p>

              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Google Apps Script Web App URL
              </label>
              <input
                type="url"
                value={apiUrlDraft}
                onChange={(e) => setApiUrlDraft(e.target.value)}
                className="w-full px-3 py-2.5 text-xs font-mono border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:outline-none focus:border-[#0B3D78]"
              />

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    const next = { ...config, apiUrl: apiUrlDraft.trim() };
                    await onUpdateConfig(next, false);
                    onToggleDemoMode(false);
                    await onRefreshData();
                  }}
                  disabled={isSyncing}
                  className="px-4 py-2.5 min-h-[40px] rounded-xl bg-[#0B3D78] hover:bg-[#082D5A] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isSyncing ? 'Đang kiểm tra...' : 'Lưu URL & Đồng bộ Sheet'}
                </button>
                <button
                  type="button"
                  onClick={() => onToggleDemoMode(!isDemoMode)}
                  className="px-3.5 py-2.5 min-h-[40px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
                >
                  {isDemoMode ? 'Chuyển sang Sheet thật' : 'Dùng dữ liệu mẫu'}
                </button>
              </div>
            </section>

            {/* Shareable Direct Links Card */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5">
              <div className="flex items-center gap-2 mb-1">
                <Link2 className="w-4 h-4 text-[#0B3D78]" />
                <h2 className="text-base font-bold text-slate-900">
                  Đường link phân quyền (dùng trên GitHub Pages)
                </h2>
              </div>
              <p className="text-xs text-slate-500 mb-4">
                Mỗi phân hệ có 1 đường dẫn riêng biệt, phân biệt chữ hoa/thường — chỉ cần sai 1 ký
                tự sẽ bị chặn. Trang Quản trị yêu cầu nhập mật khẩu BTC để truy cập.
              </p>

              <div className="space-y-3">
                {[
                  {
                    key: 'contestant',
                    title: 'Link dành riêng cho Thí sinh dự thi',
                    url: contestantLink,
                  },
                  {
                    key: 'staff',
                    title: 'Link dành riêng cho Cán bộ điểm danh',
                    url: staffLink,
                  },
                  {
                    key: 'leader',
                    title: 'Link theo dõi dành riêng cho Lãnh đạo (chỉ xem thống kê)',
                    url: leaderLink,
                  },
                  {
                    key: 'admin',
                    title: 'Link Quản trị & Thống kê BTC (yêu cầu mật khẩu)',
                    url: adminLink,
                  },
                ].map((linkItem) => (
                  <div key={linkItem.key} className="space-y-1">
                    <div className="text-xs font-semibold text-slate-700">{linkItem.title}</div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={linkItem.url}
                        className="flex-1 px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg bg-slate-50 text-slate-700"
                      />
                      <button
                        type="button"
                        onClick={() => void copyText(linkItem.key, linkItem.url)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold whitespace-nowrap cursor-pointer"
                      >
                        {copiedKey === linkItem.key ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            Đã chép
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            Copy
                          </>
                        )}
                      </button>
                      <a
                        href={linkItem.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 shrink-0"
                        title="Mở thử trong tab mới"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Upgraded Apps Script Code.gs */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 mb-4 border-b border-slate-200">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Mã Google Apps Script nâng cấp (Code.gs — hỗ trợ đủ 13 cột điểm danh & 54 cột Sheet)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Dán đoạn mã này vào Apps Script gắn với Google Sheet của bạn và chọn{' '}
                  <strong>Triển khai → Quản lý các bản triển khai → Chỉnh sửa → Phiên bản mới</strong>{' '}
                  để giữ nguyên URL hiện tại.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void copyText('apps-script', APPS_SCRIPT_CODE)}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[40px] rounded-xl bg-[#0B3D78] hover:bg-[#082D5A] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedKey === 'apps-script' ? (
                  <>
                    <Check className="w-4 h-4" />
                    Đã copy Code.gs
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    Copy mã Code.gs
                  </>
                )}
              </button>
            </div>

            <pre className="p-4 rounded-xl bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto max-h-[420px] leading-relaxed">
              <code>{APPS_SCRIPT_CODE}</code>
            </pre>
          </section>
        </div>
      )}
    </div>
  );
};
