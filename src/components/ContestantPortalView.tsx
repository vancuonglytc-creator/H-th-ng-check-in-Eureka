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
  // Unmounts QrCameraScanner once a contestant card is found so camera stops & never beeps again
  const [isScannerOpen, setIsScannerOpen] = useState<boolean>(!initialCode);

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
      setIsScannerOpen(false);
    } else {
      playFeedbackTone('ERROR');
      setLookupCode('');
      setNotFoundCode(code);
    }
  };

  const handleOpenScanner = () => {
    setNotFoundCode('');
    setIsScannerOpen(true);
  };

  const completedStepsCount = timelineSteps.filter((s) => s.state === 'completed').length;
  const requiredStepsCount = timelineSteps.filter((s) => s.state !== 'skipped').length;
  const progressPct =
    requiredStepsCount > 0 ? Math.round((completedStepsCount / requiredStepsCount) * 100) : 0;

  const regionLabel = selectedParticipant
    ? isHcmRegion(selectedParticipant.region)
      ? 'TP.HCM'
      : selectedParticipant.region || 'Tỉnh'
    : '';

  return (
    <div className="max-w-4xl mx-auto px-3 sm:px-6 py-3 sm:py-6">
      {/* Compact Page Header */}
      <div className="mb-3.5 sm:mb-5 flex flex-wrap items-center justify-between gap-2 pb-3 sm:pb-4 border-b border-slate-200">
        <div className="min-w-0">
          <p className="text-[11px] sm:text-xs font-medium text-slate-500 truncate">
            Cổng tra cứu thí sinh · VCK Euréka 28 (2026)
            {isDemoMode ? ' · Dữ liệu mẫu' : ''}
          </p>
          <h1 className="text-lg sm:text-2xl font-bold text-slate-900 tracking-tight mt-0.5 truncate">
            Tra cứu thông tin & Tiến trình
          </h1>
        </div>

        {selectedParticipant && (
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void onRefreshData()}
              disabled={isSyncing}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-2 min-h-[38px] sm:min-h-[42px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              Cập nhật
            </button>
            <button
              type="button"
              onClick={() => (isScannerOpen ? setIsScannerOpen(false) : handleOpenScanner())}
              className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 min-h-[38px] sm:min-h-[42px] rounded-xl bg-[#0B3D78] hover:bg-[#082D5A] text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <QrCode className="w-3.5 h-3.5" />
              {isScannerOpen ? 'Đóng camera' : 'Quét thẻ khác'}
            </button>
          </div>
        )}
      </div>

      {/* Optional BTC Notice Banner */}
      {config.contestantNotice.trim() !== '' && (
        <div className="mb-3.5 sm:mb-5 rounded-xl bg-sky-50 border border-sky-200 px-3.5 py-2.5 text-xs sm:text-sm text-sky-950">
          <span className="font-semibold text-[#0B3D78]">Thông báo BTC: </span>
          <span>{config.contestantNotice}</span>
        </div>
      )}

      {/* Camera Scanner (Mounted ONLY when scanning; unmounts immediately once found) */}
      {(isScannerOpen || !selectedParticipant) && (
        <div className="mb-4 max-w-md mx-auto">
          <QrCameraScanner
            onCodeDetected={handleLookup}
            placeholder="Nhập mã thẻ của bạn (VD: E28001)..."
            submitLabel="Xem"
            helperText="Quét mã QR trên thẻ — camera sẽ tự tắt ngay khi nhận diện xong."
          />

          {isDemoMode && (
            <div className="mt-2.5 text-xs text-slate-500 px-1 text-center">
              Mã thử nhanh:{' '}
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
      )}

      {/* Not Found Alert */}
      {notFoundCode && !selectedParticipant && (
        <div className="max-w-md mx-auto rounded-2xl bg-red-50 border border-red-200 p-3.5 flex items-start gap-2.5">
          <AlertCircle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-sm font-bold text-red-900">
              Không tìm thấy mã số thẻ “{notFoundCode}”
            </h2>
            <p className="text-xs text-red-800 mt-0.5">
              Vui lòng kiểm tra lại mã thẻ hoặc nhấn “Đồng bộ” ở góc trên.
            </p>
          </div>
        </div>
      )}

      {/* Contestant Profile & Compact Attendance Timeline */}
      {selectedParticipant && (
        <div className="space-y-3.5 sm:space-y-5">
          {/* Compact Identity & Event Logistics Card */}
          <section className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-5">
            {/* Side-by-side Identity Header */}
            <div className="flex items-start justify-between gap-2.5 pb-3 border-b border-slate-200">
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-slate-500 truncate">
                  {selectedParticipant.role || 'Thí sinh'}
                  <span className="mx-1" aria-hidden="true">
                    ·
                  </span>
                  <span>Khu vực {regionLabel}</span>
                </div>
                <h2 className="text-lg sm:text-2xl font-bold text-slate-900 leading-tight mt-0.5 truncate">
                  {selectedParticipant.name || 'Chưa cập nhật họ tên'}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-0.5 leading-snug">
                  {selectedParticipant.unit || 'Chưa cập nhật đơn vị'}
                </p>
              </div>

              <div className="text-right shrink-0">
                <div className="text-[11px] font-medium text-slate-500">Mã thẻ</div>
                <div className="text-xl sm:text-3xl font-mono font-bold text-red-600 tracking-tight tabular-nums leading-tight">
                  {selectedParticipant.cardCode}
                </div>
              </div>
            </div>

            {/* Compact Highlighted Topics */}
            <div className="mt-3 rounded-xl bg-sky-50/75 border border-sky-200 px-3 py-2.5 sm:p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
                <span className="text-[11px] font-semibold text-[#0B3D78]">
                  Đề tài dự thi ({selectedParticipant.topics.length})
                </span>
                <span className="text-[11px] font-medium text-slate-600">
                  Lĩnh vực:{' '}
                  <strong className="text-slate-900">
                    {selectedParticipant.field || 'Chưa cập nhật'}
                  </strong>
                </span>
              </div>
              {selectedParticipant.topics.length > 0 ? (
                <ul className="space-y-1">
                  {selectedParticipant.topics.map((topic, index) => (
                    <li
                      key={`${topic}-${index}`}
                      className="flex items-start gap-1.5 text-[13px] sm:text-[15px] font-semibold text-slate-900 leading-snug"
                    >
                      <span className="font-mono text-[11px] font-bold text-[#0B3D78] mt-0.5 shrink-0 tabular-nums">
                        0{index + 1}.
                      </span>
                      <span>{topic}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-slate-500 italic">Chưa gán thông tin đề tài</p>
              )}
            </div>

            {/* Compact 2-Column Logistics Grid even on mobile */}
            <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 pt-2.5 border-t border-slate-100">
              <div className="min-w-0">
                <dt className="text-[11px] text-slate-500">Lĩnh vực chính</dt>
                <dd className="text-[13px] sm:text-sm font-semibold text-slate-900 leading-snug mt-0.5">
                  {selectedParticipant.field || 'Chưa cập nhật'}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[11px] text-slate-500">Vai trò</dt>
                <dd className="text-[13px] sm:text-sm font-semibold text-slate-900 leading-snug mt-0.5">
                  {selectedParticipant.role || 'Chưa cập nhật'}
                </dd>
              </div>

              {enabledExtraFields.map((fieldCfg) => {
                const rawVal = getParticipantFieldValue(
                  selectedParticipant,
                  fieldCfg.columnName
                );
                if (!rawVal && !fieldCfg.emptyText) return null;
                const displayVal = rawVal || fieldCfg.emptyText || 'Chưa cập nhật';
                const isEmptyFallback = !rawVal;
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

          {/* Compact Attendance Progress Timeline */}
          <section className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-5">
            <div className="flex items-baseline justify-between gap-2 pb-2.5 border-b border-slate-200">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900">
                  Tiến trình điểm danh
                </h3>
                <p className="text-[11px] sm:text-xs text-slate-500">
                  Khu vực <strong className="text-slate-700">{regionLabel}</strong>
                </p>
              </div>

              <div className="text-xs sm:text-sm font-semibold text-[#0B3D78] tabular-nums shrink-0">
                {completedStepsCount} / {requiredStepsCount} chặng ({progressPct}%)
              </div>
            </div>

            {/* Slim Progress Bar */}
            <div className="mt-2.5 mb-3 w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-emerald-600 rounded-full transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {/* Compact Stepper List */}
            <ol className="relative space-y-0">
              {timelineSteps.map((step, index) => {
                const isLast = index === timelineSteps.length - 1;
                return (
                  <li
                    key={step.columnName}
                    className="relative flex items-start gap-2.5 pb-2.5 last:pb-0"
                  >
                    {!isLast && (
                      <span
                        aria-hidden="true"
                        className={`absolute left-[9px] top-5 bottom-0 w-px ${
                          step.state === 'completed' ? 'bg-emerald-300' : 'bg-slate-200'
                        }`}
                      />
                    )}

                    <div className="relative z-10 mt-0.5 shrink-0 bg-white">
                      {step.state === 'completed' ? (
                        <CheckCircle2 className="w-[18px] h-[18px] text-emerald-600" />
                      ) : step.state === 'skipped' ? (
                        <MinusCircle className="w-[18px] h-[18px] text-slate-400" />
                      ) : (
                        <Circle className="w-[18px] h-[18px] text-slate-300" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0 flex items-baseline justify-between gap-2">
                      <div className="min-w-0">
                        <div
                          className={`text-[13px] sm:text-sm font-semibold leading-snug ${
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
                          <div className="text-[11px] font-medium text-slate-500">
                            {step.note}
                          </div>
                        )}
                      </div>

                      <div className="text-right shrink-0">
                        {step.state === 'completed' && step.timestamp ? (
                          <span className="text-[11px] sm:text-xs font-mono font-semibold text-emerald-700 tabular-nums">
                            {step.timestamp}
                          </span>
                        ) : step.state === 'skipped' ? (
                          <span className="text-[11px] font-medium text-slate-500">
                            Không tham gia
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400">Chưa quét</span>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        </div>
      )}
    </div>
  );
};
