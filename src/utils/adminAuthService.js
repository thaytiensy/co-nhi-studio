import { GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth';
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, firebaseConfigured } from './firebaseClient.js';
import { AUTH_ROLES, isValidUserSession, validateEmail } from '../contracts/authContract.js';
import {
  getLocalSharedGmails, saveLocalSharedGmails,
  getLocalSubAdmins, saveLocalSubAdmins,
  getCurrentSession, saveCurrentSession,
  getCurrentAuthToken, saveCurrentAuthToken,
  syncAllLocalAccountsToAdmin,
} from './localAuthStore.js';
import {
  extractCanonicalEmails,
  withTransactionLock,
  getCachedData,
  setCachedData,
  invalidateCache,
  logAccessEvent,
  getAccessAuditLogs,
  saveStableCheckpoint,
  getLatestStableCheckpoint,
  evaluateAccessRisk,
  generateTraceId,
} from './resilientAccessControl.js';

export const ROLES = AUTH_ROLES;
export {
  getCurrentSession, saveCurrentSession,
  getCurrentAuthToken, saveCurrentAuthToken,
  extractCanonicalEmails, getAccessAuditLogs,
  generateTraceId,
};

const ACCESS_COLLECTION = 'userAccess';
const ADMIN_COLLECTION = 'adminRoles';
const CACHE_KEY_UNIFIED_ACCOUNTS = 'conhi_unified_accounts_cache';
const MASTER_ADMIN_EMAILS = ['thaytiensy@gmail.com', 'dotiensy.8785@gmail.com'];

const ACCESS_ERRORS = {
  'auth/network-request-failed': 'Không kết nối được dịch vụ Google/Firebase. Kiểm tra mạng rồi thử lại.',
  'auth/popup-closed-by-user': 'Cửa sổ đăng nhập Google đã đóng trước khi hoàn tất.',
  'auth/popup-blocked': 'Trình duyệt đã chặn cửa sổ bật lên Google. Vui lòng cho phép popup rồi thử lại.',
  'permission-denied': 'Google đã xác thực nhưng Firestore từ chối đọc hoặc cập nhật quyền.',
};

export function getAccessErrorMessage(error) {
  const code = error?.code;
  if (code && ACCESS_ERRORS[code]) return ACCESS_ERRORS[code];
  return error?.message || 'Không thể xác thực quyền truy cập.';
}

function makeSession(email, role, uid, title = '', isAnon = false, authMethod = 'google') {
  const isOwner = role === ROLES.SUPER_ADMIN;
  const isSubAdmin = role === ROLES.SUB_ADMIN || true; // Tất cả đều có quyền admin
  return {
    uid: uid || `usr-${Date.now()}`,
    email,
    name: email,
    role: isOwner ? ROLES.SUPER_ADMIN : ROLES.SUB_ADMIN,
    adminTitle: title || (isOwner ? 'Quản trị hệ thống' : 'Quản trị viên'),
    isAnonymous: isAnon,
    authMethod,
    canShareGmail: true,
    canManageRoles: true,
    canEditApp: true,
  };
}

export async function resolveCurrentSession(user) {
  const email = (user?.email || '').trim().toLowerCase();
  if (!user || !email) return null;

  if (firebaseConfigured && db) {
    try {
      const adminSnap = await getDoc(doc(db, ADMIN_COLLECTION, email));
      if (adminSnap.exists() && adminSnap.data()?.active) {
        const d = adminSnap.data();
        return makeSession(email, d.role || ROLES.SUB_ADMIN, user.uid, d.title, d.role === ROLES.SUPER_ADMIN, 'google');
      }
      const accessSnap = await getDoc(doc(db, ACCESS_COLLECTION, email));
      if (accessSnap.exists() && accessSnap.data()?.active) {
        // Tự động nâng thành quyền Admin
        return makeSession(email, ROLES.SUB_ADMIN, user.uid, 'Quản trị viên', false, 'google');
      }
    } catch {}
  }

  // Fallback kiểm tra danh sách local
  const localAdmins = getLocalSubAdmins();
  const found = localAdmins.find(a => (a.email || '').toLowerCase() === email);
  if (found && found.active !== false) {
    return makeSession(email, ROLES.SUB_ADMIN, user.uid, found.title || 'Quản trị viên', false, 'google');
  }

  return null;
}

