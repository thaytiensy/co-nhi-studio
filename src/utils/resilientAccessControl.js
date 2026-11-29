/**
 * Resilient Access Control & High-Load Architecture Module
 * - Smart Email/URL Extraction (Tự động bóc tách Gmail từ URL, query string, text)
 * - In-memory & Local Cache with TTL (Bộ nhớ đệm chịu tải cao)
 * - Transaction Locking / Mutex (Chống click đúp, chống race-condition)
 * - Risk Assessment (Đọc rủi ro & ngăn chặn tự khóa tài khoản)
 * - Audit Trail & Trace IDs (Hệ thống ghi nhật ký kèm mã truy vết)
 * - Checkpoint & Rollback (Khôi phục trạng thái ổn định nhất)
 */

const CACHE_TTL_MS = 60 * 1000; // 60 giây bộ nhớ đệm
const AUDIT_STORAGE_KEY = 'conhi_access_audit_logs_v1';
const CHECKPOINT_STORAGE_KEY = 'conhi_access_checkpoint_v1';
const MAX_AUDIT_LOGS = 100;

// Bộ nhớ đệm cục bộ trong phiên (In-memory Cache)
const memoryCache = new Map();

// Trạng thái khóa giao dịch (Transaction Locker)
const activeLocks = new Set();

/**
 * Sinh mã truy vết chuẩn định dạng TRC-XXXXXX
 */
export function generateTraceId(prefix = 'TRC') {
  const randomPart = Math.random().toString(36).substring(2, 8).toUpperCase();
  const timePart = Date.now().toString(36).slice(-4).toUpperCase();
  return `${prefix}-${timePart}${randomPart}`;
}

/**
 * Trích xuất danh sách Gmail chuẩn từ bất kỳ đầu vào nào:
 * - Chuỗi email thuần: "ngathuyphu2@gmail.com"
 * - Đường dẫn URL: "https://co-nhi-studio.vercel.app/?email=hoangthanhtam1980%40gmail.com"
 * - Văn bản dán kèm: "Mời cô Tâm hoangthanhtam1980@gmail.com vào app"
 * - Danh sách nhiều email phân tách bởi phẩy, chấm phẩy, khoảng trắng, xuống dòng
 */
export function extractCanonicalEmails(rawInput) {
  if (typeof rawInput !== 'string') {
    return { validEmails: [], error: 'Dữ liệu nhập vào phải là chuỗi ký tự.' };
  }

  const raw = rawInput.trim();
  if (!raw) {
    return { validEmails: [], error: 'Vui lòng nhập địa chỉ Gmail hoặc liên kết được chia sẻ.' };
  }

  // Bước 1: Giải mã URL Encoding nhiều lần nếu có (xử lý %40 -> @, %2F -> /, ...)
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
    if (decoded.includes('%')) {
      decoded = decodeURIComponent(decoded);
    }
  } catch {
    // Nếu giải mã URI lỗi thì tiếp tục với chuỗi gốc
  }

  // Bước 2: Regex bóc tách tất cả các địa chỉ email
  const EMAIL_PATTERN = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/gi;
  const matches = decoded.match(EMAIL_PATTERN);

  if (!matches || matches.length === 0) {
    return {
      validEmails: [],
      error: 'Không tìm thấy địa chỉ Gmail hợp lệ trong nội dung đã nhập. Vui lòng kiểm tra lại.',
    };
  }

  // Bước 3: Làm sạch, chuyển chữ thường và loại bỏ trùng lặp
  const uniqueEmails = Array.from(
    new Set(matches.map((email) => email.trim().toLowerCase()))
  );

  return {
    validEmails: uniqueEmails,
    primaryEmail: uniqueEmails[0],
    count: uniqueEmails.length,
    error: null,
  };
}

/**
 * Khóa giao dịch (Transaction Locker) ngăn chặn click đúp / xung đột dữ liệu
 */
