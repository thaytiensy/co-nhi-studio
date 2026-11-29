export const STORAGE_KEY_SHARED = 'conhi_shared_gmails_v1';
export const STORAGE_KEY_SUB_ADMINS = 'conhi_sub_admins_v1';
export const STORAGE_KEY_SESSION = 'conhi_active_session_v1';
export const STORAGE_KEY_AUTH_TOKEN = 'conhi_auth_token_v1';

// Migration: xóa session cũ khỏi localStorage (tránh auto-login từ các phiên trước)
if (typeof window !== 'undefined') {
  try {
    localStorage.removeItem(STORAGE_KEY_SESSION);
    localStorage.removeItem(STORAGE_KEY_AUTH_TOKEN);
  } catch {}
}

// Danh sách các tài khoản Admin mặc định có quyền cao nhất (Maximum Pro)
export const INITIAL_SUB_ADMINS = [
  { id: 'sub-thaytiensy', email: 'thaytiensy@gmail.com', role: 'sub_admin', title: 'Quản trị viên Cấp cao', active: true, addedBy: 'Quản trị hệ thống' },
  { id: 'sub-dotiensy', email: 'dotiensy.8785@gmail.com', role: 'sub_admin', title: 'Quản trị viên Cấp cao', active: true, addedBy: 'Quản trị hệ thống' },
  { id: 'sub-ngathuyphu2', email: 'ngathuyphu2@gmail.com', role: 'sub_admin', title: 'Quản trị viên', active: true, addedBy: 'Quản trị hệ thống' },
  { id: 'sub-hoangthanhtam', email: 'hoangthanhtam1980@gmail.com', role: 'sub_admin', title: 'Quản trị viên', active: true, addedBy: 'Quản trị hệ thống' },
];

export const INITIAL_SEEDED_GMAILS = [
  { id: 'seed-thaytiensy', email: 'thaytiensy@gmail.com', role: 'sub_admin', active: true, addedBy: 'Quản trị hệ thống' },
  { id: 'seed-dotiensy', email: 'dotiensy.8785@gmail.com', role: 'sub_admin', active: true, addedBy: 'Quản trị hệ thống' },
  { id: 'seed-ngathuyphu2', email: 'ngathuyphu2@gmail.com', role: 'sub_admin', active: true, addedBy: 'Quản trị hệ thống' },
  { id: 'seed-hoangthanhtam', email: 'hoangthanhtam1980@gmail.com', role: 'sub_admin', active: true, addedBy: 'Quản trị hệ thống' },
];

/**
 * Đồng bộ toàn bộ tài khoản hiện có thành Admin (theo chỉ thị: tất cả gmail hiện có đều có quyền admin)
 */
export function syncAllLocalAccountsToAdmin() {
  if (typeof window === 'undefined') return;
  try {
    const rawAdmins = localStorage.getItem(STORAGE_KEY_SUB_ADMINS);
    const parsedAdmins = rawAdmins ? JSON.parse(rawAdmins) : [];
    const currentAdmins = Array.isArray(parsedAdmins) && parsedAdmins.length > 0 ? parsedAdmins : INITIAL_SUB_ADMINS;

    const rawShared = localStorage.getItem(STORAGE_KEY_SHARED);
    const parsedShared = rawShared ? JSON.parse(rawShared) : [];
    const currentShared = Array.isArray(parsedShared) && parsedShared.length > 0 ? parsedShared : INITIAL_SEEDED_GMAILS;

    // Gom toàn bộ email
    const emailMap = new Map();
    for (const a of currentAdmins) {
      if (a?.email) emailMap.set(a.email.toLowerCase(), { ...a, role: 'sub_admin', active: true });
    }
    for (const s of currentShared) {
      if (s?.email) {
        const email = s.email.toLowerCase();
        if (!emailMap.has(email)) {
          emailMap.set(email, {
            id: s.id || `sub-${Date.now()}`,
            email,
            role: 'sub_admin',
            title: 'Quản trị viên',
            active: true,
            addedBy: s.addedBy || 'Quản trị hệ thống',
          });
        } else {
          const item = emailMap.get(email);
          emailMap.set(email, { ...item, role: 'sub_admin', active: true });
        }
      }
    }

    // Đảm bảo có đủ 3 tài khoản chính
    for (const def of INITIAL_SUB_ADMINS) {
      if (!emailMap.has(def.email.toLowerCase())) {
        emailMap.set(def.email.toLowerCase(), def);
      }
    }

    const unifiedList = Array.from(emailMap.values());
    localStorage.setItem(STORAGE_KEY_SUB_ADMINS, JSON.stringify(unifiedList));
    localStorage.setItem(STORAGE_KEY_SHARED, JSON.stringify(unifiedList));
    return unifiedList;
  } catch {
    return INITIAL_SUB_ADMINS;
  }
}

