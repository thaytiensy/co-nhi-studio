import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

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
} from '../src/utils/resilientAccessControl.js';
import { validateEmail } from '../src/contracts/authContract.js';

function withMockLocalStorage(fn) {
  const mockStorage = new Map();
  globalThis.window = globalThis.window || {};
  globalThis.localStorage = {
    getItem: (k) => (mockStorage.has(k) ? mockStorage.get(k) : null),
    setItem: (k, v) => mockStorage.set(k, String(v)),
    removeItem: (k) => mockStorage.delete(k),
    clear: () => mockStorage.clear(),
  };
  return fn();
}

describe('Chức năng Phân Quyền Hợp Nhất - Sửa lỗi dán link chia sẻ (%40) & Cơ chế chịu tải', () => {
  it('1. Bóc tách đúng email từ link chia sẻ bị mã hóa URL (lỗi gốc người dùng báo cáo)', () => {
    const result = extractCanonicalEmails(
      'https://co-nhi-studio.vercel.app/?email=hoangthanhtam1980%40gmail.com'
    );
    assert.equal(result.error, null);
    assert.deepEqual(result.validEmails, ['hoangthanhtam1980@gmail.com']);
    assert.equal(result.primaryEmail, 'hoangthanhtam1980@gmail.com');
  });

  it('2. Bóc tách đúng email thuần, văn bản dán kèm và danh sách nhiều email', () => {
    assert.deepEqual(
      extractCanonicalEmails('ngathuyphu2@gmail.com').validEmails,
      ['ngathuyphu2@gmail.com']
    );
    assert.deepEqual(
      extractCanonicalEmails('Mời cô Tâm hoangthanhtam1980@gmail.com vào app').validEmails,
      ['hoangthanhtam1980@gmail.com']
    );
    const multi = extractCanonicalEmails('a@gmail.com, B@GMAIL.com; a@gmail.com');
    assert.deepEqual(multi.validEmails, ['a@gmail.com', 'b@gmail.com'], 'Phải chuẩn hóa chữ thường và khử trùng lặp');
  });

  it('3. Báo lỗi rõ ràng khi không tìm thấy email hợp lệ trong nội dung nhập', () => {
    const result = extractCanonicalEmails('không có gmail nào ở đây');
    assert.equal(result.validEmails.length, 0);
    assert.ok(result.error && result.error.length > 0);
  });

  it('4. validateEmail của authContract cũng tự giải mã và trích xuất email từ link dán vào', () => {
    const result = validateEmail('https://co-nhi-studio.vercel.app/?email=hoangthanhtam1980%40gmail.com');
    assert.equal(result.valid, true);
    assert.equal(result.email, 'hoangthanhtam1980@gmail.com');
    assert.equal(result.error, null);
  });

  it('5. Cơ chế khóa giao dịch (Transaction Lock) chống xử lý trùng lặp khi bấm liên tiếp', async () => {
    const lockKey = 'test_grant_lock';
    const slowTask = () => new Promise((resolve) => setTimeout(() => resolve('done'), 30));

    const firstCall = withTransactionLock(lockKey, slowTask);
    await assert.rejects(
      () => withTransactionLock(lockKey, slowTask),
      /đang được xử lý/,
      'Lệnh gọi thứ hai khi đang khóa phải bị từ chối ngay'
    );
    assert.equal(await firstCall, 'done');

    // Sau khi mở khóa, lệnh gọi mới phải chạy được bình thường
    assert.equal(await withTransactionLock(lockKey, slowTask), 'done');
  });

  it('6. Bộ nhớ đệm (Cache) lưu, đọc và tự hết hạn theo TTL', () => {
    invalidateCache();
    setCachedData('unit-test-key', { ok: true }, 20);
    assert.deepEqual(getCachedData('unit-test-key'), { ok: true });

    return new Promise((resolve) => {
      setTimeout(() => {
        assert.equal(getCachedData('unit-test-key'), null, 'Dữ liệu phải hết hạn sau TTL');
        resolve();
      }, 40);
    });
  });

  it('7. Đọc ra rủi ro trước khi thao tác: tự khóa tài khoản đang đăng nhập và tài khoản gốc được bảo vệ', () => {
    const selfLock = evaluateAccessRisk({
      targetEmail: 'ngathuyphu2@gmail.com',
      currentOperatorEmail: 'ngathuyphu2@gmail.com',
    });
    assert.equal(selfLock.hasRisk, true);
    assert.equal(selfLock.level, 'CRITICAL');

    const protectedRoot = evaluateAccessRisk({
      targetEmail: 'thaytiensy@gmail.com',
      currentOperatorEmail: 'ngathuyphu2@gmail.com',
    });
    assert.equal(protectedRoot.hasRisk, true);
    assert.equal(protectedRoot.level, 'HIGH');

    const safe = evaluateAccessRisk({
      targetEmail: 'giaovien.moi@gmail.com',
      currentOperatorEmail: 'ngathuyphu2@gmail.com',
    });
    assert.equal(safe.hasRisk, false);
    assert.equal(safe.level, 'SAFE');
  });

  it('8. Hệ thống ghi nhật ký (Audit Log) gắn mã truy vết cho mọi hành động', () => {
    withMockLocalStorage(() => {
      const entry = logAccessEvent({
        action: 'GRANT_ADMIN',
        targetEmail: 'Test@Gmail.com',
        operator: 'thaytiensy@gmail.com',
        status: 'SUCCESS',
      });
      assert.ok(entry.traceId.startsWith('SEC-'), 'Mã truy vết phải có tiền tố SEC-');
      assert.equal(entry.targetEmail, 'test@gmail.com');

      const logs = getAccessAuditLogs();
      assert.ok(Array.isArray(logs) && logs.length >= 1);
      assert.equal(logs[0].traceId, entry.traceId);
    });
  });

  it('9. Nút quay lại trạng thái ổn định nhất (Checkpoint & Rollback)', () => {
    withMockLocalStorage(() => {
      saveStableCheckpoint({ subAdmins: ['a@gmail.com'], shared: ['a@gmail.com'] });
      const checkpoint = getLatestStableCheckpoint();
      assert.ok(checkpoint.checkpointId.startsWith('CHK-'));
      assert.deepEqual(checkpoint.data.subAdmins, ['a@gmail.com']);
    });
  });

  it('10. Mã truy vết sinh ra luôn duy nhất giữa các lần gọi liên tiếp', () => {
    const ids = new Set(Array.from({ length: 50 }, () => generateTraceId()));
    assert.equal(ids.size, 50, 'Không được sinh ra 2 mã truy vết trùng nhau');
  });
});
