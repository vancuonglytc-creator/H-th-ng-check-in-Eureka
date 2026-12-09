export const APPS_SCRIPT_CODE = `/**
 * Google Apps Script - Hệ thống Điểm danh & Tra cứu VCK Euréka lần thứ 28 (2026)
 * Hướng dẫn triển khai:
 * 1. Mở Google Sheet danh sách thí sinh -> Tiện ích mở rộng -> Apps Script
 * 2. Dán toàn bộ mã này vào Code.gs và đổi SHEET_NAME nếu tên sheet khác
 * 3. Triển khai -> Tạo bản triển khai mới -> Ứng dụng web
 *    - Thực thi dưới dạng: Tôi (Me)
 *    - Quyền truy cập: Bất kỳ ai (Anyone)
 * 4. Copy URL Web App (.../exec) dán vào mục Quản trị -> Kết nối Google Sheet
 */

const SHEET_NAME = ""; // Để trống sẽ tự động lấy Sheet đầu tiên (sheets[0])
const CONFIG_SHEET_NAME = "_EurekaConfig";

const CHECKIN_COLUMNS = [
  "Check thẻ",
  "Checkin nhận KS",
  "Điểm danh ăn tối 10/12",
  "Điểm danh lên xe sáng 11/12",
  "Điểm danh dự thi 11/12",
  "Điểm danh lên xe trưa 11/12",
  "Điểm danh lên xe chiều 11/12 (đi chơi)",
  "Điểm danh tiệc tối 11/12",
  "Điểm danh lên xe về khách sạn tối 11/12",
  "Điểm danh tham quan sáng 12/12",
  "Điểm danh về trưa 12/12",
  "Điểm danh lên xe sáng 13/12",
  "Checkin lễ tổng kết"
];

function getMainSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (SHEET_NAME) {
    const found = ss.getSheetByName(SHEET_NAME);
    if (found) return found;
  }
  return ss.getSheets()[0];
}

function normalizeHeader_(h) {
  return String(h || "").trim();
}

function formatNowVN_() {
  const now = new Date();
  return Utilities.formatDate(now, "Asia/Ho_Chi_Minh", "HH:mm:ss dd/MM/yyyy");
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function buildRecord_(headers, row) {
  const raw = {};
  for (let i = 0; i < headers.length; i++) {
    const key = headers[i];
    if (!key) continue;
    const val = row[i];
    raw[key] = val === null || val === undefined ? "" : String(val).trim();
  }

  const cardCode = (raw["Mã số thẻ"] || "").toUpperCase();
  if (!cardCode) return null;

  const topics = [raw["Đề tài 1"], raw["Đề tài 2"], raw["Đề tài 3"]]
    .filter(function(t) { return t && t.length > 0; });

  const checkins = {};
  for (let c = 0; c < headers.length; c++) {
    const h = headers[c];
    if (
      CHECKIN_COLUMNS.indexOf(h) !== -1 ||
      h.indexOf("Điểm danh") === 0 ||
      h.indexOf("Checkin") === 0 ||
      h.indexOf("Check thẻ") === 0
    ) {
      checkins[h] = raw[h] || "";
    }
  }

  return {
    cardCode: cardCode,
    tt: raw["TT"] || "",
    field: raw["Lĩnh vực chính"] || "",
    lvDt: raw["LV - ĐT"] || "",
    topics: topics,
    name: raw["Họ và tên"] || "",
    unit: raw["Đơn vị"] || "",
    role: raw["Vai trò"] || "",
    position: raw["Chức vụ"] || "",
    gender: raw["Giới tính"] || "",
    birthYear: raw["Năm sinh"] || "",
    phone: raw["Số điện thoại"] || "",
    email: raw["Email"] || "",
    region: raw["Khu vực"] || "",
    exchange1212: raw["Giao lưu Eureka ngày 12/12"] || "",
    bus: raw["Xe di chuyển"] || "",
    examRoom: raw["Phòng thi"] || "",
    hotelRoom: raw["Phòng khách sạn"] || "",
    checkinCounter: raw["Quầy check in"] || "",
    checkTime: raw["Check thẻ"] || "",
    checkins: checkins,
    extra: raw
  };
}

function doGet(e) {
  return handleList_();
}

function doPost(e) {
  try {
    const body = e && e.postData && e.postData.contents
      ? JSON.parse(e.postData.contents)
      : {};
    const action = body.action || (body.code ? "checkin" : "list");

    if (action === "list") {
      return handleList_();
    }
    if (action === "checkin") {
      return handleCheckIn_(body);
    }
    if (action === "clearCheckin") {
      return handleClearCheckIn_(body);
    }
    if (action === "getConfig") {
      return handleGetConfig_();
    }
    if (action === "saveConfig") {
      return handleSaveConfig_(body.config);
    }

    return jsonOut_({ status: "ERROR", message: "Hành động không hợp lệ: " + action });
  } catch (err) {
    return jsonOut_({ status: "ERROR", message: String(err) });
  }
}

function handleList_() {
  const sheet = getMainSheet_();
  const data = sheet.getDataRange().getDisplayValues();
  if (data.length < 2) {
    return jsonOut_({ status: "OK", records: {}, headers: [] });
  }

  const headers = data[0].map(normalizeHeader_);
  const records = {};

  for (let r = 1; r < data.length; r++) {
    const rec = buildRecord_(headers, data[r]);
    if (rec) {
      records[rec.cardCode] = rec;
    }
  }

  let savedConfig = null;
  try {
    const rawCfg = PropertiesService.getScriptProperties().getProperty("EUREKA_CONFIG");
    if (rawCfg) savedConfig = JSON.parse(rawCfg);
  } catch (err) {}

  return jsonOut_({
    status: "OK",
    records: records,
    headers: headers,
    config: savedConfig,
    updatedAt: formatNowVN_()
  });
}

function handleCheckIn_(body) {
  const code = String(body.code || "").trim().toUpperCase();
  const columnName = String(body.column || "Check thẻ").trim();
  const checkTime = String(body.checkTime || "").trim() || formatNowVN_();

  if (!code) {
    return jsonOut_({ status: "ERROR", message: "Thiếu mã số thẻ" });
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);

  try {
    const sheet = getMainSheet_();
    const data = sheet.getDataRange().getDisplayValues();
    if (data.length < 2) {
      return jsonOut_({ status: "NOT_FOUND", message: "Danh sách trống" });
    }

    const headers = data[0].map(normalizeHeader_);
    const codeColIdx = headers.indexOf("Mã số thẻ");
    const targetColIdx = headers.indexOf(columnName);

    if (codeColIdx === -1) {
      return jsonOut_({ status: "ERROR", message: "Không tìm thấy cột 'Mã số thẻ' trong Sheet" });
    }
    if (targetColIdx === -1) {
      return jsonOut_({
        status: "ERROR",
        message: "Không tìm thấy cột '" + columnName + "' trong Google Sheet"
      });
    }

    for (let r = 1; r < data.length; r++) {
      const rowCode = String(data[r][codeColIdx] || "").trim().toUpperCase();
      if (rowCode === code) {
        const existingVal = String(data[r][targetColIdx] || "").trim();
        const record = buildRecord_(headers, data[r]);

        if (existingVal !== "") {
          return jsonOut_({
            status: "ALREADY_CHECKED",
            message: "Thí sinh đã điểm danh mục này trước đó",
            column: columnName,
            checkTime: existingVal,
            info: record
          });
        }

        // Ghi ngày giờ điểm danh vào đúng ô của cột tương ứng
        sheet.getRange(r + 1, targetColIdx + 1).setValue(checkTime);
        data[r][targetColIdx] = checkTime;
        const updatedRecord = buildRecord_(headers, data[r]);

        return jsonOut_({
          status: "SUCCESS",
          message: "Điểm danh thành công",
          column: columnName,
          checkTime: checkTime,
          info: updatedRecord
        });
      }
    }

    return jsonOut_({
      status: "NOT_FOUND",
      message: "Không tìm thấy mã số thẻ '" + code + "' trong danh sách"
    });
  } finally {
    lock.releaseLock();
  }
}

function handleClearCheckIn_(body) {
  const code = String(body.code || "").trim().toUpperCase();
  const columnName = String(body.column || "").trim();
  if (!code || !columnName) {
    return jsonOut_({ status: "ERROR", message: "Thiếu mã thẻ hoặc cột cần xóa" });
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const sheet = getMainSheet_();
    const data = sheet.getDataRange().getDisplayValues();
    const headers = data[0].map(normalizeHeader_);
    const codeColIdx = headers.indexOf("Mã số thẻ");
    const targetColIdx = headers.indexOf(columnName);

    if (codeColIdx === -1 || targetColIdx === -1) {
      return jsonOut_({ status: "ERROR", message: "Không tìm thấy cột tương ứng" });
    }

    for (let r = 1; r < data.length; r++) {
      if (String(data[r][codeColIdx] || "").trim().toUpperCase() === code) {
        sheet.getRange(r + 1, targetColIdx + 1).setValue("");
        return jsonOut_({ status: "OK", message: "Đã hủy điểm danh" });
      }
    }
    return jsonOut_({ status: "NOT_FOUND", message: "Không tìm thấy mã thẻ" });
  } finally {
    lock.releaseLock();
  }
}

function handleGetConfig_() {
  const raw = PropertiesService.getScriptProperties().getProperty("EUREKA_CONFIG");
  return jsonOut_({ status: "OK", config: raw ? JSON.parse(raw) : null });
}

function handleSaveConfig_(config) {
  if (!config) return jsonOut_({ status: "ERROR", message: "Thiếu cấu hình" });
  PropertiesService.getScriptProperties().setProperty("EUREKA_CONFIG", JSON.stringify(config));
  return jsonOut_({ status: "OK", message: "Đã lưu cấu hình lên hệ thống" });
}
`;
