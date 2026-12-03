import React from 'react';
import { Camera, Check, Copy, Trash2 } from 'lucide-react';

// Tách riêng 1 dòng học sinh khỏi bảng Sổ Điểm SMAS và bọc React.memo:
// bấm 1 nút (T/H/C, xóa, sao chép...) ở 1 học sinh chỉ render lại đúng dòng đó,
// không render lại toàn bộ 500+ dòng còn lại của lớp => hết giật, nút bấm phản hồi ngay.
function StudentRow({
  student: st,
  idx,
  viewMode,
  periodicPeriod,
  isRowSelected,
  isCopied,
  defaultClassName,
  onNavigateToCamera,
  onOpenCamHistory,
  onToggleSelect,
  onUpdateStudent,
  onToggleWeeklyLevel,
  onClearWeeklyLevel,
  onPeriodicLevelChange,
  onPeriodicCommentChange,
  onCopy,
  onDelete
}) {
  const currentPeriodLevel =
    (periodicPeriod === 'GK' || periodicPeriod === 'GK1') ? (st.gk1Level || st.gkLevel || st.level)
    : (periodicPeriod === 'CK' || periodicPeriod === 'CK1') ? (st.ck1Level || st.ckLevel || st.level)
    : periodicPeriod === 'GK2' ? (st.gk2Level || st.gkLevel || st.level)
    : periodicPeriod === 'CK2' ? (st.ck2Level || st.ckLevel || st.level)
    : (st.cnLevel || st.ck2Level || st.ckLevel || st.level);

  const currentPeriodComment =
    (periodicPeriod === 'GK' || periodicPeriod === 'GK1') ? (st.gk1Comment || st.gkComment || st.comment || '')
    : (periodicPeriod === 'CK' || periodicPeriod === 'CK1') ? (st.ck1Comment || st.ckComment || st.comment || '')
    : periodicPeriod === 'GK2' ? (st.gk2Comment || st.gkComment || st.comment || '')
    : periodicPeriod === 'CK2' ? (st.ck2Comment || st.ckComment || st.comment || '')
    : (st.cnComment || st.ck2Comment || st.ckComment || st.comment || '');

  const hasCamHistory = Array.isArray(st.camHistory) && st.camHistory.length > 0;
  const weekly = st.weeklyLevels || {};

  return (
    <tr
      className={`hover:bg-slate-50/80 transition-colors border-b border-slate-100 ${isRowSelected ? 'bg-purple-50/50' : ''}`}
      style={{ contentVisibility: 'auto', containIntrinsicSize: '0 42px' }}
    >
      <td className={`py-2 px-1 text-center sticky left-0 z-10 border-r border-slate-100 ${isRowSelected ? 'bg-purple-50/50' : 'bg-white'}`}>
        <div className="flex flex-col items-center gap-0.5">
          <input
            type="checkbox"
            checked={isRowSelected}
            onChange={() => onToggleSelect(st.id)}
            className="w-3.5 h-3.5 accent-purple-600 cursor-pointer"
          />
          <span className="font-bold text-slate-400 text-[10px]">{idx + 1}</span>
        </div>
      </td>
      {/* Nút Sao chép/Xóa cố định cùng cột trái với STT/Tên, không cần cuộn hết bảng điểm sang phải mới bấm được */}
      <td className={`py-2 px-1 text-center sticky left-[56px] z-10 border-r border-slate-200 ${isRowSelected ? 'bg-purple-50/50' : 'bg-white'}`}>
        <div className="flex items-center justify-center gap-1">
          <button
            type="button"
            onClick={() => onCopy(idx, currentPeriodComment || `${st.name}: ${st.level || 'Chưa đánh giá'}`)}
            className="p-1.5 bg-slate-100 hover:bg-purple-50 hover:text-purple-700 text-slate-600 rounded-lg transition-all cursor-pointer"
            title="Sao chép thông tin/lời nhận xét"
          >
            {isCopied ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onDelete(st.id)}
            className="p-1.5 hover:bg-rose-50 text-slate-400 hover:text-rose-600 rounded-lg transition-all cursor-pointer"
            title="Xóa học sinh này"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </td>
      <td className={`py-2 px-2 sticky left-[120px] z-10 border-r border-slate-200 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.08)] ${isRowSelected ? 'bg-purple-50/50' : 'bg-white'}`}>
        <input
          type="text"
          value={st.name}
          onChange={(e) => onUpdateStudent(st.id, 'name', e.target.value)}
          className="w-full px-1.5 py-0.5 font-bold text-slate-800 bg-transparent hover:bg-slate-50 hover:border hover:border-slate-200 rounded focus:bg-white focus:outline-none focus:ring-1 focus:ring-purple-400 text-xs"
        />
      </td>
      <td className="py-2 px-1 text-center border-r border-slate-100">
        <input
          type="text"
          value={st.className || defaultClassName}
          onChange={(e) => onUpdateStudent(st.id, 'className', e.target.value)}
          className="w-14 text-center px-1 py-0.5 text-xs text-slate-700 bg-transparent hover:bg-slate-50 hover:border hover:border-slate-200 rounded focus:bg-white focus:outline-none"
        />
      </td>
      <td className="py-2 px-2 font-mono font-bold text-slate-600 text-[11px] text-center border-r border-slate-100">
        {st.id}
      </td>
      {viewMode === 'weekly' && (
        <td className="py-2 px-1 text-center">
          {hasCamHistory ? (
            <button
              type="button"
              onClick={() => onOpenCamHistory(st)}
              className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 inline-flex items-center gap-1 shadow-2xs transition-colors cursor-pointer"
              title="Bấm để xem lại ảnh và điểm các bài vẽ đã chấm qua camera"
            >
              <Camera className="w-3 h-3 text-rose-600" />
              <span>{st.camHistory.length}</span>
            </button>
          ) : onNavigateToCamera ? (
            <button
              type="button"
              onClick={onNavigateToCamera}
              className="text-[10px] font-bold text-slate-300 hover:text-rose-600 cursor-pointer"
              title="Chấm bài vẽ cho em này bằng Camera"
            >
              <Camera className="w-3 h-3 inline" />
            </button>
          ) : (
            <span className="text-slate-300 text-xs">—</span>
          )}
        </td>
      )}

      {/* 35 Cột Tuần (T1 -> T35) */}
      {viewMode === 'weekly' && (
        <>
          {Array.from({ length: 35 }, (_, i) => i + 1).map((w) => {
            const lvl = weekly[w] || weekly[String(w)] || '';
            return (
              <td
                key={w}
                className="py-1 px-0.5 text-center border-l border-slate-100 w-8 min-w-8"
              >
                <button
                  type="button"
                  onClick={() => onToggleWeeklyLevel(st.id, w)}
                  onContextMenu={(e) => { e.preventDefault(); onClearWeeklyLevel?.(st.id, w); }}
                  className={`w-7 h-7 rounded-md font-black text-xs transition-all cursor-pointer flex items-center justify-center mx-auto active:scale-90 ${
                    lvl === 'T'
                      ? 'bg-emerald-600 text-white shadow-xs font-black'
                      : lvl === 'H'
                      ? 'bg-blue-600 text-white shadow-xs font-black'
                      : lvl === 'C'
                      ? 'bg-rose-600 text-white shadow-xs font-black'
                      : 'text-slate-300 hover:text-slate-700 hover:bg-slate-100 hover:border-slate-300 border border-dashed border-slate-200 text-[11px]'
                  }`}
                  title={`Tuần ${w}: ${lvl ? `Mức ${lvl}` : 'Chưa nhập'}. Bấm trái để đổi (T ➔ H ➔ C ➔ —), bấm chuột phải để xóa ngay về trống`}
                >
                  {lvl || '—'}
                </button>
              </td>
            );
          })}
        </>
      )}

      {/* Cột Sổ Tổng Hợp Định Kỳ & Nhận Xét Chuẩn SMAS */}
      {viewMode === 'periodic' && (
        <>
          {/* Mức Định Kỳ (GK, CK, CN) */}
          <td className="py-2 px-2 border-l border-slate-100 bg-purple-50/20 text-center">
            <div className="flex items-center justify-center gap-1">
              {[
                { key: 'T', activeCls: 'bg-emerald-600 text-white border-emerald-700 shadow-sm' },
                { key: 'H', activeCls: 'bg-blue-600 text-white border-blue-700 shadow-sm' },
                { key: 'C', activeCls: 'bg-rose-600 text-white border-rose-700 shadow-sm' },
              ].map(lvl => (
                <button
                  key={lvl.key}
                  type="button"
                  onClick={() => onPeriodicLevelChange(st.id, periodicPeriod, currentPeriodLevel === lvl.key ? '' : lvl.key)}
                  className={`px-2 py-1 text-xs font-black rounded border transition-all cursor-pointer ${
                    currentPeriodLevel === lvl.key
                      ? `${lvl.activeCls} scale-105`
                      : 'bg-white text-slate-400 border-slate-200 hover:bg-slate-100'
                  }`}
                  title={currentPeriodLevel === lvl.key ? `Bấm lại để xóa mức ${lvl.key}` : `Mức ${lvl.key}`}
                >
                  {lvl.key}
                </button>
              ))}
            </div>
          </td>

          {/* Lời Nhận Xét Tổng Hợp Định Kỳ Chuẩn TT27 & SMAS */}
          <td className="py-2 px-3 border-l border-slate-100">
            <textarea
              value={currentPeriodComment}
              onChange={(e) => onPeriodicCommentChange(st.id, periodicPeriod, e.target.value)}
              rows={2}
              placeholder="Nội dung nhận xét chuẩn TT27 & SMAS (bấm '⚡ Tính Từ Sổ Thường Xuyên' để tự động điền)..."
              className="w-full p-2 text-xs text-slate-700 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-purple-400 resize-y font-sans leading-relaxed"
            />
          </td>
        </>
      )}
    </tr>
  );
}

export default React.memo(StudentRow);
