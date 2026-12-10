import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Clock,
  QrCode,
  XCircle,
} from 'lucide-react';
import type {
  CheckInSessionConfig,
  ParticipantRecord,
  ScanResultPayload,
  SystemConfig,
} from '../types/eureka';
import {
  getParticipantCheckinTime,
  getParticipantFeeStatus,
  getParticipantFieldValue,
  isParticipantEligibleForSession,
} from '../utils/helpers';
import { QrCameraScanner } from './QrCameraScanner';

interface StaffScannerViewProps {
  config: SystemConfig;
  participants: Record<string, ParticipantRecord>;
  isDbLoaded: boolean;
  isDemoMode: boolean;
  onPerformCheckIn: (
    rawCode: string,
    session: CheckInSessionConfig,
    onSyncComplete?: (updated: ScanResultPayload) => void
  ) => Promise<ScanResultPayload>;
}

export const StaffScannerView: React.FC<StaffScannerViewProps> = ({
  config,
  participants,
  isDbLoaded,
  isDemoMode,
  onPerformCheckIn,
}) => {
  const [activeSession, setActiveSession] = useState<CheckInSessionConfig | null>(null);
  const [latestResult, setLatestResult] = useState<ScanResultPayload | null>(null);
  const [sessionHistory, setSessionHistory] = useState<ScanResultPayload[]>([]);

  const enabledSessions = useMemo(
    () => config.sessions.filter((s) => s.enabled),
    [config.sessions]
  );

  const groupedSessions = useMemo(() => {
    const groups = new Map<string, CheckInSessionConfig[]>();
    enabledSessions.forEach((session) => {
      const key = session.group || 'Khác';
      const existing = groups.get(key) || [];
      existing.push(session);
      groups.set(key, existing);
    });
    return Array.from(groups.entries());
  }, [enabledSessions]);

  const participantList = useMemo(() => Object.values(participants), [participants]);

  const getSessionStats = (columnName: string) => {
    let checked = 0;
    let total = 0;
    for (const p of participantList) {
      if (!isParticipantEligibleForSession(p, columnName)) continue;
      total += 1;
      if (getParticipantCheckinTime(p, columnName) !== '') checked += 1;
    }
    return { checked, total };
  };

  const handleSelectSession = (session: CheckInSessionConfig) => {
    setActiveSession(session);
    setLatestResult(null);
  };

  const handleScanCode = async (rawCode: string) => {
    if (!activeSession) return;
    const result = await onPerformCheckIn(rawCode, activeSession, (updated) => {
      setLatestResult((prev) =>
        prev && prev.scannedAt === updated.scannedAt ? updated : prev
      );
      setSessionHistory((prev) =>
        prev.map((item) => (item.scannedAt === updated.scannedAt ? updated : item))
      );
    });
    setLatestResult(result);
    setSessionHistory((prev) => [result, ...prev.slice(0, 14)]);
  };

  // STEP 1: SELECT CHECK-IN SESSION
  if (!activeSession) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        <div className="mb-6 sm:mb-8">
          <p className="text-xs font-medium text-slate-500">
            Cán bộ điểm danh · {participantList.length.toLocaleString('vi-VN')} thí sinh trong hệ thống
            {isDemoMode ? ' · Dữ liệu mẫu' : ''}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight mt-1 text-balance">
            Chọn mục điểm danh để mở camera quét QR
          </h1>
          <p className="text-sm text-slate-600 mt-1.5 max-w-2xl">
            Chọn một lần mục điểm danh bên dưới. Camera sẽ tự động khởi động và cho phép quét liên tục
            nhiều thí sinh, đồng thời lưu chính xác ngày giờ vào cột tương ứng trên Google Sheet.
          </p>
        </div>

        <div className="space-y-8">
          {groupedSessions.map(([groupName, sessions]) => (
            <section key={groupName}>
              <div className="flex items-center justify-between pb-2.5 mb-3 border-b border-slate-200">
                <h2 className="text-sm font-semibold text-slate-800">{groupName}</h2>
                <span className="text-xs text-slate-500 tabular-nums">
                  {sessions.length} mục
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {sessions.map((session) => {
                  const { checked: checkedCount, total } = getSessionStats(session.columnName);
                  const pct = total > 0 ? Math.round((checkedCount / total) * 100) : 0;

                  return (
                    <button
                      key={session.id}
                      type="button"
                      onClick={() => handleSelectSession(session)}
                      className="group text-left bg-white border border-slate-200 hover:border-[#0B3D78] rounded-xl p-4 transition-all duration-150 hover:shadow-sm cursor-pointer min-h-[84px] flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B3D78]"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <span className="text-[15px] font-semibold text-slate-900 group-hover:text-[#0B3D78] leading-snug">
                          {session.label}
                        </span>
                        <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-[#0B3D78] group-hover:translate-x-0.5 transition-transform shrink-0 mt-0.5" />
                      </div>

                      <div className="mt-4">
                        <div className="flex items-center justify-between text-xs text-slate-500 tabular-nums mb-1.5">
                          <span>
                            Đã điểm danh:{' '}
                            <strong className="text-slate-800 font-semibold">
                              {checkedCount}
                            </strong>
                            {isDbLoaded ? ` / ${total}` : ''}
                          </span>
                          {isDbLoaded && <span>{pct}%</span>}
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                          <div
                            className="h-full bg-[#0B3D78] rounded-full transition-all duration-300"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    );
  }

  // STEP 2: ACTIVE CONTINUOUS QR SCANNER FOR SELECTED SESSION
  const { checked: currentCheckedCount, total: currentEligibleTotal } = getSessionStats(
    activeSession.columnName
  );

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 py-3 sm:py-6">
      {/* Active Session Header */}
      <div className="flex items-center justify-between gap-2 pb-3 mb-3.5 sm:pb-4 sm:mb-5 border-b border-slate-200">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-slate-500">
            <span className="truncate">{activeSession.group}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums font-semibold text-slate-700 shrink-0">
              {currentCheckedCount} / {currentEligibleTotal} đã quét
            </span>
          </div>
          <h1 className="text-base sm:text-2xl font-bold text-slate-900 mt-0.5 truncate">
            {activeSession.label}
          </h1>
        </div>

        <button
          type="button"
          onClick={() => {
            setActiveSession(null);
            setLatestResult(null);
          }}
          className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 min-h-[40px] sm:min-h-[44px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span className="hidden sm:inline">Đổi mục điểm danh</span>
          <span className="sm:hidden">Đổi mục</span>
        </button>
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">
        {/* Left: Live QR Scanner */}
        <div className="lg:col-span-5">
          <QrCameraScanner
            onCodeDetected={(code) => void handleScanCode(code)}
            placeholder="Nhập mã thẻ (VD: E28001)..."
            submitLabel="Điểm danh"
            helperText={`Quét liên tục cho mục "${activeSession.label}".`}
          />
        </div>

        {/* Right: Compact Scan Result Focal Card + Session Log */}
        <div className="lg:col-span-7 space-y-4 sm:space-y-6">
          {latestResult ? (
            <div
              className={`rounded-2xl border p-3.5 sm:p-5 transition-colors ${
                latestResult.status === 'SUCCESS'
                  ? 'bg-emerald-50/70 border-emerald-200'
                  : latestResult.status === 'ALREADY_CHECKED'
                  ? 'bg-amber-50/80 border-amber-300'
                  : 'bg-red-50/80 border-red-200'
              }`}
            >
              {/* Compact Status Header */}
              <div className="pb-2.5 border-b border-black/8">
                <div className="flex items-start gap-2">
                  {latestResult.status === 'SUCCESS' && (
                    <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                  )}
                  {latestResult.status === 'ALREADY_CHECKED' && (
                    <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                  )}
                  {(latestResult.status === 'NOT_FOUND' || latestResult.status === 'ERROR') && (
                    <XCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1">
                    <h2
                      className={`text-[15px] sm:text-base font-bold leading-snug ${
                        latestResult.status === 'SUCCESS'
                          ? 'text-emerald-900'
                          : latestResult.status === 'ALREADY_CHECKED'
                          ? 'text-amber-900'
                          : 'text-red-900'
                      }`}
                    >
                      {latestResult.message}
                    </h2>
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 mt-1 text-xs text-slate-600 tabular-nums">
                      {latestResult.checkTime && (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          <strong className="font-mono font-semibold text-slate-800">
                            {latestResult.checkTime}
                          </strong>
                        </span>
                      )}
                      {latestResult.syncState && (
                        <span
                          className={`text-[11px] font-medium ${
                            latestResult.syncState === 'error'
                              ? 'text-red-700'
                              : latestResult.syncState === 'saving'
                              ? 'text-[#0B3D78]'
                              : 'text-slate-500'
                          }`}
                        >
                          {latestResult.syncState === 'saving'
                            ? 'Đang lưu Sheet...'
                            : latestResult.syncState === 'synced'
                            ? 'Đã lưu Sheet'
                            : latestResult.syncState === 'offline'
                            ? 'Chế độ mẫu'
                            : 'Lỗi đồng bộ Sheet'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Participant Details (Compact Mobile-First Layout) */}
              {latestResult.participant && (
                <div className="mt-3 space-y-2.5 sm:space-y-3.5">
                  {/* Top Identity: Side-by-side Name + Red Card Code even on mobile */}
                  <div className="flex items-baseline justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium text-slate-500">Họ và tên</div>
                      <div className="text-lg sm:text-2xl font-bold text-slate-900 leading-tight truncate">
                        {latestResult.participant.name || 'Chưa có họ tên'}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-[11px] font-medium text-slate-500">Mã thẻ</div>
                      <div className="text-xl sm:text-3xl font-mono font-bold text-red-600 tracking-tight tabular-nums leading-tight">
                        {latestResult.participant.cardCode}
                      </div>
                    </div>
                  </div>

                  {/* Fee Payment Status Banner (Compact) */}
                  {(() => {
                    const feeStatus = getParticipantFeeStatus(latestResult.participant!);
                    if (!feeStatus) return null;
                    return feeStatus.paid ? (
                      <div className="rounded-xl bg-emerald-100/85 border border-emerald-300 px-3 py-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                          <span className="text-xs sm:text-sm font-bold text-emerald-900 truncate">
                            {feeStatus.label}
                          </span>
                        </div>
                        {feeStatus.tier && (
                          <span className="text-[11px] sm:text-xs font-mono font-semibold text-emerald-800 shrink-0">
                            Mức: {feeStatus.tier}
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="rounded-xl bg-red-600 px-3 py-2.5 flex items-center gap-2 text-white shadow-sm">
                        <AlertTriangle className="w-4 h-4 text-white shrink-0" />
                        <span className="text-xs sm:text-sm font-bold tracking-tight">
                          {feeStatus.label}
                        </span>
                      </div>
                    );
                  })()}

                  {/* Highlighted Topics List (Compact) */}
                  <div className="rounded-xl bg-white border border-sky-200 px-3 py-2.5 sm:p-3.5">
                    <div className="text-[11px] font-semibold text-[#0B3D78] mb-1">
                      Đề tài dự thi ({latestResult.participant.topics.length})
                    </div>
                    {latestResult.participant.topics.length > 0 ? (
                      <ul className="space-y-1">
                        {latestResult.participant.topics.map((topic, idx) => (
                          <li
                            key={`${topic}-${idx}`}
                            className="flex items-start gap-1.5 text-[13px] sm:text-[15px] font-semibold text-slate-900 leading-snug"
                          >
                            <span className="font-mono text-[11px] font-bold text-[#0B3D78] mt-0.5 shrink-0 tabular-nums">
                              0{idx + 1}.
                            </span>
                            <span>{topic}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-slate-500 italic">Chưa gán thông tin đề tài</p>
                    )}
                  </div>

                  {/* Compact 2-Column Metadata Grid (even on mobile!) */}
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-2 bg-white border border-slate-200/80 rounded-xl p-3 sm:p-3.5">
                    <div className="min-w-0">
                      <dt className="text-[11px] text-slate-500">Lĩnh vực chính</dt>
                      <dd className="text-[13px] sm:text-sm font-semibold text-slate-900 leading-snug mt-0.5">
                        {latestResult.participant.field || 'Chưa cập nhật'}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="text-[11px] text-slate-500">Vai trò</dt>
                      <dd className="text-[13px] sm:text-sm font-semibold text-slate-900 leading-snug mt-0.5">
                        {latestResult.participant.role || 'Chưa cập nhật'}
                      </dd>
                    </div>
                    <div className="col-span-2 pt-2 border-t border-slate-100">
                      <dt className="text-[11px] text-slate-500">Đơn vị</dt>
                      <dd className="text-[13px] sm:text-sm font-semibold text-slate-900 leading-snug mt-0.5">
                        {latestResult.participant.unit || 'Chưa cập nhật'}
                      </dd>
                    </div>

                    {(config.staffExtraFields || [])
                      .filter((f) => f.enabled)
                      .map((fieldCfg) => {
                        const rawVal = getParticipantFieldValue(
                          latestResult.participant!,
                          fieldCfg.columnName
                        );
                        if (!rawVal && !fieldCfg.emptyText) return null;
                        const displayVal = rawVal || fieldCfg.emptyText;
                        const isWide =
                          fieldCfg.columnName === 'Ghi chú' || displayVal.length > 28;
                        return (
                          <div
                            key={fieldCfg.id}
                            className={`pt-2 border-t border-slate-100 min-w-0 ${
                              isWide ? 'col-span-2' : ''
                            }`}
                          >
                            <dt className="text-[11px] text-slate-500">{fieldCfg.label}</dt>
                            <dd
                              className={`text-[13px] sm:text-sm font-semibold leading-snug mt-0.5 ${
                                rawVal ? 'text-slate-900' : 'text-slate-500'
                              }`}
                            >
                              {displayVal}
                            </dd>
                          </div>
                        );
                      })}
                  </dl>
                </div>
              )}
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center">
              <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-500 mx-auto flex items-center justify-center mb-2.5">
                <QrCode className="w-5 h-5" />
              </div>
              <h2 className="text-sm sm:text-base font-semibold text-slate-900">
                Sẵn sàng quét thẻ thí sinh
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-1 max-w-md mx-auto">
                Thông tin thí sinh cho mục{' '}
                <strong className="text-slate-800">{activeSession.label}</strong> sẽ hiển thị ngay
                tại đây sau khi quét.
              </p>
            </div>
          )}

          {/* Recent Scans in this Session */}
          {sessionHistory.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  Lượt quét gần đây trong phiên này
                </h3>
                <span className="text-xs text-slate-500 tabular-nums">
                  {sessionHistory.length} lượt
                </span>
              </div>

              <div className="divide-y divide-slate-100">
                {sessionHistory.map((item, idx) => (
                  <div
                    key={`${item.scannedAt}-${idx}`}
                    className="py-2.5 flex items-center justify-between gap-3 text-sm"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-red-600 tabular-nums shrink-0">
                          {item.participant?.cardCode || '—'}
                        </span>
                        <span className="font-medium text-slate-900 truncate">
                          {item.participant?.name || item.message}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 truncate mt-0.5">
                        {item.sessionLabel}
                        {item.participant?.unit ? ` · ${item.participant.unit}` : ''}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div
                        className={`text-xs font-semibold ${
                          item.status === 'SUCCESS'
                            ? 'text-emerald-700'
                            : item.status === 'ALREADY_CHECKED'
                            ? 'text-amber-700'
                            : 'text-red-700'
                        }`}
                      >
                        {item.status === 'SUCCESS'
                          ? 'Thành công'
                          : item.status === 'ALREADY_CHECKED'
                          ? 'Đã quét trước'
                          : 'Không hợp lệ'}
                      </div>
                      {item.checkTime && (
                        <div className="text-xs font-mono text-slate-500 tabular-nums mt-0.5">
                          {item.checkTime.split(' ')[0]}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
