import type { SystemConfig } from '../types/eureka';
import { APPS_SCRIPT_CODE } from './appsScriptTemplate';
import { ADMIN_PASSWORD_SHA256, ROUTE_PATHS } from './routes';

/**
 * Generates a 100% self-contained single-file `index.html` ready to be uploaded
 * directly to a GitHub repository root for GitHub Pages (zero build step needed).
 */
export function buildStandaloneGithubHtml(config: SystemConfig): string {
  const safeConfigJson = JSON.stringify(config).replace(/</g, '\\u003c');
  const safeAppsScriptJson = JSON.stringify(APPS_SCRIPT_CODE).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <title>Hệ thống Quản lý & Điểm danh VCK Euréka 28 (2026)</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <script src="https://cdn.tailwindcss.com"><\/script>
  <script src="https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js" onerror="var s=document.createElement('script');s.src='https://unpkg.com/jsqr@1.4.0/dist/jsQR.js';document.head.appendChild(s);"><\/script>
  <style>
    body { font-family: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #f8fafc; color: #0f172a; }
    .font-mono { font-family: "JetBrains Mono", ui-monospace, monospace; }
    .tabular-nums { font-variant-numeric: tabular-nums; }
  </style>
</head>
<body class="min-h-screen flex flex-col">
  <!-- TOP HEADER -->
  <header id="topHeader" class="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur border-b border-slate-200">
    <div class="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-6">
      <span class="text-base sm:text-lg font-bold tracking-tight text-[#0B3D78] whitespace-nowrap shrink-0 select-none">
        Euréka 28 · 2026
      </span>
      <nav id="desktopNav" class="hidden sm:flex items-center gap-6 h-full text-sm font-medium" style="display:none">
        <a href="#/${ROUTE_PATHS['diem-danh']}" data-nav="diem-danh" class="nav-link h-full inline-flex items-center border-b-2 border-transparent text-slate-600 hover:text-slate-900 whitespace-nowrap">Điểm danh</a>
        <a href="#/${ROUTE_PATHS['thi-sinh']}" data-nav="thi-sinh" class="nav-link h-full inline-flex items-center border-b-2 border-transparent text-slate-600 hover:text-slate-900 whitespace-nowrap">Thí sinh</a>
        <a href="#/${ROUTE_PATHS['lanh-dao']}" data-nav="lanh-dao" class="nav-link h-full inline-flex items-center border-b-2 border-transparent text-slate-600 hover:text-slate-900 whitespace-nowrap">Lãnh đạo</a>
        <a href="#/${ROUTE_PATHS['quan-tri']}" data-nav="quan-tri" class="nav-link h-full inline-flex items-center border-b-2 border-transparent text-slate-600 hover:text-slate-900 whitespace-nowrap">Quản trị</a>
      </nav>
      <button type="button" id="btnSyncTop" onclick="syncDatabase(false)" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0B3D78] hover:bg-[#082D5A] text-white text-xs font-semibold whitespace-nowrap shrink-0" style="display:none">
        Đồng bộ
      </button>
    </div>
  </header>

  <!-- MAIN VIEWPORT -->
  <main id="appRoot" class="flex-1 pb-20 sm:pb-8"></main>

  <!-- MOBILE BOTTOM NAV -->
  <nav id="mobileNav" class="sm:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 backdrop-blur border-t border-slate-200 grid grid-cols-4 text-xs font-semibold" style="display:none">
    <a href="#/${ROUTE_PATHS['diem-danh']}" data-nav="diem-danh" class="nav-link-m flex items-center justify-center text-slate-500">Điểm danh</a>
    <a href="#/${ROUTE_PATHS['thi-sinh']}" data-nav="thi-sinh" class="nav-link-m flex items-center justify-center text-slate-500">Thí sinh</a>
    <a href="#/${ROUTE_PATHS['lanh-dao']}" data-nav="lanh-dao" class="nav-link-m flex items-center justify-center text-slate-500">Lãnh đạo</a>
    <a href="#/${ROUTE_PATHS['quan-tri']}" data-nav="quan-tri" class="nav-link-m flex items-center justify-center text-slate-500">Quản trị</a>
  </nav>

  <script>
    const BAKED_CONFIG = ${safeConfigJson};
    const APPS_SCRIPT_TEMPLATE = ${safeAppsScriptJson};
    const CONFIG_KEY = "eureka28_gh_config_v1";
    const PARTICIPANTS_CACHE_KEY = "eureka28_gh_participants_cache_v1";
    const ADMIN_SESSION_KEY = "eureka28_admin_authed_v1";
    const ADMIN_PASS_HASH = "${ADMIN_PASSWORD_SHA256}";
    const ROUTE_STAFF = "${ROUTE_PATHS['diem-danh']}";
    const ROUTE_CONTESTANT = "${ROUTE_PATHS['thi-sinh']}";
    const ROUTE_LEADER = "${ROUTE_PATHS['lanh-dao']}";
    const ROUTE_ADMIN = "${ROUTE_PATHS['quan-tri']}";

    let config = loadConfig();
    let participants = loadParticipantsCache();
    let isDbLoaded = Object.keys(participants).length > 0;
    let pendingCheckins = {};
    let isSyncing = false;
    let isLegacyScript = false;
    let connectionError = "";

    // View states
    let routeKind = "root"; // "root" | "invalid" | "valid"
    let currentRoute = "";
    let isAdminAuthed = (function() { try { return sessionStorage.getItem(ADMIN_SESSION_KEY) === "1"; } catch (e) { return false; } })();
    let activeSession = null;
    let latestScan = null;
    let scanHistory = [];
    let contestantCode = "";
    let contestantNotFound = "";
    let contestantScannerOpen = true;
    let adminTab = "stats";
    let adminSessionCol = (config.sessions[0] && config.sessions[0].columnName) || "Check thẻ";
    let adminStatusFilter = "unchecked";
    let adminRegionFilter = "all";
    let adminFieldFilter = "all";
    let adminSearch = "";

    // Camera state (Direct WebRTC + Canvas + jsQR)
    let activeMediaStream = null;
    let scanLoopTimer = null;
    let camSessionToken = 0;
    let scanOffscreenCanvas = null;
    let nativeBarcodeDetector = null;
    let availableCameras = [];
    let currentCameraId = "";
    let lastCode = "";
    let lastCodeTs = 0;

    function loadParticipantsCache() {
      try {
        const raw = localStorage.getItem(PARTICIPANTS_CACHE_KEY);
        if (!raw) return {};
        const parsed = JSON.parse(raw);
        return (parsed && typeof parsed === "object" && !Array.isArray(parsed)) ? parsed : {};
      } catch (e) {
        return {};
      }
    }

    function saveParticipantsCache() {
      try { localStorage.setItem(PARTICIPANTS_CACHE_KEY, JSON.stringify(participants)); } catch (e) {}
    }

    function loadConfig() {
      try {
        const raw = localStorage.getItem(CONFIG_KEY);
        if (!raw) return JSON.parse(JSON.stringify(BAKED_CONFIG));
        const parsed = JSON.parse(raw);
        return Object.assign({}, BAKED_CONFIG, parsed);
      } catch (e) {
        return JSON.parse(JSON.stringify(BAKED_CONFIG));
      }
    }

    function saveConfigLocal() {
      try { localStorage.setItem(CONFIG_KEY, JSON.stringify(config)); } catch (e) {}
    }

    function esc(str) {
      return String(str == null ? "" : str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    }

    function norm(str) {
      return String(str || "")
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\\u0300-\\u036f]/g, "")
        .replace(/đ/g, "d");
    }

    function fieldKey(str) {
      return String(str || "")
        .replace(/\\s+/g, " ")
        .replace(/\\s*,\\s*/g, ", ")
        .replace(/\\s*-\\s*/g, " - ")
        .trim()
        .toLocaleLowerCase("vi");
    }

    function isHCM(region) {
      const n = norm(region);
      return n === "hcm" || n.includes("hcm") || n.includes("ho chi minh");
    }

    function isTinh(region) {
      const n = norm(region);
      return n === "tinh" || n.includes("tinh");
    }

    function isNoExchange(val) {
      const n = norm(val);
      return n === "khong" || n === "no" || n === "0" || n === "false" || n === "k";
    }

    function formatNowVN() {
      const now = new Date();
      const pad = n => String(n).padStart(2, "0");
      return pad(now.getHours()) + ":" + pad(now.getMinutes()) + ":" + pad(now.getSeconds()) + " " +
        pad(now.getDate()) + "/" + pad(now.getMonth() + 1) + "/" + now.getFullYear();
    }

    function getCheckinTime(p, col) {
      if (!p) return "";
      if (p.checkins && p.checkins[col]) return String(p.checkins[col]).trim();
      if (p.extra && p.extra[col]) return String(p.extra[col]).trim();
      return "";
    }

    function getFieldVal(p, col) {
      if (!p) return "";
      if (col === "Xe di chuyển") return String(p.bus || (p.extra && p.extra["Xe di chuyển"]) || "").trim();
      if (col === "Phòng thi") return String(p.examRoom || (p.extra && p.extra["Phòng thi"]) || "").trim();
      if (col === "Quầy check in") return String(p.checkinCounter || (p.extra && p.extra["Quầy check in"]) || "").trim();
      if (col === "Phòng khách sạn") return String(p.hotelRoom || (p.extra && p.extra["Phòng khách sạn"]) || "").trim();
      if (col === "Khu vực") return String(p.region || (p.extra && p.extra["Khu vực"]) || "").trim();
      if (col === "Giao lưu Eureka ngày 12/12") return String(p.exchange1212 || (p.extra && p.extra["Giao lưu Eureka ngày 12/12"]) || "").trim();
      if (col === "Số điện thoại") return String(p.phone || (p.extra && p.extra["Số điện thoại"]) || "").trim();
      if (p.extra) {
        if (p.extra[col] != null) return String(p.extra[col]).trim();
        const target = norm(col).replace(/\\s+/g, " ");
        for (const [k, v] of Object.entries(p.extra)) {
          if (norm(k).replace(/\\s+/g, " ") === target) return String(v || "").trim();
        }
      }
      return "";
    }

    const BTC_ARRANGED_SESSIONS = new Set([
      "checkin nhan ks",
      "diem danh an toi 10/12",
      "diem danh len xe sang 11/12",
      "diem danh len xe trua 11/12",
      "diem danh len xe chieu 11/12",
      "diem danh len xe chieu 11/12 (di choi)",
      "diem danh len xe ve khach san toi 11/12",
      "diem danh len xe sang 13/12"
    ]);
    const GALA_DINNER_SESSIONS = new Set(["diem danh tiec toi 11/12"]);
    const EXCHANGE_1212_SESSIONS = new Set([
      "diem danh tham quan sang 12/12",
      "diem danh ve trua 12/12"
    ]);

    function getEligibilityRule(col) {
      const nc = norm(col).replace(/\\s+/g, " ");
      if (BTC_ARRANGED_SESSIONS.has(nc) || nc.startsWith("diem danh len xe chieu 11/12")) {
        return 'Lọc theo cột "Sinh hoạt theo bố trí của BTC" = Có';
      }
      if (GALA_DINNER_SESSIONS.has(nc)) {
        return 'Lọc theo cột "Dự tiệc chiêu đãi tối 11/12" = TRUE';
      }
      if (EXCHANGE_1212_SESSIONS.has(nc)) {
        return 'Lọc theo cột "Giao lưu Eureka ngày 12/12" = Có';
      }
      return "";
    }

    function isEligibleForSession(p, col) {
      const nc = norm(col).replace(/\\s+/g, " ");
      if (BTC_ARRANGED_SESSIONS.has(nc) || nc.startsWith("diem danh len xe chieu 11/12")) {
        return norm(getFieldVal(p, "Sinh hoạt theo bố trí của BTC")) === "co";
      }
      if (GALA_DINNER_SESSIONS.has(nc)) {
        return norm(getFieldVal(p, "Dự tiệc chiêu đãi tối 11/12")) === "true";
      }
      if (EXCHANGE_1212_SESSIONS.has(nc)) {
        return norm(getFieldVal(p, "Giao lưu Eureka ngày 12/12")) === "co";
      }
      return true;
    }

    const FEE_COLS = ["2tr5", "1tr", "500k", "Free"];

    function isFeeTrackedRole(role) {
      const r = norm(role).replace(/\\s+/g, " ");
      if (!r) return false;
      return (
        r.includes("thi sinh") ||
        r.includes("gvhd") ||
        r.includes("giang vien huong dan") ||
        r.includes("dai dien don vi") ||
        r.includes("phu huynh")
      );
    }

    function getFeeStatus(p) {
      if (!p) return null;
      const role = p.role || getFieldVal(p, "Vai trò");
      if (!isFeeTrackedRole(role)) return null;

      const region = p.region || getFieldVal(p, "Khu vực");
      const hcm = isHCM(region);
      const tinh = !hcm && isTinh(region);

      const btcArranged = norm(getFieldVal(p, "Sinh hoạt theo bố trí của BTC")) === "co";
      const exchange1212 = norm(getFieldVal(p, "Giao lưu Eureka ngày 12/12")) === "co";

      let mode = null;
      if (tinh && btcArranged) mode = "tinh";
      else if (hcm && exchange1212) mode = "hcm";
      if (!mode) return null;

      const paidTiers = [];
      let hasFalse = false;
      for (const col of FEE_COLS) {
        const val = norm(getFieldVal(p, col));
        if (val === "true") paidTiers.push(col);
        else if (val === "false") hasFalse = true;
      }

      if (paidTiers.length > 0) {
        return { paid: true, label: "Đã đóng kinh phí sinh hoạt", tier: paidTiers.join(", ") };
      }
      if (hasFalse) {
        return {
          paid: false,
          label: mode === "hcm" ? "Chưa đóng kinh phí tham gia giao lưu" : "Chưa đóng kinh phí"
        };
      }
      return null;
    }

    function normalizeRecord(codeKey, raw) {
      const extra = (raw.extra && typeof raw.extra === "object") ? raw.extra : {};
      const checkins = (raw.checkins && typeof raw.checkins === "object") ? Object.assign({}, raw.checkins) : {};
      if (typeof raw.checkTime === "string" && raw.checkTime.trim() && !checkins["Check thẻ"]) {
        checkins["Check thẻ"] = raw.checkTime.trim();
      }
      let topics = [];
      if (Array.isArray(raw.topics)) {
        topics = raw.topics.map(t => String(t || "").trim()).filter(Boolean);
      } else {
        topics = [raw["Đề tài 1"] || extra["Đề tài 1"], raw["Đề tài 2"] || extra["Đề tài 2"], raw["Đề tài 3"] || extra["Đề tài 3"]]
          .map(t => String(t || "").trim()).filter(Boolean);
      }
      const cardCode = String(raw.cardCode || raw["Mã số thẻ"] || codeKey || "").trim().toUpperCase();
      return {
        cardCode,
        field: String(raw.field || raw["Lĩnh vực chính"] || extra["Lĩnh vực chính"] || "").trim(),
        topics,
        name: String(raw.name || raw["Họ và tên"] || extra["Họ và tên"] || "").trim(),
        unit: String(raw.unit || raw["Đơn vị"] || extra["Đơn vị"] || "").trim(),
        role: String(raw.role || raw["Vai trò"] || extra["Vai trò"] || "").trim(),
        phone: String(raw.phone || raw["Số điện thoại"] || extra["Số điện thoại"] || "").trim(),
        region: String(raw.region || raw["Khu vực"] || extra["Khu vực"] || "").trim(),
        exchange1212: String(raw.exchange1212 || raw["Giao lưu Eureka ngày 12/12"] || extra["Giao lưu Eureka ngày 12/12"] || "").trim(),
        bus: String(raw.bus || raw["Xe di chuyển"] || extra["Xe di chuyển"] || "").trim(),
        examRoom: String(raw.examRoom || raw["Phòng thi"] || extra["Phòng thi"] || "").trim(),
        hotelRoom: String(raw.hotelRoom || raw["Phòng khách sạn"] || extra["Phòng khách sạn"] || "").trim(),
        checkinCounter: String(raw.checkinCounter || raw["Quầy check in"] || extra["Quầy check in"] || "").trim(),
        checkins,
        extra
      };
    }

    let sharedAudioCtx = null;
    function getAudioCtx() {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        if (!sharedAudioCtx) sharedAudioCtx = new AudioCtx();
        if (sharedAudioCtx.state === "suspended") sharedAudioCtx.resume();
        return sharedAudioCtx;
      } catch (e) { return null; }
    }
    window.addEventListener("touchstart", () => getAudioCtx(), { passive: true, once: true });
    window.addEventListener("click", () => getAudioCtx(), { passive: true, once: true });

    function playTone(type) {
      try {
        const ctx = getAudioCtx();
        if (!ctx) return;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        if (type === "SUCCESS") {
          osc.type = "sine";
          osc.frequency.setValueAtTime(880, ctx.currentTime);
          osc.frequency.setValueAtTime(1174.66, ctx.currentTime + 0.08);
          gain.gain.setValueAtTime(0.22, ctx.currentTime);
          osc.start();
          osc.stop(ctx.currentTime + 0.18);
          if (typeof navigator.vibrate === "function") navigator.vibrate(90);
        } else {
          osc.type = "sawtooth";
          osc.frequency.setValueAtTime(240, ctx.currentTime);
          gain.gain.setValueAtTime(0.26, ctx.currentTime);
          osc.start();
          osc.stop(ctx.currentTime + 0.36);
          if (typeof navigator.vibrate === "function") navigator.vibrate([180, 90, 180]);
        }
      } catch (e) {}
    }

    async function syncDatabase(silent) {
      if (isSyncing && silent) return;
      const btn = document.getElementById("btnSyncTop");
      if (!silent && btn) { btn.disabled = true; btn.textContent = "Đang đồng bộ..."; }
      isSyncing = true;
      try {
        const res = await fetch(config.apiUrl, {
          method: "POST",
          redirect: "follow",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({ action: "list" })
        });
        const data = await res.json();
        if (data.status === "OK" && data.records) {
          const nextMap = {};
          let hasFull = false;
          const entries = Object.entries(data.records);
          for (const [k, v] of entries) {
            if (v && typeof v === "object") {
              if ("checkins" in v || "extra" in v || "region" in v) hasFull = true;
              const rec = normalizeRecord(k, v);
              if (rec.cardCode) nextMap[rec.cardCode] = rec;
            }
          }
          for (const key in pendingCheckins) {
            const pItem = pendingCheckins[key];
            if (pItem && nextMap[pItem.code] && !nextMap[pItem.code].checkins[pItem.col]) {
              nextMap[pItem.code].checkins[pItem.col] = pItem.time;
              nextMap[pItem.code].extra[pItem.col] = pItem.time;
            }
          }
          participants = nextMap;
          saveParticipantsCache();
          isDbLoaded = true;
          isLegacyScript = entries.length > 0 && !hasFull;
          connectionError = "";
          if (data.config && typeof data.config === "object") {
            const mergedCfg = Object.assign({}, config, data.config, { apiUrl: config.apiUrl });
            if (JSON.stringify(mergedCfg) !== JSON.stringify(config)) {
              config = mergedCfg;
              saveConfigLocal();
            }
          }
          if (!silent) {
            renderCurrentView(false);
          } else {
            refreshUiAfterSilentSync();
          }
        } else {
          connectionError = data.message || "Không tải được dữ liệu từ Google Sheet.";
        }
      } catch (err) {
        connectionError = "Lỗi kết nối mạng hoặc Apps Script chưa cấp quyền Bất kỳ ai.";
      } finally {
        isSyncing = false;
        if (btn) { btn.disabled = false; btn.textContent = "Đồng bộ"; }
      }
    }

    function refreshUiAfterSilentSync() {
      if (routeKind !== "valid") return;
      if (currentRoute === "lanh-dao" || (currentRoute === "quan-tri" && isAdminAuthed)) {
        const readOnly = currentRoute === "lanh-dao";
        if (!readOnly && adminTab !== "stats") return;
        const activeTag = document.activeElement && document.activeElement.tagName;
        if (activeTag === "INPUT" || activeTag === "TEXTAREA" || activeTag === "SELECT") return;
        const prevScrollY = window.scrollY;
        renderAdminView(readOnly);
        window.scrollTo(0, prevScrollY);
        return;
      }
      if (currentRoute === "diem-danh") {
        if (activeSession) renderStaffResultOnly();
        else renderStaffView(false);
        return;
      }
      if (currentRoute === "thi-sinh") {
        if (contestantCode && !contestantScannerOpen) renderContestantResultOnly();
      }
    }

    // --- CROSS-PLATFORM CAMERA ENGINE (DIRECT WebRTC + CANVAS + jsQR / BarcodeDetector) ---
    let activeReaderId = "";
    let activeOnDetected = null;

    function isIOS() {
      const ua = navigator.userAgent || "";
      return /iPad|iPhone|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    }

    function getNativeDetector() {
      if (isIOS() || typeof window.BarcodeDetector !== "function") return null;
      if (nativeBarcodeDetector) return nativeBarcodeDetector;
      try {
        nativeBarcodeDetector = new window.BarcodeDetector({ formats: ["qr_code"] });
        return nativeBarcodeDetector;
      } catch (e) {
        return null;
      }
    }

    function decodeCanvasJsQR(ctx, w, h) {
      if (typeof jsQR !== "function") return null;
      try {
        const imgData = ctx.getImageData(0, 0, w, h);
        const res = jsQR(imgData.data, w, h, { inversionAttempts: "attemptBoth" });
        const txt = res && res.data ? String(res.data).trim() : "";
        return txt || null;
      } catch (e) {
        return null;
      }
    }

    function stopCamera() {
      camSessionToken += 1;
      if (scanLoopTimer) {
        clearTimeout(scanLoopTimer);
        scanLoopTimer = null;
      }
      if (activeMediaStream) {
        try {
          activeMediaStream.getTracks().forEach(t => { try { t.stop(); } catch (e) {} });
        } catch (e) {}
        activeMediaStream = null;
      }
      if (activeReaderId) {
        const vid = document.getElementById(activeReaderId + "_video");
        if (vid) {
          try { vid.pause(); } catch (e) {}
          vid.srcObject = null;
        }
      }
    }

    function setCamStatusMsg(readerId, msg, isErr) {
      const box = document.getElementById(readerId + "_status");
      if (!box) return;
      if (!msg) {
        box.style.display = "none";
        box.innerHTML = "";
        return;
      }
      box.style.display = "block";
      box.className = isErr
        ? "mt-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-950 leading-relaxed"
        : "mt-2 rounded-lg bg-slate-100 px-3 py-1.5 text-xs text-slate-700";
      box.textContent = msg;
    }

    function setCamOverlay(readerId, state, errMsg) {
      const overlay = document.getElementById(readerId + "_overlay");
      const guide = document.getElementById(readerId + "_guide");
      if (guide) guide.style.display = state === "active" ? "flex" : "none";
      if (!overlay) return;
      if (state === "active") {
        overlay.style.display = "none";
        overlay.innerHTML = "";
      } else if (state === "starting") {
        overlay.style.display = "flex";
        overlay.innerHTML = '<div class="text-center px-5"><p class="text-xs sm:text-sm font-medium text-white">Đang mở camera quét QR...</p><p class="text-[11px] text-slate-400 mt-1">Vui lòng chọn “Cho phép” nếu thiết bị hỏi quyền camera.</p></div>';
      } else {
        overlay.style.display = "flex";
        overlay.innerHTML = '<div class="text-center px-4">' +
          '<p class="text-sm font-semibold text-white">Không mở được camera trực tiếp</p>' +
          '<p class="text-xs text-slate-300 mt-1 max-w-xs mx-auto leading-relaxed">' + esc(errMsg || "") + '</p>' +
          '<div class="mt-3 flex flex-wrap items-center justify-center gap-2">' +
            '<button type="button" onclick="restartActiveCam(\\'' + readerId + '\\')" class="px-3.5 py-2 rounded-lg bg-[#0B3D78] text-white text-xs font-semibold">Thử lại</button>' +
          '</div></div>';
      }
    }

    function populateCameraSelect(readerId) {
      const sel = document.getElementById(readerId + "_select");
      const wrap = document.getElementById(readerId + "_select_wrap");
      const btn = document.getElementById(readerId + "_switch_btn");
      if (btn) btn.style.display = (availableCameras && availableCameras.length > 1) ? "inline-block" : "none";
      if (!sel || !wrap) return;
      if (!availableCameras || availableCameras.length <= 1) {
        wrap.style.display = "none";
        return;
      }
      sel.innerHTML = '<option value="">Tự động (Camera sau 1x)</option>' + availableCameras.map((c, idx) =>
        '<option value="' + esc(c.deviceId) + '"' + (c.deviceId === currentCameraId ? " selected" : "") + '>' + esc(c.label || ("Camera " + (idx + 1))) + '</option>'
      ).join("");
    }

    async function refreshCameraDevices(readerId, activeTrack) {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
        const devs = await navigator.mediaDevices.enumerateDevices();
        availableCameras = devs.filter(d => d.kind === "videoinput" && d.deviceId).map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || ("Camera " + (idx + 1))
        }));
        const activeId = activeTrack && activeTrack.getSettings ? activeTrack.getSettings().deviceId : "";
        if (activeId) currentCameraId = activeId;
        populateCameraSelect(readerId);
      } catch (e) {}
    }

    window.toggleCamPicker = function(readerId) {
      const wrap = document.getElementById(readerId + "_select_wrap");
      const btn = document.getElementById(readerId + "_switch_btn");
      if (!wrap) return;
      populateCameraSelect(readerId);
      const willOpen = wrap.style.display === "none";
      wrap.style.display = willOpen ? "block" : "none";
      if (btn) btn.textContent = willOpen ? "Ẩn camera" : "Chọn camera";
    };

    window.switchCamById = function(readerId, camId) {
      if (!activeOnDetected) return;
      currentCameraId = camId || "";
      startCamera(readerId, activeOnDetected, currentCameraId);
    };

    window.restartActiveCam = function(readerId) {
      if (!activeOnDetected) return;
      startCamera(readerId, activeOnDetected, currentCameraId);
    };

    function runScanLoop(readerId, onDetected, token) {
      if (!scanOffscreenCanvas) scanOffscreenCanvas = document.createElement("canvas");
      let frameTick = 0;

      const handleHit = (txt) => {
        const clean = String(txt || "").trim();
        if (!clean) return;
        const now = Date.now();
        if (clean === lastCode && now - lastCodeTs < 2400) return;
        lastCode = clean;
        lastCodeTs = now;
        setCamStatusMsg(readerId, "", false);
        onDetected(clean);
      };

      const tick = async () => {
        if (camSessionToken !== token) return;
        const vid = document.getElementById(readerId + "_video");
        if (vid && vid.readyState >= 2 && vid.videoWidth > 0 && vid.videoHeight > 0) {
          let found = null;
          const det = getNativeDetector();
          if (det) {
            try {
              const hits = await det.detect(vid);
              if (hits && hits.length && hits[0].rawValue) {
                found = String(hits[0].rawValue).trim();
              }
            } catch (e) {
              nativeBarcodeDetector = null;
            }
          }
          if (!found && camSessionToken === token) {
            const ctx = scanOffscreenCanvas.getContext("2d", { willReadFrequently: true });
            if (ctx) {
              const vw = vid.videoWidth;
              const vh = vid.videoHeight;
              const useCrop = (frameTick % 3 === 2);
              const sw = useCrop ? Math.round(vw * 0.65) : vw;
              const sh = useCrop ? Math.round(vh * 0.65) : vh;
              const sx = Math.round((vw - sw) / 2);
              const sy = Math.round((vh - sh) / 2);
              const scale = Math.min(1, 640 / Math.max(sw, sh));
              const dw = Math.max(1, Math.round(sw * scale));
              const dh = Math.max(1, Math.round(sh * scale));
              if (scanOffscreenCanvas.width !== dw || scanOffscreenCanvas.height !== dh) {
                scanOffscreenCanvas.width = dw;
                scanOffscreenCanvas.height = dh;
              }
              ctx.drawImage(vid, sx, sy, sw, sh, 0, 0, dw, dh);
              found = decodeCanvasJsQR(ctx, dw, dh);
            }
          }
          frameTick += 1;
          if (found && camSessionToken === token) {
            handleHit(found);
          }
        }
        if (camSessionToken === token) {
          scanLoopTimer = setTimeout(tick, 110);
        }
      };

      scanLoopTimer = setTimeout(tick, 150);
    }

    async function startCamera(readerId, onDetected, forceId) {
      stopCamera();
      const token = camSessionToken;
      activeReaderId = readerId;
      activeOnDetected = onDetected;

      const vid = document.getElementById(readerId + "_video");
      if (!vid) return;

      const ios = isIOS();
      setCamStatusMsg(readerId, "", false);
      setCamOverlay(readerId, "starting", "");

      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
        setCamOverlay(
          readerId,
          "error",
          ios
            ? 'Trình duyệt trên iPhone không hỗ trợ camera trực tiếp. Hãy mở link bằng Safari hoặc nhập mã thẻ bên dưới.'
            : 'Trình duyệt chưa hỗ trợ camera trực tiếp (cần HTTPS). Hãy nhập mã thẻ bên dưới.'
        );
        return;
      }

      const explicitId = forceId && forceId !== "__AUTO__" ? forceId : "";
      const attempts = explicitId
        ? [
            { video: { deviceId: { exact: explicitId }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
            { video: { deviceId: { exact: explicitId } }, audio: false },
            { video: true, audio: false }
          ]
        : [
            { video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
            { video: { facingMode: "environment" }, audio: false },
            { video: true, audio: false }
          ];

      let stream = null;
      let lastErr = null;
      for (const c of attempts) {
        if (camSessionToken !== token) return;
        try {
          stream = await navigator.mediaDevices.getUserMedia(c);
          break;
        } catch (err) {
          lastErr = err;
          if (err && (err.name === "NotAllowedError" || err.name === "SecurityError")) break;
        }
      }

      if (camSessionToken !== token) {
        if (stream) stream.getTracks().forEach(t => t.stop());
        return;
      }

      if (!stream) {
        const msg = lastErr && lastErr.message ? lastErr.message : "";
        const errName = lastErr && lastErr.name ? lastErr.name : "";
        setCamOverlay(
          readerId,
          "error",
          (errName === "NotAllowedError" || /NotAllowedError|Permission/i.test(msg))
            ? (ios ? 'iPhone chưa cấp quyền Camera. Vào Cài đặt → Safari → Camera → Cho phép, hoặc nhập mã thẻ bên dưới.' : 'Bạn chưa cấp quyền Camera. Hãy cho phép rồi bấm Thử lại.')
            : (ios ? 'Không mở được camera trực tiếp trên iPhone (nếu mở trong Zalo/Messenger, hãy mở bằng Safari hoặc nhập mã thẻ bên dưới).' : 'Không khởi động được camera. Bạn có thể nhập mã thẻ bên dưới.')
        );
        return;
      }

      activeMediaStream = stream;
      vid.setAttribute("playsinline", "");
      vid.setAttribute("webkit-playsinline", "");
      vid.muted = true;
      vid.autoplay = true;
      vid.srcObject = stream;

      await new Promise((resolve) => {
        if (vid.readyState >= 2) { resolve(); return; }
        let done = false;
        const fin = () => { if (!done) { done = true; resolve(); } };
        vid.addEventListener("loadedmetadata", fin, { once: true });
        vid.addEventListener("canplay", fin, { once: true });
        setTimeout(fin, 1800);
      });

      if (camSessionToken !== token) return;
      try { await vid.play(); } catch (e) {}
      if (camSessionToken !== token) return;

      setCamOverlay(readerId, "active", "");

      const track = stream.getVideoTracks()[0];
      if (track) {
        try {
          if (track.getCapabilities) {
            const caps = track.getCapabilities();
            if (caps.focusMode && caps.focusMode.indexOf("continuous") !== -1) {
              track.applyConstraints({ advanced: [{ focusMode: "continuous" }] }).catch(() => {});
            }
          }
        } catch (e) {}
        refreshCameraDevices(readerId, track);
      }

      runScanLoop(readerId, onDetected, token);
    }

    function renderCamBoxInner(readerId, helperText) {
      return '<div class="relative overflow-hidden rounded-xl bg-slate-950 aspect-[4/3] sm:aspect-square max-h-[250px] sm:max-h-[340px] mx-auto w-full flex items-center justify-center">' +
          '<video id="' + readerId + '_video" playsinline webkit-playsinline muted autoplay class="w-full h-full object-cover"></video>' +
          '<div id="' + readerId + '_guide" aria-hidden="true" style="display:none" class="pointer-events-none absolute inset-0 items-center justify-center">' +
            '<div class="relative w-40 h-40 sm:w-48 sm:h-48">' +
              '<span class="absolute top-0 left-0 w-5 h-5 border-t-2 border-l-2 border-white/90 rounded-tl-md"></span>' +
              '<span class="absolute top-0 right-0 w-5 h-5 border-t-2 border-r-2 border-white/90 rounded-tr-md"></span>' +
              '<span class="absolute bottom-0 left-0 w-5 h-5 border-b-2 border-l-2 border-white/90 rounded-bl-md"></span>' +
              '<span class="absolute bottom-0 right-0 w-5 h-5 border-b-2 border-r-2 border-white/90 rounded-br-md"></span>' +
            '</div>' +
          '</div>' +
          '<div id="' + readerId + '_overlay" class="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/85 text-white"></div>' +
        '</div>' +
        '<div id="' + readerId + '_status" style="display:none"></div>' +
        '<div class="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">' +
          '<span class="flex-1 min-w-[120px]">' + esc(helperText) + '</span>' +
          '<div class="flex items-center gap-1.5 shrink-0">' +
            '<button id="' + readerId + '_switch_btn" type="button" style="display:none" onclick="toggleCamPicker(\\'' + readerId + '\\')" class="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:text-[#0B3D78] font-medium">Chọn camera</button>' +
            '<button type="button" onclick="restartActiveCam(\\'' + readerId + '\\')" class="px-2 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:text-slate-900 font-medium" title="Bật lại camera">↻</button>' +
          '</div>' +
        '</div>' +
        '<div id="' + readerId + '_select_wrap" style="display:none" class="mt-2 pt-2 border-t border-slate-100">' +
          '<select id="' + readerId + '_select" onchange="switchCamById(\\'' + readerId + '\\', this.value)" class="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-slate-50"></select>' +
        '</div>';
    }

    // --- CHECK-IN ACTION (0ms INSTANT LOCAL DISPLAY + BACKGROUND SHEET SYNC) ---
    function updateScanRecord(scanId, nextRec) {
      if (latestScan && latestScan.id === scanId) latestScan = nextRec;
      for (let i = 0; i < scanHistory.length; i++) {
        if (scanHistory[i].id === scanId) {
          scanHistory[i] = nextRec;
          break;
        }
      }
      renderStaffResultOnly();
    }

    function performCheckIn(rawCode) {
      if (!activeSession) return;
      const code = String(rawCode || "").trim().toUpperCase();
      if (!code) return;
      const sessionSnapshot = activeSession;
      const col = sessionSnapshot.columnName;
      const nowStr = formatNowVN();
      const scanId = Date.now() + "_" + Math.random();

      if (isDbLoaded) {
        const person = participants[code];
        if (!person) {
          playTone("ERROR");
          latestScan = { id: scanId, status: "NOT_FOUND", message: 'Không tìm thấy mã số thẻ "' + code + '" trong danh sách.', sessionLabel: sessionSnapshot.label };
          scanHistory.unshift(latestScan);
          if (scanHistory.length > 15) scanHistory.pop();
          renderStaffResultOnly();
          return;
        }
        const prior = getCheckinTime(person, col);
        if (prior) {
          playTone("WARN");
          latestScan = { id: scanId, status: "ALREADY_CHECKED", message: 'Cảnh báo: Đã điểm danh "' + sessionSnapshot.label + '" trước đó!', checkTime: prior, participant: person, syncText: "Đã lưu Sheet", sessionLabel: sessionSnapshot.label };
          scanHistory.unshift(latestScan);
          if (scanHistory.length > 15) scanHistory.pop();
          renderStaffResultOnly();
          return;
        }
        person.checkins[col] = nowStr;
        person.extra[col] = nowStr;
        saveParticipantsCache();
        playTone("SUCCESS");
        latestScan = { id: scanId, status: "SUCCESS", message: "Điểm danh thành công!", checkTime: nowStr, participant: person, syncText: "Đang lưu Sheet...", sessionLabel: sessionSnapshot.label };
        scanHistory.unshift(latestScan);
        if (scanHistory.length > 15) scanHistory.pop();
        renderStaffResultOnly();
      }

      const pendingKey = code + "::" + col;
      pendingCheckins[pendingKey] = { code, col, time: nowStr };

      fetch(config.apiUrl, {
        method: "POST",
        redirect: "follow",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action: "checkin", code, column: col, checkTime: nowStr })
      })
        .then(res => res.json())
        .then(data => {
          delete pendingCheckins[pendingKey];
          if (data.info) {
            participants[code] = normalizeRecord(code, data.info);
            saveParticipantsCache();
          }
          if (data.status === "SUCCESS") {
            const rec = { id: scanId, status: "SUCCESS", message: "Điểm danh thành công!", checkTime: data.checkTime || nowStr, participant: participants[code], syncText: "Đã lưu Sheet", sessionLabel: sessionSnapshot.label };
            if (isDbLoaded) updateScanRecord(scanId, rec);
            else { playTone("SUCCESS"); latestScan = rec; scanHistory.unshift(rec); renderStaffResultOnly(); }
          } else if (data.status === "ALREADY_CHECKED") {
            playTone("WARN");
            const rec = { id: scanId, status: "ALREADY_CHECKED", message: 'Cảnh báo: Đã điểm danh "' + sessionSnapshot.label + '" trước đó!', checkTime: data.checkTime, participant: participants[code], syncText: "Đã lưu Sheet", sessionLabel: sessionSnapshot.label };
            if (isDbLoaded) updateScanRecord(scanId, rec);
            else { latestScan = rec; scanHistory.unshift(rec); renderStaffResultOnly(); }
          } else {
            playTone("ERROR");
            const rec = { id: scanId, status: "NOT_FOUND", message: data.message || 'Không tìm thấy mã thẻ "' + code + '".', sessionLabel: sessionSnapshot.label };
            if (isDbLoaded) updateScanRecord(scanId, rec);
            else { latestScan = rec; scanHistory.unshift(rec); renderStaffResultOnly(); }
          }
        })
        .catch(() => {
          delete pendingCheckins[pendingKey];
          if (latestScan && latestScan.id === scanId) {
            latestScan = Object.assign({}, latestScan, { syncText: "Lỗi đồng bộ Sheet" });
            renderStaffResultOnly();
          }
        });
    }

    function buildTimeline(p) {
      const hcm = isHCM(p.region);
      const skipEx = isNoExchange(p.exchange1212 || (p.extra && p.extra["Giao lưu Eureka ngày 12/12"]));
      const labelMap = {};
      config.sessions.forEach(s => { labelMap[s.columnName] = s.label; });
      const cols = hcm ? config.hcmTimelineColumns : config.tinhTimelineColumns;
      const out = [];
      for (const col of cols) {
        const label = labelMap[col] || col;
        if (hcm && skipEx) {
          if (col === "Điểm danh về trưa 12/12") continue;
          if (col === "Điểm danh tham quan sáng 12/12") {
            out.push({ col, label, state: "skipped", note: "Không tham gia giao lưu" });
            continue;
          }
        }
        const ts = getCheckinTime(p, col);
        out.push({ col, label, state: ts ? "completed" : "pending", ts });
      }
      return out;
    }

    // --- RENDERERS ---
    function renderStaffResultHtml() {
      if (!latestScan) {
        return '<div class="bg-white border border-slate-200 rounded-2xl p-6 text-center"><h2 class="text-sm sm:text-base font-semibold text-slate-900">Sẵn sàng quét thẻ thí sinh</h2><p class="text-xs sm:text-sm text-slate-500 mt-1">Thông tin thí sinh và xác nhận thời gian điểm danh sẽ hiển thị ngay tại đây.</p></div>';
      }
      const boxCls = latestScan.status === "SUCCESS"
        ? "bg-emerald-50 border-emerald-200"
        : latestScan.status === "ALREADY_CHECKED"
        ? "bg-amber-50 border-amber-300"
        : "bg-red-50 border-red-200";
      const titleCls = latestScan.status === "SUCCESS"
        ? "text-emerald-900"
        : latestScan.status === "ALREADY_CHECKED"
        ? "text-amber-900"
        : "text-red-900";
      const p = latestScan.participant;
      let details = "";
      if (p) {
        const topicItems = p.topics.length
          ? p.topics.map((t, i) => '<li class="flex items-start gap-1.5 text-[13px] sm:text-[15px] font-semibold text-slate-900 leading-snug"><span class="font-mono text-[11px] font-bold text-[#0B3D78] mt-0.5 shrink-0">0' + (i + 1) + '.</span><span>' + esc(t) + '</span></li>').join("")
          : '<p class="text-xs text-slate-500 italic">Chưa gán thông tin đề tài</p>';
        const staffExtrasHtml = (config.staffExtraFields || []).filter(f => f.enabled).map(f => {
          const val = getFieldVal(p, f.columnName);
          if (!val && !f.emptyText) return "";
          const disp = val || f.emptyText;
          const isWide = f.columnName === "Ghi chú" || disp.length > 28;
          return '<div class="pt-2 border-t border-slate-100 min-w-0' + (isWide ? ' col-span-2' : '') + '"><dt class="text-[11px] text-slate-500">' + esc(f.label) + '</dt><dd class="text-[13px] sm:text-sm font-semibold leading-snug mt-0.5 ' + (val ? "text-slate-900" : "text-slate-500") + '">' + esc(disp) + '</dd></div>';
        }).join("");
        const fee = getFeeStatus(p);
        const feeHtml = fee
          ? (fee.paid
              ? '<div class="rounded-xl bg-emerald-100/85 border border-emerald-300 px-3 py-2 flex items-center justify-between gap-2"><div class="text-xs sm:text-sm font-bold text-emerald-900 truncate">✓ ' + esc(fee.label) + '</div>' + (fee.tier ? '<span class="text-[11px] sm:text-xs font-mono font-semibold text-emerald-800 shrink-0">Mức: ' + esc(fee.tier) + '</span>' : '') + '</div>'
              : '<div class="rounded-xl bg-red-600 px-3 py-2.5 text-white shadow-sm text-xs sm:text-sm font-bold">⚠ ' + esc(fee.label) + '</div>')
          : "";
        details =
          '<div class="mt-3 space-y-2.5 sm:space-y-3.5">' +
            '<div class="flex items-baseline justify-between gap-3">' +
              '<div class="min-w-0"><div class="text-[11px] text-slate-500">Họ và tên</div><div class="text-lg sm:text-2xl font-bold text-slate-900 leading-tight truncate">' + esc(p.name) + '</div></div>' +
              '<div class="text-right shrink-0"><div class="text-[11px] text-slate-500">Mã thẻ</div><div class="text-xl sm:text-3xl font-mono font-bold text-red-600 tabular-nums leading-tight">' + esc(p.cardCode) + '</div></div>' +
            '</div>' +
            feeHtml +
            '<div class="rounded-xl bg-white border border-sky-200 px-3 py-2.5 sm:p-3.5">' +
              '<div class="text-[11px] font-semibold text-[#0B3D78] mb-1">Đề tài dự thi (' + p.topics.length + ')</div>' +
              '<ul class="space-y-1">' + topicItems + '</ul>' +
            '</div>' +
            '<dl class="grid grid-cols-2 gap-x-3 gap-y-2 bg-white border border-slate-200 rounded-xl p-3 sm:p-3.5">' +
              '<div class="min-w-0"><dt class="text-[11px] text-slate-500">Lĩnh vực chính</dt><dd class="text-[13px] sm:text-sm font-semibold text-slate-900 leading-snug mt-0.5">' + esc(p.field || "Chưa cập nhật") + '</dd></div>' +
              '<div class="min-w-0"><dt class="text-[11px] text-slate-500">Vai trò</dt><dd class="text-[13px] sm:text-sm font-semibold text-slate-900 leading-snug mt-0.5">' + esc(p.role || "Chưa cập nhật") + '</dd></div>' +
              '<div class="col-span-2 pt-2 border-t border-slate-100"><dt class="text-[11px] text-slate-500">Đơn vị</dt><dd class="text-[13px] sm:text-sm font-semibold text-slate-900 leading-snug mt-0.5">' + esc(p.unit || "Chưa cập nhật") + '</dd></div>' +
              staffExtrasHtml +
            '</dl>' +
          '</div>';
      }
      const histHtml = scanHistory.length
        ? '<div class="mt-4 sm:mt-6 bg-white border border-slate-200 rounded-2xl p-4 sm:p-5"><h3 class="text-sm font-semibold text-slate-900 mb-2.5">Lượt quét gần đây (' + scanHistory.length + ')</h3><div class="divide-y divide-slate-100">' +
          scanHistory.slice(0, 12).map(h =>
            '<div class="py-2 flex items-center justify-between gap-3 text-sm">' +
              '<div class="min-w-0"><span class="font-mono font-bold text-red-600 mr-2">' + esc(h.participant ? h.participant.cardCode : "—") + '</span><span class="font-medium text-slate-900">' + esc(h.participant ? h.participant.name : h.message) + '</span></div>' +
              '<div class="text-xs font-mono shrink-0 ' + (h.status === "SUCCESS" ? "text-emerald-700" : "text-amber-700") + '">' + esc(h.checkTime ? h.checkTime.split(" ")[0] : h.status) + '</div>' +
            '</div>'
          ).join("") + '</div></div>'
        : "";

      return '<div class="rounded-2xl border p-3.5 sm:p-5 ' + boxCls + '">' +
        '<div class="pb-2.5 border-b border-black/10">' +
          '<h2 class="text-[15px] sm:text-base font-bold leading-snug ' + titleCls + '">' + esc(latestScan.message) + '</h2>' +
          '<div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 mt-1 text-xs text-slate-600 tabular-nums">' +
            (latestScan.checkTime ? '<span class="font-mono font-semibold text-slate-800">' + esc(latestScan.checkTime) + '</span>' : '<span></span>') +
            '<span class="text-[11px] font-medium text-slate-500">' + esc(latestScan.syncText || "") + '</span>' +
          '</div>' +
        '</div>' + details + '</div>' + histHtml;
    }

    function renderStaffResultOnly() {
      const box = document.getElementById("staffResultSlot");
      if (box) box.innerHTML = renderStaffResultHtml();
      const cntEl = document.getElementById("staffCheckedCount");
      if (cntEl && activeSession) {
        const eligible = Object.values(participants).filter(p => isEligibleForSession(p, activeSession.columnName));
        const cnt = eligible.filter(p => getCheckinTime(p, activeSession.columnName)).length;
        cntEl.textContent = cnt + " / " + eligible.length + " đã quét";
      }
    }

    function renderStaffView(restartCam) {
      const root = document.getElementById("appRoot");
      const list = Object.values(participants);
      const enabled = config.sessions.filter(s => s.enabled);

      if (!activeSession) {
        stopCamera();
        const groups = {};
        enabled.forEach(s => {
          const g = s.group || "Khác";
          if (!groups[g]) groups[g] = [];
          groups[g].push(s);
        });
        let html = '<div class="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">' +
          '<div class="mb-6"><p class="text-xs text-slate-500">Cán bộ điểm danh · ' + list.length + ' thí sinh trong hệ thống</p>' +
          '<h1 class="text-2xl sm:text-3xl font-bold text-slate-900 mt-1">Chọn mục điểm danh để mở camera quét QR</h1></div>';
        for (const [gName, items] of Object.entries(groups)) {
          html += '<section class="mb-8"><div class="pb-2 mb-3 border-b border-slate-200 flex justify-between"><h2 class="text-sm font-semibold text-slate-800">' + esc(gName) + '</h2><span class="text-xs text-slate-500">' + items.length + ' mục</span></div>' +
            '<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">';
          items.forEach(s => {
            const eligible = list.filter(p => isEligibleForSession(p, s.columnName));
            const checked = eligible.filter(p => getCheckinTime(p, s.columnName)).length;
            const pct = eligible.length ? Math.round((checked / eligible.length) * 100) : 0;
            html += '<button type="button" onclick="selectSession(\\'' + esc(s.id) + '\\')" class="text-left bg-white border border-slate-200 hover:border-[#0B3D78] rounded-xl p-4 transition-colors min-h-[84px] flex flex-col justify-between">' +
              '<div class="text-[15px] font-semibold text-slate-900">' + esc(s.label) + '</div>' +
              '<div class="mt-3"><div class="flex justify-between text-xs text-slate-500 tabular-nums mb-1"><span>Đã điểm danh: <strong class="text-slate-800">' + checked + '</strong> / ' + eligible.length + '</span><span>' + pct + '%</span></div>' +
              '<div class="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden"><div class="h-full bg-[#0B3D78]" style="width:' + pct + '%"></div></div></div>' +
            '</button>';
          });
          html += '</div></section>';
        }
        html += '</div>';
        root.innerHTML = html;
        return;
      }

      const activeEligible = list.filter(p => isEligibleForSession(p, activeSession.columnName));
      const checked = activeEligible.filter(p => getCheckinTime(p, activeSession.columnName)).length;
      root.innerHTML =
        '<div class="max-w-7xl mx-auto px-3 sm:px-6 py-3 sm:py-5">' +
          '<div class="flex items-center justify-between gap-2 pb-3 mb-3.5 sm:pb-4 sm:mb-5 border-b border-slate-200">' +
            '<div class="min-w-0"><div class="text-[11px] sm:text-xs text-slate-500 truncate">' + esc(activeSession.group) + ' · <span id="staffCheckedCount" class="font-semibold text-slate-700 tabular-nums">' + checked + ' / ' + activeEligible.length + ' đã quét</span></div>' +
            '<h1 class="text-base sm:text-2xl font-bold text-slate-900 mt-0.5 truncate">' + esc(activeSession.label) + '</h1></div>' +
            '<button type="button" onclick="clearSession()" class="px-3 sm:px-4 py-2 min-h-[40px] sm:min-h-[44px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-800 whitespace-nowrap shrink-0">← Đổi mục</button>' +
          '</div>' +
          '<div class="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">' +
            '<div class="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-3 sm:p-4">' +
              renderCamBoxInner("staffReader", "Hỗ trợ iPhone (iOS), Android & Webcam.") +
              '<form onsubmit="event.preventDefault(); const i=document.getElementById(\\'staffManual\\'); if(i.value.trim()){ performCheckIn(i.value.trim()); i.value=\\'\\'; }" class="mt-2.5 pt-2.5 border-t border-slate-100 flex gap-2">' +
                '<input id="staffManual" type="text" placeholder="Nhập mã thẻ (VD: E28001)..." class="flex-1 px-3 py-2 min-h-[42px] text-sm font-mono font-semibold uppercase border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:outline-none focus:border-[#0B3D78]" />' +
                '<button type="submit" class="px-4 py-2 min-h-[42px] rounded-xl bg-[#0B3D78] text-white text-sm font-semibold shrink-0">Điểm danh</button>' +
              '</form>' +
            '</div>' +
            '<div id="staffResultSlot" class="lg:col-span-7">' + renderStaffResultHtml() + '</div>' +
          '</div>' +
        '</div>';

      if (restartCam) {
        startCamera("staffReader", (code) => performCheckIn(code));
      }
    }

    window.selectSession = function(id) {
      activeSession = config.sessions.find(s => s.id === id) || null;
      latestScan = null;
      renderStaffView(true);
    };

    window.clearSession = function() {
      activeSession = null;
      latestScan = null;
      renderStaffView(false);
    };

    // --- CONTESTANT VIEW ---
    function lookupContestant(raw) {
      const code = String(raw || "").trim().toUpperCase();
      if (!code) return;
      if (participants[code]) {
        stopCamera();
        playTone("SUCCESS");
        contestantCode = code;
        contestantNotFound = "";
        contestantScannerOpen = false;
        renderContestantView(false);
      } else {
        playTone("ERROR");
        contestantCode = "";
        contestantNotFound = code;
        renderContestantResultOnly();
      }
    }

    window.toggleContestantScanner = function() {
      if (contestantScannerOpen) {
        stopCamera();
        contestantScannerOpen = false;
        renderContestantView(false);
      } else {
        lastCode = "";
        lastCodeTs = 0;
        contestantNotFound = "";
        contestantScannerOpen = true;
        renderContestantView(true);
      }
    };

    function renderContestantResultHtml() {
      const p = contestantCode ? participants[contestantCode] : null;
      if (contestantNotFound && !p) {
        return '<div class="max-w-md mx-auto rounded-2xl bg-red-50 border border-red-200 p-3.5 text-red-900"><h2 class="text-sm font-bold">Không tìm thấy mã số thẻ "' + esc(contestantNotFound) + '"</h2><p class="text-xs mt-0.5">Vui lòng kiểm tra lại mã thẻ hoặc nhấn Đồng bộ.</p></div>';
      }
      if (!p) {
        return "";
      }

      const regionLabel = isHCM(p.region) ? "TP.HCM" : (p.region || "Tỉnh");
      const topicsHtml = p.topics.length
        ? p.topics.map((t, i) => '<li class="flex items-start gap-1.5 text-[13px] sm:text-[15px] font-semibold text-slate-900 leading-snug"><span class="font-mono text-[11px] font-bold text-[#0B3D78] mt-0.5 shrink-0">0' + (i + 1) + '.</span><span>' + esc(t) + '</span></li>').join("")
        : '<p class="text-xs text-slate-500 italic">Chưa gán thông tin đề tài</p>';

      const extraFieldsHtml = config.contestantExtraFields.filter(f => f.enabled).map(f => {
        const val = getFieldVal(p, f.columnName);
        if (!val && !f.emptyText) return "";
        const disp = val || f.emptyText;
        const isWide = f.columnName === "Ghi chú" || disp.length > 28;
        return '<div class="pt-2 border-t border-slate-100 min-w-0' + (isWide ? ' col-span-2' : '') + '"><dt class="text-[11px] text-slate-500">' + esc(f.label) + '</dt><dd class="text-[13px] sm:text-sm font-semibold leading-snug mt-0.5 ' + (val ? "text-slate-900" : "text-slate-500") + '">' + esc(disp) + '</dd></div>';
      }).join("");

      const steps = buildTimeline(p);
      const done = steps.filter(s => s.state === "completed").length;
      const req = steps.filter(s => s.state !== "skipped").length;
      const pct = req ? Math.round((done / req) * 100) : 0;

      const stepsHtml = steps.map(s => {
        const icon = s.state === "completed"
          ? '<span class="text-emerald-600 font-bold text-xs shrink-0">✓</span>'
          : s.state === "skipped"
          ? '<span class="text-slate-400 font-bold text-xs shrink-0">−</span>'
          : '<span class="text-slate-300 font-bold text-xs shrink-0">○</span>';
        const badge = s.state === "completed"
          ? '<span class="text-[11px] sm:text-xs font-mono font-semibold text-emerald-700 tabular-nums">' + esc(s.ts) + '</span>'
          : s.state === "skipped"
          ? '<span class="text-[11px] font-medium text-slate-500">Không tham gia</span>'
          : '<span class="text-[11px] text-slate-400">Chưa quét</span>';
        return '<li class="py-2 flex items-baseline justify-between gap-2 border-b border-slate-100 last:border-0">' +
          '<div class="flex items-baseline gap-2 min-w-0">' + icon + '<div class="text-[13px] sm:text-sm font-semibold leading-snug ' + (s.state === "skipped" ? "text-slate-500" : "text-slate-900") + '">' + esc(s.label) + '</div></div>' +
          '<div class="text-right shrink-0">' + badge + '</div></li>';
      }).join("");

      return '<div class="space-y-3.5 sm:space-y-5">' +
        '<section class="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-5">' +
          '<div class="flex items-start justify-between gap-2.5 pb-3 border-b border-slate-200">' +
            '<div class="min-w-0"><div class="text-[11px] text-slate-500 truncate">' + esc(p.role || "Thí sinh") + ' · Khu vực ' + esc(regionLabel) + '</div>' +
            '<h2 class="text-lg sm:text-2xl font-bold text-slate-900 leading-tight mt-0.5 truncate">' + esc(p.name) + '</h2>' +
            '<p class="text-xs sm:text-sm text-slate-600 mt-0.5 leading-snug">' + esc(p.unit) + '</p></div>' +
            '<div class="text-right shrink-0"><div class="text-[11px] text-slate-500">Mã thẻ</div><div class="text-xl sm:text-3xl font-mono font-bold text-red-600 tabular-nums leading-tight">' + esc(p.cardCode) + '</div></div>' +
          '</div>' +
          '<div class="mt-3 rounded-xl bg-sky-50/75 border border-sky-200 px-3 py-2.5 sm:p-3.5">' +
            '<div class="flex flex-wrap items-center justify-between gap-1 mb-1"><span class="text-[11px] font-semibold text-[#0B3D78]">Đề tài dự thi (' + p.topics.length + ')</span><span class="text-[11px] text-slate-600">Lĩnh vực: <strong class="text-slate-900">' + esc(p.field || "Chưa cập nhật") + '</strong></span></div>' +
            '<ul class="space-y-1">' + topicsHtml + '</ul>' +
          '</div>' +
          '<dl class="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 pt-2.5 border-t border-slate-100">' +
            '<div class="min-w-0"><dt class="text-[11px] text-slate-500">Lĩnh vực chính</dt><dd class="text-[13px] sm:text-sm font-semibold text-slate-900 leading-snug mt-0.5">' + esc(p.field || "Chưa cập nhật") + '</dd></div>' +
            '<div class="min-w-0"><dt class="text-[11px] text-slate-500">Vai trò</dt><dd class="text-[13px] sm:text-sm font-semibold text-slate-900 leading-snug mt-0.5">' + esc(p.role || "Chưa cập nhật") + '</dd></div>' +
            extraFieldsHtml +
          '</dl>' +
        '</section>' +
        '<section class="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-5">' +
          '<div class="flex items-baseline justify-between gap-2 pb-2.5 border-b border-slate-200">' +
            '<div><h3 class="text-sm sm:text-base font-bold text-slate-900">Tiến trình điểm danh</h3><p class="text-[11px] text-slate-500">Khu vực <strong class="text-slate-700">' + esc(regionLabel) + '</strong></p></div>' +
            '<span class="text-xs sm:text-sm font-semibold text-[#0B3D78] tabular-nums shrink-0">' + done + ' / ' + req + ' chặng (' + pct + '%)</span>' +
          '</div>' +
          '<div class="mt-2.5 mb-2.5 w-full h-1.5 rounded-full bg-slate-100 overflow-hidden"><div class="h-full bg-emerald-600" style="width:' + pct + '%"></div></div>' +
          '<ol>' + stepsHtml + '</ol>' +
        '</section></div>';
    }

    function renderContestantResultOnly() {
      const slot = document.getElementById("contestantResultSlot");
      if (slot) slot.innerHTML = renderContestantResultHtml();
    }

    function renderContestantView(restartCam) {
      const root = document.getElementById("appRoot");
      const hasPerson = Boolean(contestantCode && participants[contestantCode]);
      const showCam = contestantScannerOpen || !hasPerson;
      if (!showCam) stopCamera();

      const notice = config.contestantNotice
        ? '<div class="mb-3.5 rounded-xl bg-sky-50 border border-sky-200 px-3.5 py-2.5 text-xs sm:text-sm text-sky-950"><strong class="text-[#0B3D78]">Thông báo BTC: </strong>' + esc(config.contestantNotice) + '</div>'
        : "";
      const actionBtns = hasPerson
        ? '<div class="flex items-center gap-1.5 shrink-0">' +
            '<button type="button" onclick="syncDatabase(false)" class="px-2.5 sm:px-3.5 py-2 min-h-[38px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-medium whitespace-nowrap">Cập nhật</button>' +
            '<button type="button" onclick="toggleContestantScanner()" class="px-3 sm:px-3.5 py-2 min-h-[38px] rounded-xl bg-[#0B3D78] text-white text-xs sm:text-sm font-semibold whitespace-nowrap">' + (showCam ? "Đóng camera" : "Quét thẻ khác") + '</button>' +
          '</div>'
        : "";
      const camBox = showCam
        ? '<div class="mb-4 max-w-md mx-auto bg-white border border-slate-200 rounded-2xl p-3 sm:p-4">' +
            renderCamBoxInner("contestantReader", "Camera tự tắt ngay khi nhận diện xong.") +
            '<form onsubmit="event.preventDefault(); const i=document.getElementById(\\'contestantManual\\'); if(i.value.trim()){ lookupContestant(i.value.trim()); i.value=\\'\\'; }" class="mt-2.5 pt-2.5 border-t border-slate-100 flex gap-2">' +
              '<input id="contestantManual" type="text" placeholder="Nhập mã thẻ của bạn (VD: E28001)..." class="flex-1 px-3 py-2 min-h-[40px] text-sm font-mono font-semibold uppercase border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:outline-none focus:border-[#0B3D78]" />' +
              '<button type="submit" class="px-4 py-2 min-h-[40px] rounded-xl bg-[#0B3D78] text-white text-sm font-semibold shrink-0">Xem</button>' +
            '</form>' +
          '</div>'
        : "";

      root.innerHTML =
        '<div class="max-w-4xl mx-auto px-3 sm:px-6 py-3 sm:py-6">' +
          '<div class="mb-3.5 sm:mb-5 flex flex-wrap items-center justify-between gap-2 pb-3 sm:pb-4 border-b border-slate-200">' +
            '<div class="min-w-0"><p class="text-[11px] sm:text-xs text-slate-500 truncate">Cổng tra cứu thí sinh · VCK Euréka 28 (2026)</p><h1 class="text-lg sm:text-2xl font-bold text-slate-900 mt-0.5 truncate">Tra cứu thông tin & Tiến trình</h1></div>' +
            actionBtns +
          '</div>' +
          notice +
          camBox +
          '<div id="contestantResultSlot">' + renderContestantResultHtml() + '</div>' +
        '</div>';
      if (showCam && restartCam) {
        startCamera("contestantReader", (code) => lookupContestant(code));
      }
    }

    // --- ADMIN VIEW ---
    function exportAdminCsv(mode) {
      const list = Object.values(participants).filter(p => {
        if (!isEligibleForSession(p, adminSessionCol)) return false;
        const ts = getCheckinTime(p, adminSessionCol);
        if (adminRegionFilter === "hcm" && !isHCM(p.region)) return false;
        if (adminRegionFilter === "tinh" && isHCM(p.region)) return false;
        if (adminFieldFilter !== "all" && fieldKey(p.field) !== adminFieldFilter) return false;
        if (mode === "checked") return ts !== "";
        if (mode === "unchecked") return ts === "";
        return true;
      });
      const headers = ["Mã số thẻ","Họ và tên","Đơn vị","Vai trò","Lĩnh vực chính","Đề tài","Khu vực","SĐT","Phòng thi","Xe di chuyển","Trạng thái (" + adminSessionCol + ")","Thời gian"];
      const escCsv = v => { const s = String(v == null ? "" : v); return /["\\n\\r,]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
      const lines = [headers.map(escCsv).join(",")].concat(list.map(p => {
        const ts = getCheckinTime(p, adminSessionCol);
        return [p.cardCode, p.name, p.unit, p.role, p.field, p.topics.join(" | "), p.region, p.phone, p.examRoom, p.bus || "Tự túc di chuyển", ts ? "Đã điểm danh" : "Chưa điểm danh", ts].map(escCsv).join(",");
      }));
      const blob = new Blob(["\\uFEFF" + lines.join("\\r\\n")], { type: "text/csv;charset=utf-8;" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "eureka28_" + norm(adminSessionCol).replace(/[^a-z0-9]+/g, "-") + "_" + mode + ".csv";
      a.click();
    }

    function renderAdminView(readOnly) {
      const isReadOnly = Boolean(readOnly);
      stopCamera();
      const root = document.getElementById("appRoot");
      const list = Object.values(participants);
      const q = norm(adminSearch);
      const fieldMap = new Map();
      const countUp = s => Array.from(s).filter(ch => ch !== ch.toLocaleLowerCase("vi")).length;
      let hcmCount = 0;
      let tinhCount = 0;
      list.forEach(p => {
        if (isHCM(p.region)) hcmCount += 1;
        else tinhCount += 1;
        const cleaned = String(p.field || "").replace(/\\s+/g, " ").trim();
        if (!cleaned) return;
        const k = fieldKey(cleaned);
        const prev = fieldMap.get(k);
        if (!prev || countUp(cleaned) > countUp(prev)) fieldMap.set(k, cleaned);
      });
      const uniqueFields = Array.from(fieldMap.entries())
        .map(([key, label]) => ({ key, label }))
        .sort((a, b) => a.label.localeCompare(b.label, "vi"));

      const filtered = list.filter(p => {
        if (!isEligibleForSession(p, adminSessionCol)) return false;
        const ts = getCheckinTime(p, adminSessionCol);
        if (adminStatusFilter === "checked" && !ts) return false;
        if (adminStatusFilter === "unchecked" && ts) return false;
        if (adminRegionFilter === "hcm" && !isHCM(p.region)) return false;
        if (adminRegionFilter === "tinh" && isHCM(p.region)) return false;
        if (adminFieldFilter !== "all" && fieldKey(p.field) !== adminFieldFilter) return false;
        if (q && !norm(p.cardCode + " " + p.name + " " + p.unit + " " + p.topics.join(" ")).includes(q)) return false;
        return true;
      });

      const base = window.location.origin + window.location.pathname;
      const effectiveTab = isReadOnly ? "stats" : adminTab;
      const rerenderCall = isReadOnly ? "renderAdminView(true)" : "renderAdminView(false)";
      const tabBtn = (id, label) => '<button type="button" onclick="adminTab=\\'' + id + '\\'; renderAdminView(false);" class="px-3.5 py-2 text-sm font-semibold rounded-lg ' + (effectiveTab === id ? "bg-white text-slate-900 shadow-sm" : "text-slate-600") + '">' + label + '</button>';

      let body = "";
      if (effectiveTab === "stats") {
        let activeSessionLabel = adminSessionCol;
        let activeEligibleCnt = 0;
        let activeCheckedCnt = 0;
        const cards = config.sessions.map(s => {
          const eligible = list.filter(p => isEligibleForSession(p, s.columnName));
          const c = eligible.filter(p => getCheckinTime(p, s.columnName)).length;
          const pct = eligible.length ? Math.round((c / eligible.length) * 100) : 0;
          const active = s.columnName === adminSessionCol;
          if (active) {
            activeSessionLabel = s.label;
            activeEligibleCnt = eligible.length;
            activeCheckedCnt = c;
          }
          const rule = getEligibilityRule(s.columnName);
          return '<button type="button" onclick="adminSessionCol=\\'' + esc(s.columnName) + '\\'; ' + rerenderCall + ';" class="text-left p-3 rounded-xl border ' + (active ? "border-[#0B3D78] bg-sky-50" : "border-slate-200 bg-white") + '">' +
            '<div class="flex justify-between text-sm font-semibold"><span>' + esc(s.label) + '</span><span class="font-mono tabular-nums">' + c + '/' + eligible.length + '</span></div>' +
            (rule ? '<div class="text-[11px] text-slate-500 mt-0.5 truncate">' + esc(rule) + '</div>' : '') +
            '<div class="mt-2 w-full h-1.5 bg-slate-100 rounded-full overflow-hidden"><div class="h-full ' + (active ? "bg-[#0B3D78]" : "bg-emerald-600") + '" style="width:' + pct + '%"></div></div>' +
          '</button>';
        }).join("");

        const activeUncheckedCnt = Math.max(0, activeEligibleCnt - activeCheckedCnt);
        const activePct = activeEligibleCnt ? Math.round((activeCheckedCnt / activeEligibleCnt) * 100) : 0;
        const kpiStrip =
          '<div class="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">' +
            '<div class="bg-white border border-slate-200 rounded-xl p-4">' +
              '<div class="text-xs font-medium text-slate-500">Tổng số thí sinh / đại biểu</div>' +
              '<div class="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums mt-1">' + list.length.toLocaleString("vi-VN") + '</div>' +
              '<div class="text-xs text-slate-500 mt-1 tabular-nums">Tỉnh: ' + tinhCount + ' · HCM: ' + hcmCount + '</div>' +
            '</div>' +
            '<div class="bg-white border border-slate-200 rounded-xl p-4">' +
              '<div class="text-xs font-medium text-slate-500">Mục đang theo dõi</div>' +
              '<div class="text-base font-bold text-[#0B3D78] mt-1.5 leading-snug">' + esc(activeSessionLabel) + '</div>' +
              '<div class="text-xs text-slate-500 mt-1 tabular-nums">Diện thống kê: ' + activeEligibleCnt.toLocaleString("vi-VN") + ' người</div>' +
            '</div>' +
            '<div class="bg-white border border-slate-200 rounded-xl p-4">' +
              '<div class="text-xs font-medium text-slate-500">Đã điểm danh mục này</div>' +
              '<div class="text-2xl sm:text-3xl font-bold text-emerald-700 tabular-nums mt-1">' + activeCheckedCnt.toLocaleString("vi-VN") + '</div>' +
              '<div class="text-xs text-slate-500 mt-1 tabular-nums">Đạt ' + activePct + '% trên ' + activeEligibleCnt.toLocaleString("vi-VN") + ' người</div>' +
            '</div>' +
            '<div class="bg-white border border-slate-200 rounded-xl p-4">' +
              '<div class="text-xs font-medium text-slate-500">Chưa điểm danh mục này</div>' +
              '<div class="text-2xl sm:text-3xl font-bold text-red-600 tabular-nums mt-1">' + activeUncheckedCnt.toLocaleString("vi-VN") + '</div>' +
              '<div class="text-xs text-slate-500 mt-1">Sẵn sàng xuất danh sách rà soát</div>' +
            '</div>' +
          '</div>';

        const rowsHtml = filtered.slice(0, 200).map(p => {
          const ts = getCheckinTime(p, adminSessionCol);
          return '<tr class="border-b border-slate-100 hover:bg-slate-50 text-sm">' +
            '<td class="py-2.5 px-4 font-mono font-bold text-red-600 whitespace-nowrap">' + esc(p.cardCode) + '</td>' +
            '<td class="py-2.5 px-4"><div class="font-semibold text-slate-900">' + esc(p.name) + '</div><div class="text-xs text-slate-500">' + esc(p.unit) + '</div></td>' +
            '<td class="py-2.5 px-4 text-xs text-slate-600">' + esc(p.region || "—") + '</td>' +
            '<td class="py-2.5 px-4 text-xs whitespace-nowrap">' + (ts ? '<span class="font-mono font-semibold text-emerald-700">' + esc(ts) + '</span>' : '<span class="font-semibold text-red-600">Chưa điểm danh</span>') + '</td>' +
          '</tr>';
        }).join("");

        const activeRule = getEligibilityRule(adminSessionCol);
        body =
          kpiStrip +
          '<div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 mb-6">' + cards + '</div>' +
          '<div class="bg-white border border-slate-200 rounded-2xl overflow-hidden">' +
            '<div class="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">' +
              '<div><div class="font-bold text-slate-900">Chi tiết: ' + esc(activeSessionLabel) + ' (' + filtered.length + ' thí sinh)</div>' +
              (activeRule ? '<div class="text-xs text-slate-500 mt-0.5">' + esc(activeRule) + '</div>' : '') + '</div>' +
              '<div class="flex flex-wrap gap-2">' +
                '<button type="button" onclick="exportAdminCsv(\\'unchecked\\')" class="px-3 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold">Xuất chưa điểm danh (.csv)</button>' +
                '<button type="button" onclick="exportAdminCsv(\\'checked\\')" class="px-3 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold">Xuất đã điểm danh (.csv)</button>' +
                '<button type="button" onclick="exportAdminCsv(\\'all\\')" class="px-3 py-2 rounded-lg border border-slate-300 text-slate-800 text-xs font-semibold">Xuất toàn bộ</button>' +
              '</div>' +
            '</div>' +
            '<div class="p-4 border-b border-slate-100 flex flex-wrap gap-2">' +
              '<select onchange="adminStatusFilter=this.value; ' + rerenderCall + ';" class="px-3 py-2 text-xs border border-slate-200 rounded-lg">' +
                '<option value="unchecked"' + (adminStatusFilter==="unchecked"?" selected":"") + '>Chưa điểm danh</option>' +
                '<option value="checked"' + (adminStatusFilter==="checked"?" selected":"") + '>Đã điểm danh</option>' +
                '<option value="all"' + (adminStatusFilter==="all"?" selected":"") + '>Tất cả trạng thái</option>' +
              '</select>' +
              '<select onchange="adminRegionFilter=this.value; ' + rerenderCall + ';" class="px-3 py-2 text-xs border border-slate-200 rounded-lg">' +
                '<option value="all"' + (adminRegionFilter==="all"?" selected":"") + '>Tất cả khu vực</option>' +
                '<option value="tinh"' + (adminRegionFilter==="tinh"?" selected":"") + '>Khu vực Tỉnh</option>' +
                '<option value="hcm"' + (adminRegionFilter==="hcm"?" selected":"") + '>Khu vực TP.HCM</option>' +
              '</select>' +
              '<select onchange="adminFieldFilter=this.value; ' + rerenderCall + ';" class="px-3 py-2 text-xs border border-slate-200 rounded-lg max-w-[200px]">' +
                '<option value="all"' + (adminFieldFilter==="all"?" selected":"") + '>Tất cả lĩnh vực (' + uniqueFields.length + ')</option>' +
                uniqueFields.map(f => '<option value="' + esc(f.key) + '"' + (adminFieldFilter===f.key?" selected":"") + '>' + esc(f.label) + '</option>').join("") +
              '</select>' +
              '<input type="text" value="' + esc(adminSearch) + '" oninput="adminSearch=this.value; ' + rerenderCall + ';" placeholder="Tìm mã thẻ, họ tên, đơn vị..." class="flex-1 min-w-[200px] px-3 py-2 text-xs border border-slate-200 rounded-lg" />' +
            '</div>' +
            '<div class="overflow-x-auto"><table class="w-full text-left"><thead><tr class="bg-slate-50 border-b border-slate-200 text-xs text-slate-600"><th class="py-2.5 px-4">Mã thẻ</th><th class="py-2.5 px-4">Họ tên / Đơn vị</th><th class="py-2.5 px-4">Khu vực</th><th class="py-2.5 px-4">Trạng thái</th></tr></thead><tbody>' +
            (rowsHtml || '<tr><td colspan="4" class="py-8 text-center text-sm text-slate-500">Không có dữ liệu phù hợp.</td></tr>') +
            '</tbody></table></div></div>';
      } else if (effectiveTab === "config") {
        const sList = config.sessions.map((s, idx) =>
          '<label class="flex items-center gap-2.5 py-2 border-b border-slate-100 text-sm"><input type="checkbox" ' + (s.enabled ? "checked" : "") + ' onchange="config.sessions[' + idx + '].enabled=this.checked; saveConfigLocal();" class="w-4 h-4 accent-[#0B3D78]" /><span>' + esc(s.label) + '</span></label>'
        ).join("");
        const sfList = (config.staffExtraFields || []).map((f, idx) =>
          '<label class="flex items-center gap-2.5 py-2 border-b border-slate-100 text-sm"><input type="checkbox" ' + (f.enabled ? "checked" : "") + ' onchange="config.staffExtraFields[' + idx + '].enabled=this.checked; saveConfigLocal();" class="w-4 h-4 accent-[#0B3D78]" /><span>' + esc(f.label) + ' <span class="text-xs text-slate-400">(' + esc(f.columnName) + ')</span></span></label>'
        ).join("");
        const fList = config.contestantExtraFields.map((f, idx) =>
          '<label class="flex items-center gap-2.5 py-2 border-b border-slate-100 text-sm"><input type="checkbox" ' + (f.enabled ? "checked" : "") + ' onchange="config.contestantExtraFields[' + idx + '].enabled=this.checked; saveConfigLocal();" class="w-4 h-4 accent-[#0B3D78]" /><span>' + esc(f.label) + ' <span class="text-xs text-slate-400">(' + esc(f.columnName) + ')</span></span></label>'
        ).join("");
        body =
          '<div class="grid grid-cols-1 lg:grid-cols-2 gap-6">' +
            '<div class="space-y-6">' +
              '<div class="bg-white border border-slate-200 rounded-2xl p-5"><h2 class="font-bold text-slate-900 mb-3">1. Mục điểm danh (Cán bộ)</h2>' + sList + '</div>' +
              '<div class="bg-white border border-slate-200 rounded-2xl p-5"><h2 class="font-bold text-slate-900 mb-3">2. Trường hiển thị thêm (Người điểm danh)</h2>' + sfList + '</div>' +
            '</div>' +
            '<div class="bg-white border border-slate-200 rounded-2xl p-5"><h2 class="font-bold text-slate-900 mb-3">3. Trường hiển thị thêm (Thí sinh)</h2>' +
              '<div class="mb-3"><label class="text-xs font-semibold text-slate-700">Thông báo BTC cho thí sinh</label><input type="text" value="' + esc(config.contestantNotice || "") + '" onchange="config.contestantNotice=this.value; saveConfigLocal();" class="mt-1 w-full px-3 py-2 text-xs border border-slate-200 rounded-lg" /></div>' +
              fList +
              '<button type="button" onclick="pushConfigRemote()" class="mt-4 px-4 py-2.5 rounded-xl bg-[#0B3D78] text-white text-xs font-semibold">Lưu cấu hình lên Google Sheet</button>' +
            '</div>' +
          '</div>';
      } else {
        body =
          '<div class="space-y-6">' +
            '<div class="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">' +
              '<h2 class="font-bold text-slate-900">Đường link phân quyền chính xác (sai 1 ký tự sẽ bị chặn)</h2>' +
              '<div class="text-xs font-mono bg-slate-50 p-3 rounded-lg border border-slate-200">Thí sinh: ' + esc(base + "#/" + ROUTE_CONTESTANT) + '</div>' +
              '<div class="text-xs font-mono bg-slate-50 p-3 rounded-lg border border-slate-200">Cán bộ điểm danh: ' + esc(base + "#/" + ROUTE_STAFF) + '</div>' +
              '<div class="text-xs font-mono bg-slate-50 p-3 rounded-lg border border-slate-200">Lãnh đạo theo dõi (chỉ xem thống kê): ' + esc(base + "#/" + ROUTE_LEADER) + '</div>' +
              '<div class="text-xs font-mono bg-slate-50 p-3 rounded-lg border border-slate-200">Quản trị BTC (có mật khẩu): ' + esc(base + "#/" + ROUTE_ADMIN) + '</div>' +
            '</div>' +
            '<div class="bg-white border border-slate-200 rounded-2xl p-5">' +
              '<div class="flex justify-between items-center mb-3"><h2 class="font-bold text-slate-900">Mã Google Apps Script (Code.gs)</h2><button type="button" onclick="navigator.clipboard.writeText(APPS_SCRIPT_TEMPLATE); this.textContent=\\'Đã copy!\\';" class="px-3.5 py-2 rounded-lg bg-[#0B3D78] text-white text-xs font-semibold">Copy Code.gs</button></div>' +
              '<pre class="p-4 rounded-xl bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto max-h-80"><code>' + esc(APPS_SCRIPT_TEMPLATE) + '</code></pre>' +
            '</div>' +
          '</div>';
      }

      const headerActions = isReadOnly
        ? ""
        : '<div class="flex flex-wrap items-center gap-2">' +
            '<div class="flex gap-1 p-1 bg-slate-100 rounded-xl">' + tabBtn("stats", "Thống kê & Xuất DS") + tabBtn("config", "Cấu hình") + tabBtn("deploy", "Link & Code.gs") + '</div>' +
            '<button type="button" onclick="logoutAdmin()" class="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-red-50 hover:text-red-700 text-xs font-semibold text-slate-600">Đăng xuất</button>' +
          '</div>';

      root.innerHTML =
        '<div class="max-w-7xl mx-auto px-4 sm:px-6 py-6">' +
          '<div class="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 mb-6 border-b border-slate-200">' +
            '<div><p class="text-xs text-slate-500">' + (isReadOnly ? 'Ban Lãnh đạo · Theo dõi tiến độ VCK Euréka 28 (2026)' : 'Ban Tổ chức · VCK Euréka 28 (2026)') + '</p>' +
            '<h1 class="text-2xl font-bold text-slate-900 mt-1">' + (isReadOnly ? 'Bảng theo dõi & Thống kê điểm danh' : 'Quản trị & Thống kê điểm danh') + '</h1></div>' +
            headerActions +
          '</div>' +
          (connectionError ? '<div class="mb-5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900">' + esc(connectionError) + '</div>' : '') +
          body +
        '</div>';
    }

    window.pushConfigRemote = async function() {
      saveConfigLocal();
      try {
        await fetch(config.apiUrl, {
          method: "POST",
          redirect: "follow",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({ action: "saveConfig", config })
        });
      } catch (e) {}
    };

    async function sha256Hex(str) {
      const data = new TextEncoder().encode(str);
      const buf = await crypto.subtle.digest("SHA-256", data);
      return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
    }

    window.handleAdminLogin = async function(e) {
      e.preventDefault();
      const input = document.getElementById("adminPassInput");
      const errEl = document.getElementById("adminPassErr");
      const val = input ? input.value : "";
      if (!val) {
        if (errEl) { errEl.textContent = "Vui lòng nhập mật khẩu quản trị."; errEl.classList.remove("hidden"); }
        return;
      }
      const digest = await sha256Hex(val);
      if (digest === ADMIN_PASS_HASH) {
        try { sessionStorage.setItem(ADMIN_SESSION_KEY, "1"); } catch (err) {}
        isAdminAuthed = true;
        window.location.hash = "#/" + ROUTE_ADMIN;
        parseLocation();
        renderCurrentView(true);
        if (!isDbLoaded) syncDatabase(false);
      } else {
        if (errEl) { errEl.textContent = "Mật khẩu không chính xác. Vui lòng thử lại."; errEl.classList.remove("hidden"); }
      }
    };

    window.logoutAdmin = function() {
      try { sessionStorage.removeItem(ADMIN_SESSION_KEY); } catch (e) {}
      isAdminAuthed = false;
      window.location.hash = "#/" + ROUTE_ADMIN;
      parseLocation();
      renderCurrentView(false);
    };

    function renderAdminLoginView() {
      stopCamera();
      const root = document.getElementById("appRoot");
      root.innerHTML =
        '<div class="min-h-[calc(100vh-56px)] flex items-center justify-center px-4 py-10">' +
          '<div class="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">' +
            '<h1 class="text-xl font-bold text-slate-900">Đăng nhập Quản trị BTC</h1>' +
            '<p class="text-sm text-slate-600 mt-1.5">Vui lòng nhập mật khẩu quản trị để truy cập bảng điều khiển thống kê và cấu hình VCK Euréka 28.</p>' +
            '<form onsubmit="handleAdminLogin(event)" class="mt-6 space-y-4">' +
              '<div><label class="block text-xs font-semibold text-slate-700 mb-1.5">Mật khẩu quản trị</label>' +
              '<input id="adminPassInput" type="password" autofocus placeholder="Nhập mật khẩu..." class="w-full px-3.5 py-2.5 min-h-[44px] text-sm border border-slate-300 rounded-xl bg-slate-50 focus:bg-white focus:outline-none focus:border-[#0B3D78]" /></div>' +
              '<div id="adminPassErr" class="hidden rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-800"></div>' +
              '<button type="submit" class="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0B3D78] hover:bg-[#082D5A] text-white text-sm font-semibold">Xác nhận đăng nhập</button>' +
            '</form>' +
          '</div>' +
        '</div>';
    }

    function renderRootGateView() {
      stopCamera();
      const root = document.getElementById("appRoot");
      root.innerHTML =
        '<div class="min-h-[calc(100vh-56px)] flex items-center justify-center px-4 py-10">' +
          '<div class="w-full max-w-lg bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 text-center">' +
            '<p class="text-xs font-medium text-slate-500">Vòng Chung kết Giải thưởng SVNCKH Euréka lần thứ 28 — 2026</p>' +
            '<h1 class="text-2xl font-bold text-slate-900 mt-1.5">Hệ thống Quản lý & Điểm danh thí sinh</h1>' +
            '<p class="text-sm text-slate-600 mt-2.5 leading-relaxed">Vui lòng mở đúng đường dẫn riêng biệt do Ban Tổ chức cung cấp cho Cán bộ điểm danh hoặc Thí sinh dự thi.</p>' +
            '<div class="mt-6 pt-5 border-t border-slate-100">' +
              '<button type="button" onclick="renderAdminLoginView()" class="px-5 py-2.5 min-h-[44px] rounded-xl bg-[#0B3D78] hover:bg-[#082D5A] text-white text-sm font-semibold">Đăng nhập Quản trị BTC</button>' +
            '</div>' +
          '</div>' +
        '</div>';
    }

    function renderInvalidRouteView() {
      stopCamera();
      const root = document.getElementById("appRoot");
      root.innerHTML =
        '<div class="min-h-[calc(100vh-56px)] flex items-center justify-center px-4 py-10">' +
          '<div class="w-full max-w-md bg-white border border-red-200 rounded-2xl p-6 sm:p-8 text-center">' +
            '<h1 class="text-xl font-bold text-red-700">Đường dẫn không hợp lệ</h1>' +
            '<p class="text-sm text-slate-600 mt-2 leading-relaxed">Địa chỉ bạn vừa truy cập không tồn tại hoặc đã nhập sai ký tự. Vui lòng kiểm tra lại đúng đường link do Ban Tổ chức cung cấp.</p>' +
          '</div>' +
        '</div>';
    }

    function parseLocation() {
      const hash = window.location.hash || "";
      if (hash === "" || hash === "#" || hash === "#/") {
        routeKind = "root";
        currentRoute = "";
        return;
      }
      if (!hash.startsWith("#/")) {
        routeKind = "invalid";
        currentRoute = "";
        return;
      }
      const rest = hash.slice(2);
      const qIdx = rest.indexOf("?");
      const exactPath = qIdx === -1 ? rest : rest.slice(0, qIdx);
      const queryStr = qIdx === -1 ? "" : rest.slice(qIdx + 1);
      const hp = new URLSearchParams(queryStr);

      if (exactPath === ROUTE_STAFF && queryStr === "") {
        routeKind = "valid";
        currentRoute = "diem-danh";
        return;
      }
      if (exactPath === ROUTE_CONTESTANT) {
        for (const k of hp.keys()) {
          if (k !== "code") { routeKind = "invalid"; currentRoute = ""; return; }
        }
        const code = hp.get("code") || "";
        if (code) contestantCode = code.trim().toUpperCase();
        routeKind = "valid";
        currentRoute = "thi-sinh";
        return;
      }
      if (exactPath === ROUTE_LEADER && queryStr === "") {
        routeKind = "valid";
        currentRoute = "lanh-dao";
        return;
      }
      if (exactPath === ROUTE_ADMIN && queryStr === "") {
        routeKind = "valid";
        currentRoute = "quan-tri";
        return;
      }
      routeKind = "invalid";
      currentRoute = "";
    }

    function isAuthorizedDataRoute() {
      return routeKind === "valid" && (currentRoute === "diem-danh" || currentRoute === "thi-sinh" || currentRoute === "lanh-dao" || (currentRoute === "quan-tri" && isAdminAuthed));
    }

    function updateNavUi() {
      const dNav = document.getElementById("desktopNav");
      const mNav = document.getElementById("mobileNav");
      const syncBtn = document.getElementById("btnSyncTop");
      const showSwitcher = isAdminAuthed && routeKind === "valid";
      if (dNav) dNav.style.display = showSwitcher ? "" : "none";
      if (mNav) mNav.style.display = showSwitcher ? "" : "none";
      if (syncBtn) syncBtn.style.display = isAuthorizedDataRoute() ? "" : "none";
      document.querySelectorAll(".nav-link").forEach(a => {
        const active = a.getAttribute("data-nav") === currentRoute;
        a.className = "nav-link h-full inline-flex items-center border-b-2 whitespace-nowrap " +
          (active ? "border-[#0B3D78] text-[#0B3D78] font-semibold" : "border-transparent text-slate-600 hover:text-slate-900");
      });
      document.querySelectorAll(".nav-link-m").forEach(a => {
        const active = a.getAttribute("data-nav") === currentRoute;
        a.className = "nav-link-m flex items-center justify-center " + (active ? "text-[#0B3D78]" : "text-slate-500");
      });
    }

    function renderCurrentView(restartCam) {
      updateNavUi();
      if (routeKind === "root") { renderRootGateView(); return; }
      if (routeKind === "invalid") { renderInvalidRouteView(); return; }
      if (currentRoute === "diem-danh") renderStaffView(restartCam);
      else if (currentRoute === "thi-sinh") renderContestantView(restartCam);
      else if (currentRoute === "lanh-dao") renderAdminView(true);
      else if (currentRoute === "quan-tri") {
        if (!isAdminAuthed) renderAdminLoginView();
        else renderAdminView(false);
      }
    }

    window.addEventListener("hashchange", () => {
      parseLocation();
      renderCurrentView(true);
      if (isAuthorizedDataRoute() && !isDbLoaded) syncDatabase(false);
    });

    let autoSyncTimer = null;
    function scheduleAutoSync() {
      if (autoSyncTimer) clearTimeout(autoSyncTimer);
      const delay = (currentRoute === "lanh-dao" || (currentRoute === "quan-tri" && isAdminAuthed)) ? 5000 : 10000;
      autoSyncTimer = setTimeout(async () => {
        if (isAuthorizedDataRoute() && !document.hidden) {
          await syncDatabase(true);
        }
        scheduleAutoSync();
      }, delay);
    }

    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && isAuthorizedDataRoute()) {
        syncDatabase(true);
      }
    });

    window.onload = function() {
      parseLocation();
      renderCurrentView(true);
      if (isAuthorizedDataRoute()) syncDatabase(false);
      scheduleAutoSync();
    };
  <\/script>
</body>
</html>`;
}