export function getLocalSubAdmins() {
  if (typeof window === 'undefined') return INITIAL_SUB_ADMINS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SUB_ADMINS);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY_SUB_ADMINS, JSON.stringify(INITIAL_SUB_ADMINS));
      return INITIAL_SUB_ADMINS;
    }
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) && parsed.length > 0 ? parsed : INITIAL_SUB_ADMINS;
    // Tự động nâng role thành sub_admin
    return list.map((item) => ({ ...item, role: 'sub_admin', active: item.active !== false }));
  } catch {
    return INITIAL_SUB_ADMINS;
  }
}

export function saveLocalSubAdmins(list) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY_SUB_ADMINS, JSON.stringify(list));
  } catch {}
}

export function getLocalSharedGmails() {
  if (typeof window === 'undefined') return INITIAL_SEEDED_GMAILS;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SHARED);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY_SHARED, JSON.stringify(INITIAL_SEEDED_GMAILS));
      return INITIAL_SEEDED_GMAILS;
    }
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) && parsed.length > 0 ? parsed : INITIAL_SEEDED_GMAILS;
    const cleaned = list.filter((item) => item.email !== 'giaovien@gmail.com');
    // Tất cả gmail hiện có đều có quyền admin
    return cleaned.map((item) => ({ ...item, role: 'sub_admin', active: item.active !== false }));
  } catch {
    return INITIAL_SEEDED_GMAILS;
  }
}

export function saveLocalSharedGmails(list) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY_SHARED, JSON.stringify(list));
  } catch {}
}

export function getCurrentSession() {
  // Chỉ đọc sessionStorage (tab-only) — không đọc localStorage để tránh auto-login
  if (typeof window === 'undefined') return null;
  const isExplicit = sessionStorage.getItem('conhi_explicit_logout') === 'true';
  if (isExplicit) return null;
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY_SESSION);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveCurrentSession(session) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem('conhi_explicit_logout');
    sessionStorage.removeItem('conhi_explicit_logout');
    if (session) {
      sessionStorage.setItem(STORAGE_KEY_SESSION, JSON.stringify(session));
      localStorage.removeItem(STORAGE_KEY_SESSION);
    } else {
      sessionStorage.removeItem(STORAGE_KEY_SESSION);
      localStorage.removeItem(STORAGE_KEY_SESSION);
    }
  } catch {}
}

export function getCurrentAuthToken() {
  if (typeof window === 'undefined') return '';
  if (sessionStorage.getItem('conhi_explicit_logout') === 'true') return '';
  try {
    return sessionStorage.getItem(STORAGE_KEY_AUTH_TOKEN) || '';
  } catch {
    return '';
  }
}

export function saveCurrentAuthToken(token) {
  if (typeof window === 'undefined') return;
  try {
    if (typeof token === 'string' && token.trim()) {
      sessionStorage.setItem(STORAGE_KEY_AUTH_TOKEN, token.trim());
    } else {
      sessionStorage.removeItem(STORAGE_KEY_AUTH_TOKEN);
    }
  } catch {}
}
