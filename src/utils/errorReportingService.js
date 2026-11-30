import { addDoc, collection, deleteDoc, doc, getDocs, limit, orderBy, query, serverTimestamp } from 'firebase/firestore';
import { db } from './firebaseClient.js';
import { getActiveUserScope } from './userWorkspaceService.js';

const COLLECTION_NAME = 'errorReports';
const MAX_FIELD_LENGTH = 1500;
const MAX_REPORTS_PER_SESSION = 20;

const reportedSignatures = new Set();
let reportedCount = 0;

function truncate(value, max = MAX_FIELD_LENGTH) {
  const str = String(value || '');
  return str.length > max ? str.slice(0, max) : str;
}

// Tự động gửi báo cáo lỗi thực tế gặp phải trong lúc người dùng sử dụng về cho Admin,
// giới hạn số lượng & khử trùng lặp trong 1 phiên để tránh spam khi lỗi lặp lại liên tục.
export async function reportError({ message, stack, context, severity = 'runtime' } = {}) {
  if (!db || !message) return;

  const signature = `${severity}:${truncate(message, 200)}`;
  if (reportedSignatures.has(signature) || reportedCount >= MAX_REPORTS_PER_SESSION) return;
  reportedSignatures.add(signature);
  reportedCount += 1;

  try {
    await addDoc(collection(db, COLLECTION_NAME), {
      message: truncate(message),
      stack: truncate(stack, 2000),
      context: truncate(context, 300),
      severity: truncate(severity, 40),
      pageUrl: typeof window !== 'undefined' ? truncate(window.location.href, 300) : '',
      userAgent: typeof navigator !== 'undefined' ? truncate(navigator.userAgent, 300) : '',
      userEmail: truncate(getActiveUserScope() || 'khach', 200),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Không hiển thị lỗi gửi báo cáo cho người dùng, tránh gây thêm phiền nhiễu khi đang gặp sự cố.
  }
}

// Lắng nghe lỗi JS chưa được bắt và Promise bị reject trên toàn trang để tự động báo về Admin.
export function initGlobalErrorReporting() {
  if (typeof window === 'undefined' || window.__conhiErrorReportingInit) return;
  window.__conhiErrorReportingInit = true;

  window.addEventListener('error', (event) => {
    reportError({
      message: event?.error?.message || event?.message || 'Lỗi JavaScript không xác định',
      stack: event?.error?.stack,
      context: 'window.onerror',
      severity: 'window',
    });
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event?.reason;
    reportError({
      message: reason?.message || String(reason || 'Promise bị từ chối không rõ nguyên nhân'),
      stack: reason?.stack,
      context: 'unhandledrejection',
      severity: 'promise',
    });
  });
}

export async function fetchRecentErrorReports(maxCount = 50) {
  if (!db) return [];
  try {
    const snap = await getDocs(
      query(collection(db, COLLECTION_NAME), orderBy('createdAt', 'desc'), limit(maxCount))
    );
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  } catch {
    return [];
  }
}

export async function deleteErrorReport(id) {
  if (!db || !id) return { success: false };
  try {
    await deleteDoc(doc(db, COLLECTION_NAME, id));
    return { success: true };
  } catch (err) {
    return { success: false, error: err?.message };
  }
}

export async function clearAllErrorReports(ids) {
  const results = await Promise.all((ids || []).map((id) => deleteErrorReport(id)));
  return results.every((r) => r.success);
}