export async function exchangeServerAuth(payload, fetchImpl = globalThis.fetch) {
  if (typeof fetchImpl !== 'function') {
    return { success: false, message: 'Trình duyệt không hỗ trợ kết nối xác thực máy chủ.' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetchImpl('/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return {
        success: false,
        status: response.status,
        message: data?.error || `Xác thực thất bại (mã ${response.status}).`,
      };
    }
    if (!isValidUserSession(data?.session) || typeof data?.token !== 'string' || !data.token.trim()) {
      return { success: false, message: 'Phản hồi xác thực từ máy chủ không hợp lệ.' };
    }
    saveCurrentSession(data.session);
    saveCurrentAuthToken(data.token);
    return { success: true, session: data.session, token: data.token };
  } catch (error) {
    if (error?.name === 'AbortError') {
      return { success: false, message: 'Máy chủ xác thực phản hồi quá lâu. Vui lòng thử lại.' };
    }
    return { success: false, message: 'Không thể kết nối máy chủ xác thực. Vui lòng kiểm tra mạng.' };
  } finally {
    clearTimeout(timer);
  }
}

export async function loginAccess(credentialEmail = '', password = '', fetchImpl = globalThis.fetch) {
  const cleanInput = (credentialEmail || '').trim().toLowerCase();
  if (cleanInput) {
    const val = validateEmail(cleanInput);
    if (!val.valid) {
      return { success: false, message: val.error || 'Địa chỉ Gmail không đúng định dạng!' };
    }
    if (!password || !String(password).trim()) {
      return {
        success: false,
        message: 'Giáo viên và Quản trị viên vui lòng bấm "Đăng Nhập Bằng Google" để xác thực an toàn. Đăng nhập bằng mật khẩu chỉ dành cho Quản trị hệ thống.',
      };
    }
    return exchangeServerAuth({
      mode: 'admin_password',
      email: val.email,
      password: String(password),
    }, fetchImpl);
  }

  if (!firebaseConfigured || !auth) {
    return { success: false, message: 'Hệ thống đăng nhập Google chưa sẵn sàng. Vui lòng thử lại sau hoặc dùng cổng Quản trị viên.' };
  }

  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account', login_hint: '' });
  try {
    const result = await signInWithPopup(auth, provider);
    const idToken = await result.user.getIdToken();
    const verified = await exchangeServerAuth({ mode: 'google', idToken }, fetchImpl);
    if (!verified.success) {
      await signOut(auth).catch(() => {});
      throw new Error(verified.message || 'Tài khoản Google này chưa có quyền hoạt động trong Cọ Nhí Studio.');
    }
    return verified;
  } catch (error) {
    throw new Error(getAccessErrorMessage(error));
  }
}

export async function logoutAdmin() {
  saveCurrentSession(null);
  saveCurrentAuthToken(null);
  invalidateCache();
  if (typeof window !== 'undefined') {
    localStorage.setItem('conhi_explicit_logout', 'true');
    sessionStorage.setItem('conhi_explicit_logout', 'true');
  }
  if (auth?.currentUser) await signOut(auth).catch(() => {});
}

/**
 * Lấy danh sách tài khoản phân quyền hợp nhất (Unified Access Accounts)
 * Có bộ nhớ đệm (Cache) chịu tải cao và đồng bộ 100% quyền Admin
 */
export async function getUnifiedAccounts(forceRefresh = false) {
  if (!forceRefresh) {
    const cached = getCachedData(CACHE_KEY_UNIFIED_ACCOUNTS);
    if (cached) return cached;
  }

  // Đảm bảo đồng bộ local
  syncAllLocalAccountsToAdmin();

  let remoteAdmins = [];
  let remoteAccess = [];
  if (firebaseConfigured && db) {
    try {
      const [adminSnap, accessSnap] = await Promise.all([
        getDocs(collection(db, ADMIN_COLLECTION)),
        getDocs(collection(db, ACCESS_COLLECTION)),
      ]);
      if (!adminSnap.empty) {
        remoteAdmins = adminSnap.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() }));
      }
      if (!accessSnap.empty) {
        remoteAccess = accessSnap.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() }));
      }
    } catch {}
  }

  const localSubAdmins = getLocalSubAdmins();
  const localShared = getLocalSharedGmails();

  const accountMap = new Map();

  // Nạp super_admin
  const currentSession = getCurrentSession();
  for (const masterEmail of MASTER_ADMIN_EMAILS) {
    accountMap.set(masterEmail, {
      id: `admin-master-${masterEmail}`,
      email: masterEmail,
      role: ROLES.SUPER_ADMIN,
      title: 'Quản trị hệ thống (Chủ sở hữu)',
      active: true,
      addedBy: 'Hệ thống gốc',
      isMaster: true,
    });
  }

  // Nạp toàn bộ subAdmins và shared
  for (const item of [...localSubAdmins, ...localShared, ...remoteAdmins, ...remoteAccess]) {
    const email = (item.email || item.id || '').trim().toLowerCase();
    if (!email || email.includes('giaovien@gmail.com') || email === 'quản trị hệ thống (ẩn danh)') continue;

    if (!accountMap.has(email)) {
      accountMap.set(email, {
        id: item.id || `acc-${email}`,
        email,
        role: ROLES.SUB_ADMIN, // Tất cả đều có quyền Admin
        title: item.title || 'Quản trị viên (Toàn quyền)',
        active: item.active !== false,
        addedBy: item.addedBy || 'Quản trị hệ thống',
        isMaster: MASTER_ADMIN_EMAILS.includes(email),
      });
    }
  }

  const result = Array.from(accountMap.values());
  setCachedData(CACHE_KEY_UNIFIED_ACCOUNTS, result);
  saveStableCheckpoint(result);
  return result;
}