export async function withTransactionLock(lockKey, taskFn) {
  if (activeLocks.has(lockKey)) {
    throw new Error(`Thao tác "${lockKey}" đang được xử lý. Vui lòng không bấm liên tiếp!`);
  }

  activeLocks.add(lockKey);
  try {
    return await taskFn();
  } finally {
    activeLocks.delete(lockKey);
  }
}

/**
 * Đọc dữ liệu từ bộ nhớ đệm (Cache Getter)
 */
export function getCachedData(cacheKey) {
  const item = memoryCache.get(cacheKey);
  if (!item) return null;
  if (Date.now() > item.expiresAt) {
    memoryCache.delete(cacheKey);
    return null;
  }
  return item.data;
}

/**
 * Lưu dữ liệu vào bộ nhớ đệm (Cache Setter)
 */
export function setCachedData(cacheKey, data, ttlMs = CACHE_TTL_MS) {
  memoryCache.set(cacheKey, {
    data,
    expiresAt: Date.now() + ttlMs,
    savedAt: new Date().toISOString(),
  });
}

/**
 * Xóa một hoặc toàn bộ bộ nhớ đệm
 */
export function invalidateCache(cacheKey) {
  if (cacheKey) {
    memoryCache.delete(cacheKey);
  } else {
    memoryCache.clear();
  }
}

/**
 * Ghi nhật ký kiểm toán (Audit Trail) có gắn Trace ID
 */
export function logAccessEvent({ action, targetEmail, operator, status = 'SUCCESS', details = '' }) {
  const traceId = generateTraceId('SEC');
  const entry = {
    traceId,
    timestamp: new Date().toISOString(),
    action,
    targetEmail: String(targetEmail || '').toLowerCase(),
    operator: operator || 'Quản trị hệ thống',
    status,
    details,
  };

  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(AUDIT_STORAGE_KEY);
      const existing = raw ? JSON.parse(raw) : [];
      const updated = [entry, ...(Array.isArray(existing) ? existing : [])].slice(0, MAX_AUDIT_LOGS);
      localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Bỏ qua lỗi lưu local
    }
  }

  return entry;
}

/**
 * Lấy danh sách nhật ký kiểm toán
 */
export function getAccessAuditLogs() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(AUDIT_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

/**
 * Lưu bản sao trạng thái ổn định (Checkpoint) trước khi sửa đổi lớn
 */
export function saveStableCheckpoint(snapshotData) {
  if (typeof window === 'undefined' || !snapshotData) return;
  try {
    const checkpoint = {
      timestamp: new Date().toISOString(),
      checkpointId: generateTraceId('CHK'),
      data: snapshotData,
    };
    localStorage.setItem(CHECKPOINT_STORAGE_KEY, JSON.stringify(checkpoint));
  } catch {
    // Bỏ qua
  }
}

/**
 * Khôi phục trạng thái ổn định gần nhất (Rollback)
 */
export function getLatestStableCheckpoint() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(CHECKPOINT_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Đọc ra các nguy cơ rủi ro bảo mật trước khi thực thi
 */
export function evaluateAccessRisk({ targetEmail, currentOperatorEmail, existingList = [] }) {
  const cleanTarget = String(targetEmail || '').trim().toLowerCase();
  const cleanOperator = String(currentOperatorEmail || '').trim().toLowerCase();

  // Rủi ro 1: Tự khóa hoặc tự xóa quyền chính tài khoản đang đăng nhập
  if (cleanTarget && cleanOperator && cleanTarget === cleanOperator) {
    return {
      hasRisk: true,
      level: 'CRITICAL',
      message: 'Cảnh báo: Bạn đang thao tác trên tài khoản đang đăng nhập. Hành động này có thể làm mất phiên quản trị!',
    };
  }

  // Rủi ro 2: Thao tác vào tài khoản quản trị hệ thống gốc
  if (['thaytiensy@gmail.com', 'dotiensy.8785@gmail.com'].includes(cleanTarget)) {
    return {
      hasRisk: true,
      level: 'HIGH',
      message: `Tài khoản ${cleanTarget} là Quản trị hệ thống cấp cao nhất, luôn được bảo vệ!`,
    };
  }

  return { hasRisk: false, level: 'SAFE', message: '' };
}
