/**
 * Data Contract for Authentication & Gmail Access Management
 * Strict validation - No 'any' types - Enforces data integrity
 * Tích hợp bộ bóc tách thông minh (hỗ trợ URL, URL encoded, text chứa email)
 */

export const AUTH_ROLES = Object.freeze({
  SUPER_ADMIN: 'super_admin',
  SUB_ADMIN: 'sub_admin',
  TEACHER: 'teacher',
});

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_EXTRACT_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;

/**
 * Validates and canonicalizes a Gmail address (with automatic URL & encoding extraction).
 * @param {string} rawInput
 * @returns {{ valid: boolean, email: string, error: string | null }}
 */
export function validateEmail(rawInput) {
  if (typeof rawInput !== 'string') {
    return { valid: false, email: '', error: 'Địa chỉ email phải là chuỗi văn bản.' };
  }

  let cleaned = rawInput.trim();
  if (!cleaned) {
    return { valid: false, email: '', error: 'Vui lòng nhập địa chỉ Gmail hoặc liên kết được chia sẻ.' };
  }

  // Tự động giải mã nếu là URL hoặc có ký tự mã hóa %40
  try {
    cleaned = decodeURIComponent(cleaned);
    if (cleaned.includes('%')) {
      cleaned = decodeURIComponent(cleaned);
    }
  } catch {
    // Bỏ qua lỗi giải mã URI
  }

  // Trích xuất email nếu người dùng dán cả URL
  const match = cleaned.match(EMAIL_EXTRACT_REGEX);
  if (match) {
    cleaned = match[0].toLowerCase();
  } else {
    cleaned = cleaned.toLowerCase();
  }

  if (!EMAIL_REGEX.test(cleaned)) {
    return {
      valid: false,
      email: '',
      error: 'Địa chỉ Gmail không đúng định dạng (ví dụ: giaovien@gmail.com hoặc dán link có ?email=...).',
    };
  }

  return { valid: true, email: cleaned, error: null };
}

/**
 * Validates an access grant record shape.
 * @param {unknown} record
 * @returns {boolean}
 */
export function isValidAccessGrant(record) {
  if (!record || typeof record !== 'object') return false;
  const item = /** @type {Record<string, unknown>} */ (record);
  return typeof item.email === 'string'
    && EMAIL_REGEX.test(item.email)
    && typeof item.active === 'boolean';
}

/**
 * Validates a user session shape.
 * @param {unknown} session
 * @returns {boolean}
 */
export function isValidUserSession(session) {
  if (!session || typeof session !== 'object') return false;
  const item = /** @type {Record<string, unknown>} */ (session);
  return typeof item.uid === 'string'
    && typeof item.email === 'string'
    && typeof item.role === 'string'
    && Object.values(AUTH_ROLES).includes(item.role);
}