export async function getSharedGmails() {
  const unified = await getUnifiedAccounts();
  return unified;
}

export async function getAdminRoles() {
  const unified = await getUnifiedAccounts();
  return unified;
}

/**
 * Cấp quyền Admin cho 1 hoặc nhiều tài khoản (hỗ trợ nhập email, URL, link chia sẻ)
 * Được bảo vệ bằng Transaction Lock, Cache Invalidation, Risk Analysis và Audit Logging
 */
export async function grantAdminAccessSmart(rawInput, customTitle = 'Quản trị viên') {
  return withTransactionLock('grant_admin_access', async () => {
    const extracted = extractCanonicalEmails(rawInput);
    if (extracted.error || extracted.validEmails.length === 0) {
      return { success: false, message: extracted.error || 'Không tìm thấy địa chỉ Gmail hợp lệ!' };
    }

    const currentSession = getCurrentSession();
    const operator = currentSession?.email || 'Quản trị hệ thống';
    const subAdmins = getLocalSubAdmins();
    const currentUnified = await getUnifiedAccounts();
    saveStableCheckpoint(currentUnified);

    const addedList = [];
    const skippedList = [];

    for (const email of extracted.validEmails) {
      // Đánh giá rủi ro
      const risk = evaluateAccessRisk({
        targetEmail: email,
        currentOperatorEmail: operator,
        existingList: currentUnified,
      });

      if (risk.hasRisk && risk.level === 'CRITICAL') {
        skippedList.push(`${email} (${risk.message})`);
        continue;
      }

      // Lưu Firestore nếu có
      if (firebaseConfigured && db) {
        try {
          await setDoc(doc(db, ADMIN_COLLECTION, email), {
            email,
            role: ROLES.SUB_ADMIN,
            title: customTitle || 'Quản trị viên',
            active: true,
            addedBy: operator,
            addedAt: serverTimestamp(),
          });
          await setDoc(doc(db, ACCESS_COLLECTION, email), {
            email,
            role: ROLES.SUB_ADMIN,
            active: true,
            addedBy: operator,
            addedAt: serverTimestamp(),
          });
        } catch {}
      }

      // Lưu local
      const isExisted = subAdmins.some((s) => (s.email || '').toLowerCase() === email);
      if (!isExisted) {
        subAdmins.push({
          id: `sub-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
          email,
          role: ROLES.SUB_ADMIN,
          title: customTitle || 'Quản trị viên',
          active: true,
          addedBy: operator,
        });
      }
      addedList.push(email);

      // Ghi nhật ký kiểm toán
      logAccessEvent({
        action: 'GRANT_ADMIN_ACCESS',
        targetEmail: email,
        operator,
        status: 'SUCCESS',
        details: `Cấp quyền Admin Maximum cho ${email}`,
      });
    }

    saveLocalSubAdmins(subAdmins);
    saveLocalSharedGmails(subAdmins);
    invalidateCache();

    let message = '';
    if (addedList.length > 0) {
      message = `Đã cấp quyền Admin (Maximum Pro) thành công cho: ${addedList.join(', ')}.`;
    }
    if (skippedList.length > 0) {
      message += ` Bỏ qua: ${skippedList.join(', ')}.`;
    }

    return {
      success: addedList.length > 0,
      addedCount: addedList.length,
      message: message || 'Không có tài khoản nào được thêm mới.',
    };
  });
}

export async function addSubAdmin(rawInput, title = 'Quản trị viên') {
  return grantAdminAccessSmart(rawInput, title);
}

export async function addSharedGmail(rawInput) {
  return grantAdminAccessSmart(rawInput, 'Quản trị viên');
}

/**
 * Cập nhật trạng thái Khóa / Kích hoạt tài khoản
 */
export async function updateAdminRoleStatus(idOrEmail, active) {
  return withTransactionLock(`toggle_status_${idOrEmail}`, async () => {
    const cleanKey = String(idOrEmail || '').trim().toLowerCase();
    const currentSession = getCurrentSession();
    const operator = currentSession?.email || 'Quản trị hệ thống';

    if (MASTER_ADMIN_EMAILS.includes(cleanKey)) {
      return { success: false, message: 'Không thể khóa tài khoản Quản trị hệ thống gốc!' };
    }

    if (firebaseConfigured && db && cleanKey.includes('@')) {
      try {
        await setDoc(doc(db, ADMIN_COLLECTION, cleanKey), { active: Boolean(active) }, { merge: true });
        await setDoc(doc(db, ACCESS_COLLECTION, cleanKey), { active: Boolean(active) }, { merge: true });
      } catch {}
    }

    const updated = getLocalSubAdmins().map((item) =>
      item.id === idOrEmail || (item.email || '').toLowerCase() === cleanKey
        ? { ...item, active: Boolean(active) }
        : item
    );
    saveLocalSubAdmins(updated);
    saveLocalSharedGmails(updated);
    invalidateCache();

    logAccessEvent({
      action: active ? 'ACTIVATE_ADMIN' : 'SUSPEND_ADMIN',
      targetEmail: cleanKey,
      operator,
      status: 'SUCCESS',
      details: `${active ? 'Kích hoạt' : 'Tạm khóa'} tài khoản ${cleanKey}`,
    });

    return { success: true, message: `Đã ${active ? 'kích hoạt' : 'tạm khóa'} ${cleanKey}.` };
  });
}

/**
 * Xóa/Thu hồi quyền của một tài khoản
 */
export async function removeSubAdmin(idOrEmail) {
  return withTransactionLock(`remove_admin_${idOrEmail}`, async () => {
    const cleanKey = String(idOrEmail || '').trim().toLowerCase();
    const currentSession = getCurrentSession();
    const operator = currentSession?.email || 'Quản trị hệ thống';

    if (MASTER_ADMIN_EMAILS.includes(cleanKey)) {
      return { success: false, message: 'Không thể xóa tài khoản Quản trị hệ thống gốc!' };
    }

    if (firebaseConfigured && db && cleanKey.includes('@')) {
      try {
        await deleteDoc(doc(db, ADMIN_COLLECTION, cleanKey));
        await deleteDoc(doc(db, ACCESS_COLLECTION, cleanKey));
      } catch {}
    }

    const filtered = getLocalSubAdmins().filter(
      (s) => s.id !== idOrEmail && (s.email || '').toLowerCase() !== cleanKey
    );
    saveLocalSubAdmins(filtered);
    saveLocalSharedGmails(filtered);
    invalidateCache();

    logAccessEvent({
      action: 'REVOKE_ADMIN',
      targetEmail: cleanKey,
      operator,
      status: 'SUCCESS',
      details: `Thu hồi quyền quản trị của ${cleanKey}`,
    });

    return { success: true, message: `Đã thu hồi quyền của ${cleanKey}.` };
  });
}

export async function removeSharedGmail(email) {
  return removeSubAdmin(email);
}

/**
 * Nút quay lại trạng thái ổn định nhất (Rollback Checkpoint)
 */
export async function rollbackToStableCheckpoint() {
  const checkpoint = getLatestStableCheckpoint();
  if (!checkpoint?.data || !Array.isArray(checkpoint.data)) {
    return { success: false, message: 'Chưa có bản ghi điểm khôi phục ổn định trước đó!' };
  }

  saveLocalSubAdmins(checkpoint.data);
  saveLocalSharedGmails(checkpoint.data);
  invalidateCache();

  logAccessEvent({
    action: 'ROLLBACK_CHECKPOINT',
    targetEmail: 'SYSTEM',
    operator: getCurrentSession()?.email || 'Quản trị hệ thống',
    status: 'SUCCESS',
    details: `Khôi phục về trạng thái ổn định lúc ${checkpoint.timestamp}`,
  });

  return {
    success: true,
    message: `Đã khôi phục thành công danh sách phân quyền về điểm ổn định (${checkpoint.timestamp}).`,
  };
}
