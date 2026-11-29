import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { shouldAutoSelectFirstStudent } from '../src/utils/smasEvaluationBridge.js';

describe('Sửa lỗi Cam Chấm Tranh chuyển điểm sai học sinh khi Thầy/Cô tự sửa tên', () => {
  const students = [
    { id: 's1', name: 'Nguyễn Văn An' },
    { id: 's2', name: 'Trần Thị Bình' }
  ];

  it('1. Không tự điền lại học sinh đầu danh sách khi Thầy/Cô đang tự tay gõ tên (kể cả khi chưa khớp id nào)', () => {
    // Đây đúng là tình huống gây lỗi: sau khi gõ tay, selectedStudentId bị xóa về ''
    // nên không khớp bất kỳ học sinh nào trong danh sách — nếu vẫn tự điền lại,
    // điểm sẽ bị lưu nhầm vào em đầu danh sách (s1) thay vì tên Thầy/Cô vừa gõ.
    const result = shouldAutoSelectFirstStudent({
      isManualEntry: true,
      students,
      selectedStudentId: ''
    });
    assert.equal(result, false, 'Phải giữ nguyên tên Thầy/Cô tự gõ, không ghi đè sang học sinh đầu danh sách');
  });

  it('2. Tự động chọn học sinh đầu danh sách khi mới vào lớp (chưa chọn ai, chưa tự gõ tên)', () => {
    const result = shouldAutoSelectFirstStudent({
      isManualEntry: false,
      students,
      selectedStudentId: ''
    });
    assert.equal(result, true);
  });

  it('3. Tự động chọn lại học sinh đầu danh sách khi đổi sang lớp khác (id cũ không còn trong lớp mới)', () => {
    const result = shouldAutoSelectFirstStudent({
      isManualEntry: false,
      students,
      selectedStudentId: 'id-cua-lop-cu-khong-ton-tai'
    });
    assert.equal(result, true);
  });

  it('4. Không ghi đè khi học sinh đang chọn từ danh sách vẫn còn hợp lệ', () => {
    const result = shouldAutoSelectFirstStudent({
      isManualEntry: false,
      students,
      selectedStudentId: 's2'
    });
    assert.equal(result, false);
  });

  it('5. Không tự chọn khi lớp chưa có học sinh nào', () => {
    const result = shouldAutoSelectFirstStudent({
      isManualEntry: false,
      students: [],
      selectedStudentId: ''
    });
    assert.equal(result, false);
  });
});
