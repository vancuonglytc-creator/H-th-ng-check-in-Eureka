export type PortalRoute = 'diem-danh' | 'thi-sinh' | 'lanh-dao' | 'quan-tri';

export interface CheckInSessionConfig {
  id: string;
  /** Exact Google Sheet header name */
  columnName: string;
  /** Friendly display label shown to staff & contestants */
  label: string;
  /** Day / phase grouping for clean organization */
  group: string;
  /** Whether staff can select this session in the scanner */
  enabled: boolean;
}

export interface ContestantDisplayFieldConfig {
  id: string;
  /** Exact Google Sheet header name (or key inside participant.extra) */
  columnName: string;
  /** Label shown on contestant lookup card */
  label: string;
  /** Fallback text when cell is empty */
  emptyText: string;
  /** Whether this field is shown on the contestant view */
  enabled: boolean;
  /** Core fields cannot be deleted, only toggled/edited */
  isCore?: boolean;
}

export interface SystemConfig {
  apiUrl: string;
  eventTitle: string;
  contestantNotice: string;
  sessions: CheckInSessionConfig[];
  staffExtraFields: ContestantDisplayFieldConfig[];
  contestantExtraFields: ContestantDisplayFieldConfig[];
  /** Session column names in order for Tỉnh contestants */
  tinhTimelineColumns: string[];
  /** Session column names in order for HCM contestants */
  hcmTimelineColumns: string[];
  /** Optional admin PIN (empty string = no lock) */
  adminPin: string;
}

export interface ParticipantRecord {
  cardCode: string;
  tt?: string;
  field: string;
  lvDt?: string;
  topics: string[];
  name: string;
  unit: string;
  role: string;
  position?: string;
  gender?: string;
  birthYear?: string;
  phone?: string;
  email?: string;
  region: string; // "Tỉnh" | "HCM" | ...
  exchange1212: string; // "Có" | "Không" | ...
  bus: string; // Xe di chuyển
  examRoom: string; // Phòng thi
  hotelRoom: string; // Phòng khách sạn
  checkinCounter: string; // Quầy check in
  /** Map of exact Sheet column name -> timestamp string (empty if not checked in) */
  checkins: Record<string, string>;
  /** All raw column values from Google Sheet keyed by exact header name */
  extra: Record<string, string>;
}

export type ScanResultStatus = 'SUCCESS' | 'ALREADY_CHECKED' | 'NOT_FOUND' | 'ERROR';

export interface ScanResultPayload {
  status: ScanResultStatus;
  message: string;
  sessionColumn: string;
  sessionLabel: string;
  checkTime?: string;
  participant?: ParticipantRecord;
  syncState?: 'saving' | 'synced' | 'offline' | 'error';
  scannedAt: number;
}

export interface TimelineStepStatus {
  columnName: string;
  label: string;
  state: 'completed' | 'pending' | 'skipped';
  timestamp?: string;
  note?: string;
}
