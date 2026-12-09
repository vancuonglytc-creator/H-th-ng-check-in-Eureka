import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Circle,
  MinusCircle,
  QrCode,
  RefreshCw,
} from 'lucide-react';
import type { ParticipantRecord, SystemConfig } from '../types/eureka';
import {
  buildContestantTimeline,
  getParticipantFieldValue,
  isHcmRegion,
  playFeedbackTone,
} from '../utils/helpers';
import { QrCameraScanner } from './QrCameraScanner';

interface ContestantPortalViewProps {
  config: SystemConfig;
  participants: Record<string, ParticipantRecord>;
  isSyncing: boolean;
  isDemoMode: boolean;
  initialCode?: string;
  onRefreshData: () => Promise<void>;
}

export const ContestantPortalView: React.FC<ContestantPortalViewProps> = ({
  config,
  participants,
  isSyncing,
  isDemoMode,
  initialCode = '',
  onRefreshData,
}) => {
  const [lookupCode, setLookupCode] = useState<string>(initialCode.trim().toUpperCase());
  const [notFoundCode, setNotFoundCode] = useState<string>('');
  const [showMobileScanner, setShowMobileScanner] = useState<boolean>(!initialCode);

  const selectedParticipant = useMemo(() => {
    if (!lookupCode) return null;
    return participants[lookupCode] || null;
  }, [lookupCode, participants]);

  const timelineSteps = useMemo(() => {
    if (!selectedParticipant) return [];
    return buildContestantTimeline(selectedParticipant, config);
  }, [selectedParticipant, config]);

  const enabledExtraFields = useMemo(
    () => config.contestantExtraFields.filter((f) => f.enabled),
    [config.contestantExtraFields]
  );

  const handleLookup = (rawCode: string) => {
    const code = String(rawCode || '').trim().toUpperCase();
    if (!code) return;

    const found = participants[code];
    if (found) {
      playFeedbackTone('SUCCESS');
      setLookupCode(code);
      setNotFoundCode('');
      setShowMobileScanner(false);
    } else {
      playFeedbackTone('ERROR');
      setLookupCode('');
      setNotFoundCode(code);
    }
  };

  const completedStepsCount = timelineSteps.filter((s) => s.state === 'completed').length;
  const requiredStepsCount = timelineSteps.filter((s) => s.state !== 'skipped').length;
  const regionLabel = selectedParticipant
    ? isHcmRegion(selectedParticipant.region)
      ? 'TP. Hồ Chí Minh (HCM)'
      : selectedParticipant.region || 'Khu vực Tỉnh'
    : '';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
      {/* Page Title */}
      <div className="mb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-5 border-b border-slate-200">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Cổng tra cứu dành cho thí sinh · Vòng Chung kết Euréka lần thứ 28 (2026)
            {isDemoMode ? ' · Dữ liệu mẫu' : ''}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight mt-1 text-balance">
            Tra cứu thông tin & Tiến trình điểm danh
          </h1>
        </div>

        {selectedParticipant && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void onRefreshData()}
              disabled={isSyncing}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
              Cập nhật tiến trình
            </button>
            <button
              type="button"
              onClick={() => setShowMobileScanner((prev) => !prev)}
              className="lg:hidden inline-flex items-center gap-2 px-3.5 py-2.5 min-h-[44px] rounded-xl bg-[#0B3D78] hover:bg-[#082D5A] text-white text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <QrCode className="w-4 h-4" />
              {showMobileScanner ? 'Ẩn camera' : 'Quét thẻ khác'}
            </button>
          </div>
        )}
      </div>

      {/* Optional BTC Notice Banner */}
      {config.contestantNotice.trim() !== '' && (
        <div className="mb-6 rounded-xl bg-sky-50 border border-sky-200 px-4 py-3.5 text-sm text-sky-950">
          <span className="font-semibold text-[#0B3D78]">Thông báo từ Ban Tổ chức: </span>
          <span>{config.contestantNotice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Camera Scanner (always visible on desktop, collapsible on mobile once found) */}
        <div
          className={`lg:col-span-5 ${
            selectedParticipant && !showMobileScanner ? 'hidden lg:block' : 'block'
          }`}
        >
          <QrCameraScanner
            onCodeDetected={handleLookup}
            placeholder="Nhập mã số thẻ của bạn (VD: E28001)..."
            submitLabel="Xem thông tin"
            helperText="Quét mã QR in trên thẻ thí sinh để xem phòng thi, xe di chuyển, quầy check-in và tiến trình điểm danh."
          />

          {isDemoMode && (
            <div className="mt-3 text-xs text-slate-500 px-1">
              Mã thử nghiệm nhanh:{' '}
              {Object.keys(participants).map((code, idx) => (
                <React.Fragment key={code}>
                  {idx > 0 && ' · '}
                  <button
                    type="button"
                    onClick={() => handleLookup(code)}
                    className="font-mono font-semibold text-[#0B3D78] hover:underline cursor-pointer"
                  >
                    {code}
                  </button>
                </React.Fragment>
              ))}
            </div>
          )}
        </div>

        {/* Right: Contestant Profile & Attendance Timeline */}
        <div className="lg:col-span-7 space-y-6">
          {notFoundCode && !selectedParticipant && (
            <div className="rounded-2xl bg-red-50 border border-red-200 p-5 flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base font-bold text-red-900">
                  Không tìm thấy mã số thẻ “{notFoundCode}”
                </h2>
                <p className="text-sm text-red-800 mt-1">
                  Vui lòng kiểm tra lại mã trên thẻ dự thi hoặc nhấn “Đồng bộ” để tải dữ liệu mới
                  nhất từ Ban Tổ chức.
                </p>
              </div>
            </div>
          )}

          {!selectedParticipant ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-10 text-center">
              <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-500 mx-auto flex items-center justify-center mb-3">
                <QrCode className="w-6 h-6" />
              </div>
              <h2 className="text-base font-semibold text-slate-900">
                Quét mã QR trên thẻ để xem thông tin cá nhân
              </h2>
              <p className="text-sm text-slate-500 mt-1.5 max-w-md mx-auto leading-relaxed">
                Hệ thống sẽ hiển thị đầy đủ mã số thẻ, đề tài dự thi, phòng thi, phương tiện di
                chuyển, quầy check-in lễ tổng kết và tiến trình điểm danh theo khu vực của bạn.
              </p>
            </div>
          ) : (
            <>
              {/* Contestant Identity & Event Logistics Card */}
              <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
                {/* Identity Header */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-5 border-b border-slate-200">
                  <div>
                    <div className="text-xs font-medium text-slate-500">
                      {selectedParticipant.role || 'Thí sinh'}
                      <span className="mx-1.5" aria-hidden="true">
                        ·
                      </span>
                      <span>Khu vực {regionLabel}</span>
                    </div>
                    <h2 className="text-2xl font-bold text-slate-900 mt-1">
                      {selectedParticipant.name || 'Chưa cập nhật họ tên'}
                    </h2>
                    <p className="text-sm text-slate-600 mt-1">
                      {selectedParticipant.unit || 'Chưa cập nhật đơn vị'}
                    </p>
                  </div>

                  <div className="sm:text-right shrink-0">
                    <div className="text-xs font-medium text-slate-500">Mã số thẻ</div>
                    <div className="text-3xl font-mono font-bold text-red-600 tracking-tight tabular-nums mt-0.5">
                      {selectedParticipant.cardCode}
                    </div>
                  </div>
                </div>

                {/* Highlighted Topics */}
                <div className="mt-5 rounded-xl bg-sky-50/75 border border-sky-200 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <span className="text-xs font-semibold text-[#0B3D78]">
                      Danh sách đề tài dự thi
                    </span>
                    <span className="text-xs font-medium text-slate-600">
                      Lĩnh vực: <strong className="text-slate-900">{selectedParticipant.field || 'Chưa cập nhật'}</strong>
                    </span>
                  </div>
                  {selectedParticipant.topics.length > 0 ? (
                    <ul className="space-y-2">
                      {selectedParticipant.topics.map((topic, index) => (
                        <li
                          key={`${topic}-${index}`}
                          className="flex items-start gap-2.5 text-[15px] font-semibold text-slate-900 leading-snug"
                        >
                          <span className="font-mono text-xs font-bold text-[#0B3D78] mt-1 shrink-0 tabular-nums">
                            0{index + 1}.
                          </span>
                          <span>{topic}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-slate-500 italic">Chưa gán thông tin đề tài</p>
                  )}
                </div>

                {/* Core Logistics + Admin-Configured Extra Fields */}
                <dl className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4">
                  <div>
                    <dt className="text-xs text-slate-500">Lĩnh vực chính</dt>
                    <dd className="text-sm font-semibold text-slate-900 mt-0.5">
                      {selectedParticipant.field || 'Chưa cập nhật'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-500">Vai trò</dt>
                    <dd className="text-sm font-semibold text-slate-900 mt-0.5">
                      {selectedParticipant.role || 'Chưa cập nhật'}
                    </dd>
                  </div>

                  {enabledExtraFields.map((fieldCfg) => {
                    const rawVal = getParticipantFieldValue(
                      selectedParticipant,
                      fieldCfg.columnName
                    );
                    const displayVal = rawVal || fieldCfg.emptyText || 'Chưa cập nhật';
                    const isEmptyFallback = !rawVal;

                    // Skip completely if admin left emptyText blank and cell is empty
                    if (!rawVal && !fieldCfg.emptyText) return null;

                    return (
                      <div
                        key={fieldCfg.id}
                        className="pt-3 border-t border-slate-100"
                      >
                        <dt className="text-xs text-slate-500">{fieldCfg.label}</dt>
                        <dd
                          className={`text-sm font-semibold mt-0.5 ${
                            isEmptyFallback ? 'text-slate-500' : 'text-slate-900'
                          }`}
                        >
                          {displayVal}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </section>

              {/* Attendance Progress Timeline */}
              <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
                <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-slate-200">
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">
                      Tiến trình điểm danh của bạn
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Lộ trình áp dụng cho thí sinh khu vực{' '}
                      <strong className="text-slate-700">{regionLabel}</strong>
                    </p>
                  </div>

                  <div className="text-sm font-semibold text-[#0B3D78] tabular-nums">
                    {completedStepsCount} / {requiredStepsCount} chặng hoàn thành
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="mt-4 mb-5 w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full bg-emerald-600 rounded-full transition-all duration-300"
                    style={{
                      width: `${
                        requiredStepsCount > 0
                          ? Math.round((completedStepsCount / requiredStepsCount) * 100)
                          : 0
                      }%`,
                    }}
                  />
                </div>

                {/* Vertical Stepper List */}
                <ol className="relative space-y-0">
                  {timelineSteps.map((step, index) => {
                    const isLast = index === timelineSteps.length - 1;
                    return (
                      <li
                        key={step.columnName}
                        className="relative flex items-start gap-3.5 pb-4 last:pb-0"
                      >
                        {/* Vertical connector line */}
                        {!isLast && (
                          <span
                            aria-hidden="true"
                            className={`absolute left-[11px] top-6 bottom-0 w-px ${
                              step.state === 'completed' ? 'bg-emerald-300' : 'bg-slate-200'
                            }`}
                          />
                        )}

                        {/* Step Icon */}
                        <div className="relative z-10 mt-0.5 shrink-0 bg-white">
                          {step.state === 'completed' ? (
                            <CheckCircle2 className="w-[22px] h-[22px] text-emerald-600" />
                          ) : step.state === 'skipped' ? (
                            <MinusCircle className="w-[22px] h-[22px] text-slate-400" />
                          ) : (
                            <Circle className="w-[22px] h-[22px] text-slate-300" />
                          )}
                        </div>

                        {/* Step Content */}
                        <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center justify-between gap-1 pt-0.5">
                          <div>
                            <div
                              className={`text-sm font-semibold ${
                                step.state === 'completed'
                                  ? 'text-slate-900'
                                  : step.state === 'skipped'
                                  ? 'text-slate-500'
                                  : 'text-slate-700'
                              }`}
                            >
                              {step.label}
                            </div>
                            {step.note && (
                              <div className="text-xs font-medium text-slate-500 mt-0.5">
                                {step.note}
                              </div>
                            )}
                          </div>

                          <div className="sm:text-right shrink-0">
                            {step.state === 'completed' && step.timestamp ? (
                              <span className="text-xs font-mono font-semibold text-emerald-700 tabular-nums">
                                Đã điểm danh · {step.timestamp}
                              </span>
                            ) : step.state === 'skipped' ? (
                              <span className="text-xs font-medium text-slate-500">
                                Không tham gia giao lưu
                              </span>
                            ) : (
                              <span className="text-xs text-slate-400">Chưa điểm danh</span>
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
