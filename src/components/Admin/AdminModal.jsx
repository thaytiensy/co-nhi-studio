import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bug,
  Check,
  CheckCircle2,
  Copy,
  History,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  getUnifiedAccounts,
  grantAdminAccessSmart,
  updateAdminRoleStatus,
  removeSubAdmin,
  rollbackToStableCheckpoint,
  getAccessAuditLogs,
  extractCanonicalEmails,
  ROLES,
  getAccessErrorMessage,
} from '../../utils/adminAuthService.js';
import {
  fetchRecentErrorReports,
  deleteErrorReport,
  clearAllErrorReports,
} from '../../utils/errorReportingService.js';

export default function AdminModal({ isOpen, onClose, onLogout, session }) {
  const [accounts, setAccounts] = useState([]);
  const [rawInput, setRawInput] = useState('');
  const [selectedRole, setSelectedRole] = useState('sub_admin'); // Mặc định là Admin
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [riskAlert, setRiskAlert] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState('');
  const [showAuditLogs, setShowAuditLogs] = useState(false);
  const [auditLogs, setAuditLogs] = useState([]);
  const [showErrorReports, setShowErrorReports] = useState(false);
  const [errorReports, setErrorReports] = useState([]);

  // Bóc tách trước email từ nội dung người dùng đang nhập
  const emailPreview = React.useMemo(() => {
    if (!rawInput.trim()) return null;
    const res = extractCanonicalEmails(rawInput);
    return res.validEmails.length > 0 ? res.validEmails : null;
  }, [rawInput]);

  const loadData = useCallback(async (forceRefresh = false) => {
    setIsLoading(true);
    try {
      setErrorMsg('');
      const list = await getUnifiedAccounts(forceRefresh);
      setAccounts(list);
      setAuditLogs(getAccessAuditLogs());
      setErrorReports(await fetchRecentErrorReports(50));
    } catch (error) {
      setErrorMsg(getAccessErrorMessage(error));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    loadData(false);
  }, [isOpen, loadData]);

  if (!isOpen) return null;

  // Xử lý Cấp Quyền Thông Minh (Smart Grant Access)
  const handleGrantAccess = async (e) => {
    e?.preventDefault();
    if (!rawInput.trim() || isSubmitting) return;

    setErrorMsg('');
    setSuccessMsg('');
    setRiskAlert('');
    setIsSubmitting(true);

    try {
      const res = await grantAdminAccessSmart(rawInput, 'Quản trị viên');
      if (res.success) {
        setSuccessMsg(res.message);
        setRawInput('');
        await loadData(true);
      } else {
        setErrorMsg(res.message || 'Không thể cấp quyền.');
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Lỗi xử lý giao dịch cấp quyền.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Xử lý Bật/Tắt Khóa tài khoản
  const handleToggleStatus = async (item) => {
    if (item.isMaster) {
      setRiskAlert('Tài khoản Quản trị hệ thống gốc được bảo vệ, không thể tạm khóa!');
      return;
    }
    setErrorMsg('');
    setSuccessMsg('');
    setIsLoading(true);
    try {
      const res = await updateAdminRoleStatus(item.email, !item.active);
      if (res.success) {
        setSuccessMsg(res.message);
        await loadData(true);
      } else {
        setErrorMsg(res.message);
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Lỗi cập nhật trạng thái.');
    } finally {
      setIsLoading(false);
    }
  };

  // Xử lý Thu hồi quyền tài khoản
  const handleRemove = async (item) => {
    if (item.isMaster) {
      setRiskAlert('Tài khoản Quản trị hệ thống gốc không thể bị xóa!');
      return;
    }
    if (!window.confirm(`Xác nhận thu hồi toàn bộ quyền Admin của tài khoản ${item.email}?`)) {
      return;
    }

    setErrorMsg('');
    setSuccessMsg('');
    setIsLoading(true);
    try {
      const res = await removeSubAdmin(item.email);
      if (res.success) {
        setSuccessMsg(res.message);
        await loadData(true);
      } else {
        setErrorMsg(res.message);
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Lỗi khi thu hồi quyền.');
    } finally {
      setIsLoading(false);
    }
  };

  // Nút quay lại trạng thái ổn định nhất (Rollback Checkpoint)
  const handleRollback = async () => {
    if (!window.confirm('Khôi phục danh sách phân quyền về trạng thái ổn định gần nhất đã lưu?')) {
      return;
    }
    setIsLoading(true);
    try {
      const res = await rollbackToStableCheckpoint();
      if (res.success) {
        setSuccessMsg(res.message);
        await loadData(true);
      } else {
        setErrorMsg(res.message);
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Lỗi khôi phục trạng thái ổn định.');
    } finally {
      setIsLoading(false);
    }
  };

  // Xóa một báo cáo lỗi đã xử lý xong
  const handleDeleteReport = async (id) => {
    const res = await deleteErrorReport(id);
    if (res.success) {
      setErrorReports((prev) => prev.filter((r) => r.id !== id));
    } else {
      setErrorMsg('Không thể xóa báo cáo lỗi này.');
    }
  };

  // Xóa sạch toàn bộ báo cáo lỗi sau khi Thầy/Cô đã xử lý
  const handleClearAllReports = async () => {
    if (errorReports.length === 0) return;
    if (!window.confirm(`Xác nhận xóa toàn bộ ${errorReports.length} báo cáo lỗi đã ghi nhận?`)) return;
    const ok = await clearAllErrorReports(errorReports.map((r) => r.id));
    if (ok) {
      setErrorReports([]);
    } else {
      setErrorMsg('Không thể xóa hết các báo cáo lỗi.');
      setErrorReports(await fetchRecentErrorReports(50));
    }
  };

  // Sao chép link truy cập nhanh kèm email
  const handleCopyQuickLink = async (targetEmail = '') => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://co-nhi-studio.vercel.app';
    const link = targetEmail ? `${origin}/?email=${encodeURIComponent(targetEmail)}` : origin;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedEmail(targetEmail || 'main');
      setTimeout(() => setCopiedEmail(''), 2500);
    } catch {
      setErrorMsg('Không thể sao chép liên kết vào clipboard.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/65 backdrop-blur-md animate-in fade-in duration-150"
    >
      <div className="w-full max-w-2xl max-h-[92vh] overflow-hidden flex flex-col bg-white rounded-3xl border border-slate-200/90 shadow-[0_24px_70px_-15px_rgba(15,23,42,0.35)]">
        {/* Header Modal Hợp Nhất */}
        <div className="px-5 py-4 bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-950 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-amber-400 to-orange-500 text-slate-950 flex items-center justify-center font-black shadow-md shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-sm sm:text-base tracking-tight">
                  Quản Trị Phân Quyền Hợp Nhất
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-purple-500/30 text-purple-200 border border-purple-400/40">
                  ALL-IN-ONE
                </span>
              </div>
              <p className="text-[11px] text-slate-300">
                Toàn bộ tài khoản trong danh sách được cấp quyền <strong>Admin (Maximum Pro)</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
            title="Đóng cửa sổ"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Thanh Giám Sát Chịu Tải & An Toàn Hệ Thống */}
        <div className="px-5 py-2.5 bg-slate-100/90 border-b border-slate-200 flex items-center justify-between gap-2 flex-wrap text-[11px] text-slate-600">
          <div className="flex items-center gap-3 flex-wrap font-medium">
            <span className="flex items-center gap-1 text-emerald-700 font-bold">
              <Zap className="w-3.5 h-3.5 text-amber-500" />
              Bộ nhớ đệm (Cache): Bật
            </span>
            <span className="flex items-center gap-1 text-indigo-700 font-bold">
              <Lock className="w-3.5 h-3.5 text-indigo-500" />
              Khóa giao dịch: Sẵn sàng
            </span>
            <span className="flex items-center gap-1 text-purple-700 font-bold">
              <ShieldAlert className="w-3.5 h-3.5 text-purple-500" />
              Ghi nhật ký: Bật
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleRollback}
              title="Khôi phục trạng thái phân quyền ổn định nhất đã lưu"
              className="px-2 py-1 rounded-lg bg-white border border-slate-200 hover:bg-amber-50 hover:text-amber-800 text-slate-700 font-bold flex items-center gap-1 transition cursor-pointer shadow-2xs"
            >
              <RotateCcw className="w-3 h-3 text-amber-600" />
              <span>Khôi phục ổn định</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAuditLogs(!showAuditLogs)}
              className={`px-2 py-1 rounded-lg border font-bold flex items-center gap-1 transition cursor-pointer shadow-2xs ${
                showAuditLogs
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <History className="w-3 h-3" />
              <span>Nhật ký</span>
            </button>
            <button
              type="button"
              onClick={() => setShowErrorReports(!showErrorReports)}
              title="Các lỗi ứng dụng tự động ghi nhận được trong lúc người dùng sử dụng"
              className={`px-2 py-1 rounded-lg border font-bold flex items-center gap-1 transition cursor-pointer shadow-2xs ${
                showErrorReports
                  ? 'bg-rose-600 text-white border-rose-600'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Bug className="w-3 h-3" />
              <span>Báo lỗi{errorReports.length > 0 ? ` (${errorReports.length})` : ''}</span>
            </button>
          </div>
        </div>

        {/* Body Nội Dung Modal */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Thông báo Thành công / Lỗi / Rủi ro */}
          {successMsg && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-2xl text-xs flex items-center gap-2 shadow-2xs">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="font-semibold">{successMsg}</span>
            </div>
          )}
          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl text-xs flex items-center gap-2 shadow-2xs">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span className="font-semibold">{errorMsg}</span>
            </div>
          )}
          {riskAlert && (
            <div className="p-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-2xl text-xs flex items-center gap-2 shadow-2xs">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span className="font-semibold">{riskAlert}</span>
            </div>
          )}

          {/* Ô Phân Quyền Hợp Nhất Thông Minh (Smart All-in-One Input) */}
          <form
            onSubmit={handleGrantAccess}
            className="p-4 bg-gradient-to-br from-indigo-50/70 via-slate-50 to-amber-50/60 border border-indigo-200/80 rounded-2xl space-y-3 shadow-2xs"
          >
            <div className="flex items-center justify-between">
              <label htmlFor="smart-access-input" className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-indigo-600" />
                <span>Ô Phân Quyền & Cấp Quyền Admin Tức Thì:</span>
              </label>
              <span className="text-[11px] font-bold text-indigo-700 bg-indigo-100/80 px-2 py-0.5 rounded-full">
                Tự động nhận diện Email / Link / URL encoded
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                {/* Dùng type="text" để tránh bị trình duyệt chặn khi dán cả link chứa ?email=... */}
                <input
                  id="smart-access-input"
                  type="text"
                  value={rawInput}
                  onChange={(e) => {
                    setRawInput(e.target.value);
                    setErrorMsg('');
                    setRiskAlert('');
                  }}
                  placeholder="Dán Gmail, link app có ?email=..., hoặc chuỗi nhiều email..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                  disabled={isSubmitting}
                />
              </div>

              <div className="flex items-center gap-1.5">
                <span className="px-2.5 py-2 text-xs font-black bg-purple-100 border border-purple-200 text-purple-900 rounded-xl flex items-center gap-1 shrink-0">
                  <span>👑 Admin Pro</span>
                </span>

                <button
                  type="submit"
                  disabled={isSubmitting || !rawInput.trim()}
                  className="px-4 py-2 bg-gradient-to-r from-indigo-600 to-indigo-700 hover:from-indigo-700 hover:to-indigo-800 text-white font-extrabold text-xs rounded-xl flex items-center gap-1.5 shadow-sm transition cursor-pointer disabled:opacity-50 shrink-0"
                >
                  {isSubmitting ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Plus className="w-3.5 h-3.5" />
                  )}
                  <span>{isSubmitting ? 'Đang cấp...' : 'Cấp Quyền'}</span>
                </button>
              </div>
            </div>

            {/* Xem trước email bóc tách được */}
            {emailPreview && (
              <div className="flex items-center gap-2 flex-wrap text-[11px] pt-1">
                <span className="text-slate-500 font-medium">Đã nhận diện:</span>
                {emailPreview.map((em) => (
                  <span
                    key={em}
                    className="px-2 py-0.5 rounded-lg bg-emerald-100/90 text-emerald-900 border border-emerald-300 font-mono font-bold flex items-center gap-1"
                  >
                    <Check className="w-3 h-3 text-emerald-700" />
                    <span>{em}</span>
                  </span>
                ))}
              </div>
            )}
          </form>

          {/* Giao diện Nhật ký kiểm toán nếu được mở */}
          {showAuditLogs ? (
            <div className="border border-slate-200 rounded-2xl p-3 bg-slate-50 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                <span className="flex items-center gap-1.5">
                  <History className="w-4 h-4 text-indigo-600" />
                  <span>Nhật Ký Kiểm Toán & Mã Truy Vết Gần Nhất ({auditLogs.length})</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowAuditLogs(false)}
                  className="text-slate-400 hover:text-slate-600 cursor-pointer text-xs"
                >
                  Đóng nhật ký
                </button>
              </div>
              <div className="max-h-56 overflow-y-auto space-y-1.5 text-[11px] pr-1">
                {auditLogs.length === 0 ? (
                  <p className="text-center text-slate-400 py-4">Chưa có nhật ký nào được ghi lại.</p>
                ) : (
                  auditLogs.map((log, idx) => (
                    <div
                      key={log.traceId || idx}
                      className="p-2 bg-white border border-slate-200 rounded-xl flex items-center justify-between gap-2 font-mono text-[10px]"
                    >
                      <div>
                        <span className="font-bold text-indigo-700">[{log.traceId}]</span>{' '}
                        <span className="text-slate-700">{log.action}: {log.targetEmail}</span>
                        <div className="text-slate-400 text-[9px]">{log.timestamp} • bởi {log.operator}</div>
                      </div>
                      <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold shrink-0">
                        {log.status}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : null}

          {/* Giao diện Báo Lỗi Tự Động Từ Người Dùng */}
          {showErrorReports ? (
            <div className="border border-rose-200 rounded-2xl p-3 bg-rose-50/40 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                <span className="flex items-center gap-1.5">
                  <Bug className="w-4 h-4 text-rose-600" />
                  <span>Lỗi Ứng Dụng Tự Động Ghi Nhận ({errorReports.length})</span>
                </span>
                <div className="flex items-center gap-2">
                  {errorReports.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearAllReports}
                      className="text-rose-600 hover:underline cursor-pointer font-bold"
                    >
                      Xóa tất cả
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowErrorReports(false)}
                    className="text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    Đóng
                  </button>
                </div>
              </div>
              <div className="max-h-72 overflow-y-auto space-y-1.5 text-[11px] pr-1">
                {errorReports.length === 0 ? (
                  <p className="text-center text-slate-400 py-4">Chưa ghi nhận lỗi nào từ người dùng. Ứng dụng đang hoạt động ổn định!</p>
                ) : (
                  errorReports.map((report) => (
                    <div
                      key={report.id}
                      className="p-2.5 bg-white border border-rose-200 rounded-xl space-y-1"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-mono font-bold text-rose-800 break-all">{report.message || 'Lỗi không rõ nội dung'}</p>
                        <button
                          type="button"
                          onClick={() => handleDeleteReport(report.id)}
                          className="text-slate-400 hover:text-rose-600 shrink-0 cursor-pointer"
                          title="Xóa báo cáo này"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="text-slate-500 flex items-center gap-2 flex-wrap text-[10px]">
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-bold">{report.context || report.severity}</span>
                        <span>{report.userEmail || 'khách'}</span>
                        <span>•</span>
                        <span>{report.createdAt?.toDate ? report.createdAt.toDate().toLocaleString('vi-VN') : 'vừa xong'}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : null}

          {/* Danh Sách Tài Khoản Quản Trị Hợp Nhất */}
          <div>
            <div className="flex items-center justify-between mb-2 text-xs font-extrabold text-slate-800">
              <span className="flex items-center gap-1.5">
                <Users className="w-4 h-4 text-indigo-600" />
                <span>Danh Sách Tài Khoản Admin Đã Phân Quyền ({accounts.length})</span>
              </span>
              <button
                type="button"
                onClick={() => loadData(true)}
                className="text-indigo-600 hover:underline cursor-pointer flex items-center gap-1"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Làm mới</span>
              </button>
            </div>

            {isLoading ? (
              <p className="p-6 text-center text-xs text-slate-500">Đang tải danh sách phân quyền…</p>
            ) : accounts.length === 0 ? (
              <div className="p-6 text-center border-2 border-dashed border-slate-200 rounded-2xl bg-slate-50">
                <p className="text-xs font-bold text-slate-600">Chưa có tài khoản nào được phân quyền</p>
                <p className="text-[11px] text-slate-400 mt-1">Dán Gmail vào ô phía trên để cấp quyền tức thì.</p>
              </div>
            ) : (
              <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
                {accounts.map((item) => (
                  <div
                    key={item.id || item.email}
                    className={`p-3 bg-white border rounded-2xl flex items-center justify-between gap-3 shadow-2xs transition ${
                      item.isMaster
                        ? 'border-amber-300 bg-amber-50/20'
                        : item.active
                        ? 'border-slate-200 hover:border-indigo-300'
                        : 'border-rose-200 bg-rose-50/20 opacity-75'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {item.isMaster ? (
                          <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0" />
                        ) : (
                          <UserCheck className="w-4 h-4 text-indigo-600 shrink-0" />
                        )}
                        <span className="text-xs font-extrabold text-slate-900 font-mono truncate">
                          {item.email}
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[9px] font-black bg-purple-100 text-purple-900 border border-purple-200">
                          👑 ADMIN (MAXIMUM PRO)
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-2">
                        <span>{item.title || 'Quản trị viên'}</span>
                        <span>•</span>
                        <span className={item.active ? 'text-emerald-600 font-bold' : 'text-rose-600 font-bold'}>
                          {item.active ? 'Đang hoạt động' : 'Tạm khóa'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {/* Nút Sao chép liên kết nhanh */}
                      <button
                        type="button"
                        onClick={() => handleCopyQuickLink(item.email)}
                        className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition cursor-pointer"
                        title={`Sao chép link đăng nhập cho ${item.email}`}
                      >
                        {copiedEmail === item.email ? (
                          <Check className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>

                      {!item.isMaster && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(item)}
                            className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition cursor-pointer ${
                              item.active
                                ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                                : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            }`}
                          >
                            {item.active ? 'Khóa' : 'Mở khóa'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemove(item)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl cursor-pointer transition"
                            title={`Thu hồi quyền của ${item.email}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer Modal */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600 shrink-0">
          <div className="flex items-center gap-1.5 text-[11px]">
            <KeyRound className="w-3.5 h-3.5 text-amber-600" />
            <span>Mọi tài khoản trong danh sách đăng nhập bằng Google là có toàn quyền Admin ngay.</span>
          </div>
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              className="text-rose-600 hover:text-rose-700 font-bold flex items-center gap-1 transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Đăng xuất</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
