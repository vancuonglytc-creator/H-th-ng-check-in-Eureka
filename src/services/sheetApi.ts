import type { ParticipantRecord, SystemConfig } from '../types/eureka';

const CONFIG_STORAGE_KEY = 'eureka28_system_config_v1';
const PARTICIPANTS_CACHE_KEY = 'eureka28_participants_cache_v1';

export function loadCachedParticipants(): Record<string, ParticipantRecord> {
  try {
    const raw = localStorage.getItem(PARTICIPANTS_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, ParticipantRecord>;
    }
    return {};
  } catch {
    return {};
  }
}

export function saveCachedParticipants(records: Record<string, ParticipantRecord>) {
  try {
    localStorage.setItem(PARTICIPANTS_CACHE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalConfig(fallback: SystemConfig): SystemConfig {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SystemConfig>;
    return {
      ...fallback,
      ...parsed,
      sessions: parsed.sessions?.length ? parsed.sessions : fallback.sessions,
      staffExtraFields: parsed.staffExtraFields?.length
        ? parsed.staffExtraFields
        : fallback.staffExtraFields,
      contestantExtraFields: parsed.contestantExtraFields?.length
        ? parsed.contestantExtraFields
        : fallback.contestantExtraFields,
      tinhTimelineColumns: parsed.tinhTimelineColumns?.length
        ? parsed.tinhTimelineColumns
        : fallback.tinhTimelineColumns,
      hcmTimelineColumns: parsed.hcmTimelineColumns?.length
        ? parsed.hcmTimelineColumns
        : fallback.hcmTimelineColumns,
    };
  } catch {
    return fallback;
  }
}

export function saveLocalConfig(config: SystemConfig) {
  try {
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Normalizes records returned from BOTH legacy Apps Script (single checkTime field)
 * and the upgraded 54-column Euréka 28 Apps Script.
 */
function normalizeRawRecord(codeKey: string, raw: Record<string, unknown>): ParticipantRecord {
  const extraObj =
    raw.extra && typeof raw.extra === 'object' ? (raw.extra as Record<string, string>) : {};
  const rawCheckins =
    raw.checkins && typeof raw.checkins === 'object'
      ? ({ ...(raw.checkins as Record<string, string>) })
      : {};

  // Backward compatibility with the user's original Apps Script checkTime property
  if (typeof raw.checkTime === 'string' && raw.checkTime.trim() !== '') {
    if (!rawCheckins['Check thẻ']) {
      rawCheckins['Check thẻ'] = raw.checkTime.trim();
    }
  }

  // Extract topics from array or individual columns
  let topics: string[] = [];
  if (Array.isArray(raw.topics)) {
    topics = raw.topics.map((t) => String(t || '').trim()).filter(Boolean);
  } else {
    topics = [
      String(raw['Đề tài 1'] || extraObj['Đề tài 1'] || '').trim(),
      String(raw['Đề tài 2'] || extraObj['Đề tài 2'] || '').trim(),
      String(raw['Đề tài 3'] || extraObj['Đề tài 3'] || '').trim(),
    ].filter(Boolean);
  }

  const cardCode = String(raw.cardCode || raw['Mã số thẻ'] || codeKey || '')
    .trim()
    .toUpperCase();

  return {
    cardCode,
    tt: String(raw.tt || raw['TT'] || extraObj['TT'] || '').trim(),
    field: String(raw.field || raw['Lĩnh vực chính'] || extraObj['Lĩnh vực chính'] || '').trim(),
    lvDt: String(raw.lvDt || raw['LV - ĐT'] || extraObj['LV - ĐT'] || '').trim(),
    topics,
    name: String(raw.name || raw['Họ và tên'] || extraObj['Họ và tên'] || '').trim(),
    unit: String(raw.unit || raw['Đơn vị'] || extraObj['Đơn vị'] || '').trim(),
    role: String(raw.role || raw['Vai trò'] || extraObj['Vai trò'] || '').trim(),
    position: String(raw.position || raw['Chức vụ'] || extraObj['Chức vụ'] || '').trim(),
    gender: String(raw.gender || raw['Giới tính'] || extraObj['Giới tính'] || '').trim(),
    birthYear: String(raw.birthYear || raw['Năm sinh'] || extraObj['Năm sinh'] || '').trim(),
    phone: String(raw.phone || raw['Số điện thoại'] || extraObj['Số điện thoại'] || '').trim(),
    email: String(raw.email || raw['Email'] || extraObj['Email'] || '').trim(),
    region: String(raw.region || raw['Khu vực'] || extraObj['Khu vực'] || '').trim(),
    exchange1212: String(
      raw.exchange1212 ||
        raw['Giao lưu Eureka ngày 12/12'] ||
        extraObj['Giao lưu Eureka ngày 12/12'] ||
        ''
    ).trim(),
    bus: String(raw.bus || raw['Xe di chuyển'] || extraObj['Xe di chuyển'] || '').trim(),
    examRoom: String(raw.examRoom || raw['Phòng thi'] || extraObj['Phòng thi'] || '').trim(),
    hotelRoom: String(
      raw.hotelRoom || raw['Phòng khách sạn'] || extraObj['Phòng khách sạn'] || ''
    ).trim(),
    checkinCounter: String(
      raw.checkinCounter || raw['Quầy check in'] || extraObj['Quầy check in'] || ''
    ).trim(),
    checkins: rawCheckins,
    extra: extraObj,
  };
}

export interface FetchListResult {
  ok: boolean;
  records: Record<string, ParticipantRecord>;
  isLegacyScript: boolean;
  remoteConfig?: Partial<SystemConfig> | null;
  error?: string;
}

export async function fetchParticipantsFromSheet(apiUrl: string): Promise<FetchListResult> {
  if (!apiUrl) {
    return { ok: false, records: {}, isLegacyScript: false, error: 'Chưa cấu hình URL Apps Script' };
  }

  try {
    const res = await fetch(apiUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'list' }),
    });

    if (!res.ok) {
      return {
        ok: false,
        records: {},
        isLegacyScript: false,
        error: `Máy chủ phản hồi lỗi HTTP ${res.status}`,
      };
    }

    const data = await res.json();
    if (data.status !== 'OK' || !data.records) {
      return {
        ok: false,
        records: {},
        isLegacyScript: false,
        error: data.message || 'Phản hồi dữ liệu không đúng định dạng',
      };
    }

    const normalized: Record<string, ParticipantRecord> = {};
    const entries = Object.entries(data.records as Record<string, Record<string, unknown>>);
    let hasFullSchema = false;

    for (const [key, val] of entries) {
      if (val && typeof val === 'object') {
        if ('checkins' in val || 'extra' in val || 'region' in val) {
          hasFullSchema = true;
        }
        const rec = normalizeRawRecord(key, val);
        if (rec.cardCode) {
          normalized[rec.cardCode] = rec;
        }
      }
    }

    return {
      ok: true,
      records: normalized,
      isLegacyScript: entries.length > 0 && !hasFullSchema,
      remoteConfig: data.config || null,
    };
  } catch (err) {
    return {
      ok: false,
      records: {},
      isLegacyScript: false,
      error: err instanceof Error ? err.message : 'Không thể kết nối đến Google Apps Script',
    };
  }
}

export interface RemoteCheckInResponse {
  status: 'SUCCESS' | 'ALREADY_CHECKED' | 'NOT_FOUND' | 'ERROR';
  message?: string;
  checkTime?: string;
  participant?: ParticipantRecord;
}

export async function submitCheckInToSheet(
  apiUrl: string,
  code: string,
  columnName: string,
  checkTime: string
): Promise<RemoteCheckInResponse> {
  try {
    const res = await fetch(apiUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'checkin',
        code,
        column: columnName,
        checkTime,
      }),
    });

    const data = await res.json();
    const participant = data.info
      ? normalizeRawRecord(code, data.info as Record<string, unknown>)
      : undefined;

    if (
      data.status === 'SUCCESS' ||
      data.status === 'ALREADY_CHECKED' ||
      data.status === 'NOT_FOUND'
    ) {
      return {
        status: data.status,
        message: data.message,
        checkTime: data.checkTime || checkTime,
        participant,
      };
    }

    return {
      status: 'ERROR',
      message: data.message || 'Lỗi ghi dữ liệu lên Google Sheet',
    };
  } catch (err) {
    return {
      status: 'ERROR',
      message: err instanceof Error ? err.message : 'Lỗi kết nối mạng',
    };
  }
}

export async function clearCheckInInSheet(
  apiUrl: string,
  code: string,
  columnName: string
): Promise<boolean> {
  try {
    const res = await fetch(apiUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'clearCheckin',
        code,
        column: columnName,
      }),
    });
    const data = await res.json();
    return data.status === 'OK';
  } catch {
    return false;
  }
}

export async function saveConfigToSheet(apiUrl: string, config: SystemConfig): Promise<boolean> {
  try {
    const res = await fetch(apiUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        action: 'saveConfig',
        config,
      }),
    });
    const data = await res.json();
    return data.status === 'OK';
  } catch {
    return false;
  }
}
