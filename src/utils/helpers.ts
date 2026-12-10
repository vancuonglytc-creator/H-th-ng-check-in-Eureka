import type {
  ParticipantRecord,
  SystemConfig,
  TimelineStepStatus,
} from '../types/eureka';

export function formatNowVN(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())} ${pad(
    now.getDate()
  )}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`;
}

export function normalizeText(str: string | undefined | null): string {
  return String(str || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

export function normalizeFieldKey(str: string | undefined | null): string {
  return String(str || '')
    .replace(/\s+/g, ' ')
    .replace(/\s*,\s*/g, ', ')
    .replace(/\s*-\s*/g, ' - ')
    .trim()
    .toLocaleLowerCase('vi');
}

export function isHcmRegion(region: string | undefined): boolean {
  const norm = normalizeText(region);
  if (!norm) return false;
  return (
    norm === 'hcm' ||
    norm.includes('hcm') ||
    norm.includes('ho chi minh') ||
    norm.includes('tp.hcm') ||
    norm.includes('tphcm')
  );
}

export function isNoExchange1212(value: string | undefined): boolean {
  const norm = normalizeText(value);
  return norm === 'khong' || norm === 'no' || norm === '0' || norm === 'false' || norm === 'k';
}

export function getParticipantCheckinTime(
  participant: ParticipantRecord,
  columnName: string
): string {
  if (participant.checkins && participant.checkins[columnName]) {
    return participant.checkins[columnName].trim();
  }
  if (participant.extra && participant.extra[columnName]) {
    return participant.extra[columnName].trim();
  }
  return '';
}

export function getParticipantFieldValue(
  participant: ParticipantRecord,
  columnName: string
): string {
  if (columnName === 'Xe di chuyển') return (participant.bus || participant.extra?.['Xe di chuyển'] || '').trim();
  if (columnName === 'Phòng thi') return (participant.examRoom || participant.extra?.['Phòng thi'] || '').trim();
  if (columnName === 'Quầy check in') return (participant.checkinCounter || participant.extra?.['Quầy check in'] || '').trim();
  if (columnName === 'Phòng khách sạn') return (participant.hotelRoom || participant.extra?.['Phòng khách sạn'] || '').trim();
  if (columnName === 'Khu vực') return (participant.region || participant.extra?.['Khu vực'] || '').trim();
  if (columnName === 'Giao lưu Eureka ngày 12/12') return (participant.exchange1212 || participant.extra?.['Giao lưu Eureka ngày 12/12'] || '').trim();
  if (columnName === 'Số điện thoại') return (participant.phone || participant.extra?.['Số điện thoại'] || '').trim();
  if (columnName === 'Email') return (participant.email || participant.extra?.['Email'] || '').trim();
  if (columnName === 'Chức vụ') return (participant.position || participant.extra?.['Chức vụ'] || '').trim();
  if (columnName === 'Giới tính') return (participant.gender || participant.extra?.['Giới tính'] || '').trim();
  if (columnName === 'Năm sinh') return (participant.birthYear || participant.extra?.['Năm sinh'] || '').trim();
  if (columnName === 'LV - ĐT') return (participant.lvDt || participant.extra?.['LV - ĐT'] || '').trim();
  if (columnName === 'TT') return (participant.tt || participant.extra?.['TT'] || '').trim();
  if (participant.extra) {
    if (participant.extra[columnName] !== undefined) {
      return String(participant.extra[columnName] || '').trim();
    }
    const targetNorm = normalizeText(columnName).replace(/\s+/g, ' ');
    for (const [k, v] of Object.entries(participant.extra)) {
      if (normalizeText(k).replace(/\s+/g, ' ') === targetNorm) {
        return String(v || '').trim();
      }
    }
  }
  return '';
}

const BTC_ARRANGED_SESSION_KEYS = new Set<string>([
  'checkin nhan ks',
  'diem danh an toi 10/12',
  'diem danh len xe sang 11/12',
  'diem danh len xe trua 11/12',
  'diem danh len xe chieu 11/12',
  'diem danh len xe chieu 11/12 (di choi)',
  'diem danh len xe ve khach san toi 11/12',
  'diem danh len xe sang 13/12',
]);

const GALA_DINNER_SESSION_KEYS = new Set<string>(['diem danh tiec toi 11/12']);

const EXCHANGE_1212_SESSION_KEYS = new Set<string>([
  'diem danh tham quan sang 12/12',
  'diem danh ve trua 12/12',
]);

export function getSessionEligibilityDescription(columnName: string): string | null {
  const normCol = normalizeText(columnName).replace(/\s+/g, ' ');
  if (
    BTC_ARRANGED_SESSION_KEYS.has(normCol) ||
    normCol.startsWith('diem danh len xe chieu 11/12')
  ) {
    return 'Lọc theo cột "Sinh hoạt theo bố trí của BTC" = Có';
  }
  if (GALA_DINNER_SESSION_KEYS.has(normCol)) {
    return 'Lọc theo cột "Dự tiệc chiêu đãi tối 11/12" = TRUE';
  }
  if (EXCHANGE_1212_SESSION_KEYS.has(normCol)) {
    return 'Lọc theo cột "Giao lưu Eureka ngày 12/12" = Có';
  }
  return null;
}

export function isTinhRegion(region: string | undefined): boolean {
  const norm = normalizeText(region);
  if (!norm) return false;
  return norm === 'tinh' || norm.includes('tinh');
}

export interface FeeStatusInfo {
  paid: boolean;
  label: string;
  tier?: string;
}

const FEE_COLUMNS = ['2tr5', '1tr', '500k', 'Free'] as const;

function isFeeTrackedRole(role: string | undefined): boolean {
  const norm = normalizeText(role).replace(/\s+/g, ' ');
  if (!norm) return false;
  return (
    norm.includes('thi sinh') ||
    norm.includes('gvhd') ||
    norm.includes('giang vien huong dan') ||
    norm.includes('dai dien don vi') ||
    norm.includes('phu huynh')
  );
}

export function getParticipantFeeStatus(
  participant: ParticipantRecord
): FeeStatusInfo | null {
  const role = participant.role || getParticipantFieldValue(participant, 'Vai trò');
  if (!isFeeTrackedRole(role)) return null;

  const region = participant.region || getParticipantFieldValue(participant, 'Khu vực');
  const isHCM = isHcmRegion(region);
  const isTinh = !isHCM && isTinhRegion(region);

  const btcArranged =
    normalizeText(getParticipantFieldValue(participant, 'Sinh hoạt theo bố trí của BTC')) === 'co';
  const exchange1212 =
    normalizeText(getParticipantFieldValue(participant, 'Giao lưu Eureka ngày 12/12')) === 'co';

  let mode: 'tinh' | 'hcm' | null = null;
  if (isTinh && btcArranged) {
    mode = 'tinh';
  } else if (isHCM && exchange1212) {
    mode = 'hcm';
  }

  if (!mode) return null;

  const paidTiers: string[] = [];
  let hasFalse = false;

  for (const col of FEE_COLUMNS) {
    const val = normalizeText(getParticipantFieldValue(participant, col));
    if (val === 'true') {
      paidTiers.push(col);
    } else if (val === 'false') {
      hasFalse = true;
    }
  }

  if (paidTiers.length > 0) {
    return {
      paid: true,
      label: 'Đã đóng kinh phí sinh hoạt',
      tier: paidTiers.join(', '),
    };
  }

  if (hasFalse) {
    return {
      paid: false,
      label:
        mode === 'hcm'
          ? 'Chưa đóng kinh phí tham gia giao lưu'
          : 'Chưa đóng kinh phí',
    };
  }

  return null;
}

export function isParticipantEligibleForSession(
  participant: ParticipantRecord,
  columnName: string
): boolean {
  const normCol = normalizeText(columnName).replace(/\s+/g, ' ');

  if (
    BTC_ARRANGED_SESSION_KEYS.has(normCol) ||
    normCol.startsWith('diem danh len xe chieu 11/12')
  ) {
    const val = normalizeText(
      getParticipantFieldValue(participant, 'Sinh hoạt theo bố trí của BTC')
    );
    return val === 'co';
  }

  if (GALA_DINNER_SESSION_KEYS.has(normCol)) {
    const val = normalizeText(
      getParticipantFieldValue(participant, 'Dự tiệc chiêu đãi tối 11/12')
    );
    return val === 'true';
  }

  if (EXCHANGE_1212_SESSION_KEYS.has(normCol)) {
    const val = normalizeText(
      getParticipantFieldValue(participant, 'Giao lưu Eureka ngày 12/12')
    );
    return val === 'co';
  }

  return true;
}

export function buildContestantTimeline(
  participant: ParticipantRecord,
  config: SystemConfig
): TimelineStepStatus[] {
  const isHCM = isHcmRegion(participant.region);
  const skipExchange = isNoExchange1212(
    participant.exchange1212 || participant.extra?.['Giao lưu Eureka ngày 12/12']
  );

  const labelMap = new Map<string, string>();
  config.sessions.forEach((s) => labelMap.set(s.columnName, s.label));

  const targetColumns = isHCM ? config.hcmTimelineColumns : config.tinhTimelineColumns;
  const steps: TimelineStepStatus[] = [];

  for (const col of targetColumns) {
    const label = labelMap.get(col) || col;

    // Special HCM rule for 12/12 Giao lưu Eureka
    if (isHCM && skipExchange) {
      if (col === 'Điểm danh về trưa 12/12') {
        // Không cần hiển thị mục Điểm danh về trưa 12/12
        continue;
      }
      if (col === 'Điểm danh tham quan sáng 12/12') {
        steps.push({
          columnName: col,
          label,
          state: 'skipped',
          note: 'Không tham gia giao lưu',
        });
        continue;
      }
    }

    const ts = getParticipantCheckinTime(participant, col);
    steps.push({
      columnName: col,
      label,
      state: ts ? 'completed' : 'pending',
      timestamp: ts || undefined,
    });
  }

  return steps;
}

let sharedAudioCtx: AudioContext | null = null;

function getUnlockedAudioContext(): AudioContext | null {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

if (typeof window !== 'undefined') {
  const unlockOnce = () => {
    getUnlockedAudioContext();
  };
  window.addEventListener('touchstart', unlockOnce, { passive: true, once: true });
  window.addEventListener('click', unlockOnce, { passive: true, once: true });
}

export function playFeedbackTone(type: 'SUCCESS' | 'WARN' | 'ERROR') {
  try {
    const ctx = getUnlockedAudioContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === 'SUCCESS') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.setValueAtTime(1174.66, ctx.currentTime + 0.08);
      gain.gain.setValueAtTime(0.22, ctx.currentTime);
      osc.start();
      osc.stop(ctx.currentTime + 0.18);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(240, ctx.currentTime);
      gain.gain.setValueAtTime(0.26, ctx.currentTime);
      osc.start();
      osc.stop(ctx.currentTime + 0.36);
    }
  } catch {
    // Ignore audio context blocks
  }

  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      if (type === 'SUCCESS') navigator.vibrate(90);
      else navigator.vibrate([180, 90, 180]);
    } catch {
      // Ignore vibration errors
    }
  }
}

export function exportToCsv(filename: string, headers: string[], rows: string[][]) {
  const escapeCell = (val: string) => {
    const str = String(val ?? '');
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const csvLines = [
    headers.map(escapeCell).join(','),
    ...rows.map((r) => r.map(escapeCell).join(',')),
  ];

  // UTF-8 BOM for proper Vietnamese rendering in Microsoft Excel
  const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
