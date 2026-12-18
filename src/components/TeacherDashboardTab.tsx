import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Download,
  FileSpreadsheet,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  ERROR_GROUPS,
  ERROR_GROUP_LIST,
  PHYSICS_CURRICULUM,
} from '../data/physicsCurriculum';
import type {
  ErrorGroupKey,
  GradeLevel,
  PhysicsErrorItem,
  StudentReportItem,
} from '../types';
import { MathText } from './MathText';

interface TeacherDashboardTabProps {
  teacherToken: string | null;
  onAuthenticated: (token: string) => void;
  errors: PhysicsErrorItem[];
  reports: StudentReportItem[];
  onRefreshAll: (forceRemote?: boolean) => Promise<void>;
}

const SAMPLE_GAS_CODE = `// Dán vào Tiện ích mở rộng -> Apps Script trong Google Sheet
// Tạo 2 trang tính tên chính xác: "Kho_Lo_Sai" và "Nhat_Ky_HS"

function doGet(e) {
  var type = (e.parameter.type || 'errors').toLowerCase();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheetName = type === 'reports' ? 'Nhat_Ky_HS' : 'Kho_Lo_Sai';
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) return jsonOut([]);
  var rows = sheet.getDataRange().getValues();
  if (rows.length < 2) return jsonOut([]);
  var headers = rows[0];
  var data = [];
  for (var i = 1; i < rows.length; i++) {
    var obj = {};
    for (var j = 0; j < headers.length; j++) {
      obj[headers[j]] = rows[i][j];
    }
    data.push(obj);
  }
  return jsonOut(data);
}

function doPost(e) {
  var body = JSON.parse(e.postData.contents || '{}');
  var action = body.action || '';
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (action === 'add_error') {
    var s = ss.getSheetByName('Kho_Lo_Sai');
    s.appendRow([body.id, body.khoi, body.chuong, body.nhom_loi, body.ten_loi, body.bieu_hien, body.goc_re, body.bai_va_3_phut, body.trang_thai, body.nguon, body.ngay_tao]);
  } else if (action === 'approve_error' || action === 'delete_error') {
    var s = ss.getSheetByName('Kho_Lo_Sai');
    var rows = s.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      if (String(rows[i][0]) === String(body.id)) {
        if (action === 'approve_error') s.getRange(i + 1, 9).setValue('Duyet');
        if (action === 'delete_error') s.deleteRow(i + 1);
        break;
      }
    }
  } else if (action === 'add_report') {
    var r = ss.getSheetByName('Nhat_Ky_HS');
    r.appendRow([body.id, body.thoi_gian, body.ma_lop, body.ma_hs, body.khoi, body.chuong, body.nhom_loi, body.ten_loi, body.ket_qua_lan_1, body.ket_qua_lan_2 || '', body.da_tu_sua]);
  }
  return jsonOut({ ok: true });
}

function jsonOut(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}`;

export const TeacherDashboardTab: React.FC<TeacherDashboardTabProps> = ({
  teacherToken,
  onAuthenticated,
  errors,
  reports,
  onRefreshAll,
}) => {
  // Auth state
  const [pinInput, setPinInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  // Settings state
  const [gasUrl, setGasUrl] = useState('');
  const [backupKeyInput, setBackupKeyInput] = useState('');
  const [hasSystemKey, setHasSystemKey] = useState(false);
  const [hasBackupKey, setHasBackupKey] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [showGasGuide, setShowGasGuide] = useState(false);

  // AI Suggest 5 classic errors
  const [sugKhoi, setSugKhoi] = useState<GradeLevel>('12');
  const [sugChuong, setSugChuong] = useState<string>(PHYSICS_CURRICULUM['12'].chapters[0]);
  const [suggesting, setSuggesting] = useState(false);

  // Direct add form
  const [showAddForm, setShowAddForm] = useState(false);
  const [addKhoi, setAddKhoi] = useState<GradeLevel>('12');
  const [addChuong, setAddChuong] = useState<string>(PHYSICS_CURRICULUM['12'].chapters[0]);
  const [addNhom, setAddNhom] = useState<ErrorGroupKey>('LOAI_1_TOAN_DON_VI');
  const [addTenLoi, setAddTenLoi] = useState('');
  const [addBieuHien, setAddBieuHien] = useState('');
  const [addGocRe, setAddGocRe] = useState('');
  const [addBaiVa, setAddBaiVa] = useState('');

  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!teacherToken) return;
    fetch('/api/teacher/settings', {
      headers: { Authorization: `Bearer ${teacherToken}` },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) {
          setGasUrl(data.gasUrl || '');
          setHasSystemKey(Boolean(data.hasSystemKey));
          setHasBackupKey(Boolean(data.hasBackupKey));
        }
      })
      .catch(() => {});
  }, [teacherToken]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setLoggingIn(true);
    try {
      const resp = await fetch('/api/teacher/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pinInput }),
      });
      const json = await resp.json();
      if (!resp.ok || !json.token) {
        throw new Error(json.error || 'Sai mã PIN.');
      }
      setPinInput('');
      onAuthenticated(json.token);
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setLoggingIn(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teacherToken) return;
    setSavingSettings(true);
    setStatusMsg(null);
    try {
      const resp = await fetch('/api/teacher/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${teacherToken}`,
        },
        body: JSON.stringify({
          gasUrl,
          backupApiKey: backupKeyInput.trim() || undefined,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Lỗi lưu cài đặt.');
      setHasSystemKey(Boolean(json.hasSystemKey));
      setHasBackupKey(Boolean(json.hasBackupKey));
      setBackupKeyInput('');
      setStatusMsg('Đã lưu cấu hình đồng bộ & API dự phòng trên máy chủ.');
    } catch (err) {
      setStatusMsg((err as Error).message);
    } finally {
      setSavingSettings(false);
    }
  };

  const handleClearBackupKey = async () => {
    if (!teacherToken) return;
    const resp = await fetch('/api/teacher/settings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({ clearBackupKey: true }),
    });
    if (resp.ok) {
      setHasBackupKey(false);
      setStatusMsg('Đã xóa API Key dự phòng cá nhân.');
    }
  };

  const handleManualRefresh = async () => {
    setRefreshing(true);
    setStatusMsg(null);
    try {
      await onRefreshAll(true);
      setStatusMsg('Đã làm mới dữ liệu Kho lỗi sai và Nhật ký học sinh.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleApproveError = async (id: string) => {
    if (!teacherToken) return;
    const resp = await fetch('/api/error-bank', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({ action: 'approve_error', id }),
    });
    if (resp.ok) {
      await onRefreshAll(false);
    }
  };

  const handleDeleteError = async (id: string) => {
    if (!teacherToken) return;
    const resp = await fetch('/api/error-bank', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({ action: 'delete_error', id }),
    });
    if (resp.ok) {
      await onRefreshAll(false);
    }
  };

  const handleSuggestErrors = async () => {
    if (!teacherToken) return;
    setSuggesting(true);
    setStatusMsg(null);
    try {
      const resp = await fetch('/api/suggest-errors', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${teacherToken}`,
        },
        body: JSON.stringify({ khoi: sugKhoi, chuong: sugChuong }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Không gợi ý được lỗi.');
      setStatusMsg(`AI đã thêm ${json.added?.length || 5} lỗi kinh điển vào mục Chờ duyệt.`);
      await onRefreshAll(false);
    } catch (err) {
      setStatusMsg((err as Error).message);
    } finally {
      setSuggesting(false);
    }
  };

  const handleAddApprovedError = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teacherToken || !addTenLoi.trim()) return;
    const resp = await fetch('/api/error-bank', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${teacherToken}`,
      },
      body: JSON.stringify({
        action: 'add_error',
        khoi: addKhoi,
        chuong: addChuong,
        nhom_loi: addNhom,
        ten_loi: addTenLoi.trim(),
        bieu_hien: addBieuHien.trim(),
        goc_re: addGocRe.trim(),
        bai_va_3_phut: addBaiVa.trim(),
        trang_thai: 'Duyet',
        nguon: 'giao_vien',
      }),
    });
    if (resp.ok) {
      setAddTenLoi('');
      setAddBieuHien('');
      setAddGocRe('');
      setAddBaiVa('');
      setShowAddForm(false);
      setStatusMsg('Đã thêm lỗi sai mới vào Kho đã duyệt.');
      await onRefreshAll(false);
    }
  };

  const pendingErrors = useMemo(
    () => errors.filter((e) => e.trang_thai === 'Cho_duyet'),
    [errors]
  );
  const approvedCount = useMemo(
    () => errors.filter((e) => e.trang_thai === 'Duyet').length,
    [errors]
  );

  // Analytics from Nhat_Ky_HS
  const stats = useMemo(() => {
    const total = reports.length;
    const correctFirst = reports.filter((r) => r.ket_qua_lan_1 === 'DUNG').length;
    const neededFix = reports.filter((r) => r.ket_qua_lan_1 === 'CON_SAI').length;
    const fixedSuccess = reports.filter((r) => r.da_tu_sua).length;
    const selfRepairRate = neededFix > 0 ? Math.round((fixedSuccess / neededFix) * 100) : 0;

    const groupCounts: Record<ErrorGroupKey, number> = {
      LOAI_1_TOAN_DON_VI: 0,
      LOAI_2_DINH_LUAT_DAU: 0,
      LOAI_3_DO_THI_SAI_SO: 0,
      LOAI_4_MO_HINH_DIEU_KIEN: 0,
    };
    for (const r of reports) {
      if (r.nhom_loi !== 'KHONG_CO_LOI' && r.nhom_loi in groupCounts) {
        groupCounts[r.nhom_loi] += 1;
      }
    }
    const totalErrorsLogged = Object.values(groupCounts).reduce((a, b) => a + b, 0);

    return {
      total,
      correctFirst,
      neededFix,
      fixedSuccess,
      selfRepairRate,
      groupCounts,
      totalErrorsLogged,
    };
  }, [reports]);

  const handleExportCsv = () => {
    const headers = [
      'ID',
      'Thời gian',
      'Mã lớp',
      'Mã HS',
      'Khối',
      'Chương',
      'Nhóm lỗi',
      'Tên lỗi',
      'Kết quả Lần 1',
      'Kết quả Lần 2',
      'Đã tự sửa',
    ];
    const escapeCsv = (val: unknown) => {
      const s = String(val ?? '').replace(/"/g, '""');
      return `"${s}"`;
    };
    const rows = reports.map((r) =>
      [
        r.id,
        r.thoi_gian,
        r.ma_lop,
        r.ma_hs,
        r.khoi,
        r.chuong,
        r.nhom_loi,
        r.ten_loi,
        r.ket_qua_lan_1,
        r.ket_qua_lan_2 || '',
        r.da_tu_sua ? 'Có' : 'Không',
      ]
        .map(escapeCsv)
        .join(',')
    );
    const csvContent = '\uFEFF' + [headers.map(escapeCsv).join(','), ...rows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `nhat_ky_vat_li_kntt_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(errors, null, 2)], {
      type: 'application/json;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `kho_lo_sai_vat_li_kntt_${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (!teacherToken) {
    return (
      <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-slate-700">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Khu vực Giáo viên</h2>
            <p className="text-xs text-slate-500">Nhập mã PIN để duyệt kho lỗi và xem thống kê lớp</p>
          </div>
        </div>

        <form onSubmit={handleLogin} className="space-y-3">
          <div>
            <label htmlFor="teacher-pin" className="block text-xs font-semibold text-slate-700 mb-1">
              Mã PIN giáo viên
            </label>
            <input
              id="teacher-pin"
              type="password"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Nhập mã PIN (mặc định: GV2026)"
              className="w-full min-h-[44px] px-3 bg-white border border-slate-200 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-sky-500"
              required
            />
          </div>
          {authError && <p className="text-xs text-rose-600 font-medium">{authError}</p>}
          <button
            type="submit"
            disabled={loggingIn}
            className="w-full min-h-[44px] bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl transition-colors"
          >
            {loggingIn ? 'Đang xác thực...' : 'Mở khóa Bảng điều khiển'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {statusMsg && (
        <div className="bg-sky-50 border border-sky-200 rounded-xl px-4 py-3 text-xs font-medium text-sky-900 flex items-center justify-between gap-2">
          <span>{statusMsg}</span>
          <button type="button" onClick={() => setStatusMsg(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 1. Sync & Backup API Settings */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Cấu hình Đồng bộ Google Sheets & API Dự phòng
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {hasSystemKey
                ? 'API hệ thống đang hoạt động'
                : hasBackupKey
                ? 'Đang dùng API Key dự phòng cá nhân trên máy chủ'
                : 'Chưa phát hiện key hệ thống — có thể nhập API Key dự phòng bên dưới'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowGasGuide((v) => !v)}
              className="min-h-[40px] px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Code2 className="w-3.5 h-3.5" />
              Mã Apps Script mẫu
            </button>
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={refreshing}
              className="min-h-[40px] px-3 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Làm mới dữ liệu
            </button>
          </div>
        </div>

        <form onSubmit={handleSaveSettings} className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-6 space-y-1">
            <label className="block text-xs font-semibold text-slate-700">
              URL Google Apps Script (doGet & doPost)
            </label>
            <input
              type="url"
              value={gasUrl}
              onChange={(e) => setGasUrl(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
              className="w-full min-h-[44px] px-3 bg-white border border-slate-200 rounded-xl text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div className="lg:col-span-4 space-y-1">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-slate-700 flex items-center gap-1">
                <KeyRound className="w-3.5 h-3.5 text-slate-500" />
                API Key dự phòng cá nhân (tùy chọn)
              </label>
              {hasBackupKey && (
                <button
                  type="button"
                  onClick={handleClearBackupKey}
                  className="text-[11px] text-rose-600 hover:underline"
                >
                  Xóa key dự phòng
                </button>
              )}
            </div>
            <input
              type="password"
              value={backupKeyInput}
              onChange={(e) => setBackupKeyInput(e.target.value)}
              placeholder={hasBackupKey ? '•••••••• (Đã lưu trên máy chủ)' : 'Nhập khi key hệ thống thiếu/hết hạn'}
              className="w-full min-h-[44px] px-3 bg-white border border-slate-200 rounded-xl text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div className="lg:col-span-2">
            <button
              type="submit"
              disabled={savingSettings}
              className="w-full min-h-[44px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              {savingSettings ? 'Đang lưu...' : 'Lưu cài đặt'}
            </button>
          </div>
        </form>

        {showGasGuide && (
          <div className="p-3.5 bg-slate-900 text-slate-100 rounded-xl space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold">Google Apps Script mẫu (Triển khai dưới dạng Web App · Quyền truy cập: Bất kỳ ai)</span>
              <button
                type="button"
                onClick={() => navigator.clipboard?.writeText(SAMPLE_GAS_CODE)}
                className="px-2.5 py-1 bg-slate-700 hover:bg-slate-600 rounded text-xs"
              >
                Sao chép mã
              </button>
            </div>
            <pre className="text-[11px] font-mono overflow-x-auto max-h-56 leading-relaxed">
              {SAMPLE_GAS_CODE}
            </pre>
          </div>
        )}
      </section>

      {/* 2. Duyệt lỗi mới & AI Gợi ý */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Duyệt lỗi mới (từ AI / đồng nghiệp) · {pendingErrors.length} chờ duyệt
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Chỉ các lỗi được duyệt mới tự động nạp vào bộ tiêu chí chấm bài của AI
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="min-h-[44px] px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            + Tự thêm Lỗ sai mới
          </button>
        </div>

        {/* AI Suggest 5 classic errors bar */}
        <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 flex-1">
            <select
              value={sugKhoi}
              onChange={(e) => {
                const g = e.target.value as GradeLevel;
                setSugKhoi(g);
                setSugChuong(PHYSICS_CURRICULUM[g].chapters[0]);
              }}
              className="min-h-[44px] px-3 bg-white border border-slate-200 rounded-xl text-xs font-medium"
            >
              <option value="10">Vật lí 10</option>
              <option value="11">Vật lí 11</option>
              <option value="12">Vật lí 12</option>
            </select>
            <select
              value={sugChuong}
              onChange={(e) => setSugChuong(e.target.value)}
              className="min-h-[44px] px-3 bg-white border border-slate-200 rounded-xl text-xs font-medium"
            >
              {PHYSICS_CURRICULUM[sugKhoi].chapters.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={handleSuggestErrors}
            disabled={suggesting}
            className="min-h-[44px] px-4 py-2 bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 text-white text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            {suggesting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Đang tạo 5 lỗi kinh điển...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                AI Gợi ý 5 lỗi kinh điển cho Chương đang chọn
              </>
            )}
          </button>
        </div>

        {/* Direct Add Approved Error Form */}
        {showAddForm && (
          <form
            onSubmit={handleAddApprovedError}
            className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3"
          >
            <div className="text-xs font-bold text-slate-900">Thêm lỗi sai trực tiếp (Trạng thái: Duyệt ngay)</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <select
                value={addKhoi}
                onChange={(e) => {
                  const g = e.target.value as GradeLevel;
                  setAddKhoi(g);
                  setAddChuong(PHYSICS_CURRICULUM[g].chapters[0]);
                }}
                className="min-h-[44px] px-3 bg-white border border-slate-200 rounded-xl text-xs"
              >
                <option value="10">Lớp 10</option>
                <option value="11">Lớp 11</option>
                <option value="12">Lớp 12</option>
              </select>
              <select
                value={addChuong}
                onChange={(e) => setAddChuong(e.target.value)}
                className="min-h-[44px] px-3 bg-white border border-slate-200 rounded-xl text-xs"
              >
                {PHYSICS_CURRICULUM[addKhoi].chapters.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                value={addNhom}
                onChange={(e) => setAddNhom(e.target.value as ErrorGroupKey)}
                className="min-h-[44px] px-3 bg-white border border-slate-200 rounded-xl text-xs"
              >
                {ERROR_GROUP_LIST.map((g) => (
                  <option key={g.key} value={g.key}>
                    {g.shortName}
                  </option>
                ))}
              </select>
            </div>
            <input
              type="text"
              required
              value={addTenLoi}
              onChange={(e) => setAddTenLoi(e.target.value)}
              placeholder="Tên lỗi sai *"
              className="w-full min-h-[44px] px-3 bg-white border border-slate-200 rounded-xl text-xs"
            />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                value={addBieuHien}
                onChange={(e) => setAddBieuHien(e.target.value)}
                placeholder="Biểu hiện (LaTeX)"
                className="min-h-[44px] px-3 bg-white border border-slate-200 rounded-xl text-xs"
              />
              <input
                type="text"
                value={addGocRe}
                onChange={(e) => setAddGocRe(e.target.value)}
                placeholder="Gốc rễ"
                className="min-h-[44px] px-3 bg-white border border-slate-200 rounded-xl text-xs"
              />
              <input
                type="text"
                value={addBaiVa}
                onChange={(e) => setAddBaiVa(e.target.value)}
                placeholder="Bài vá 3 phút"
                className="min-h-[44px] px-3 bg-white border border-slate-200 rounded-xl text-xs"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="min-h-[40px] px-3 text-xs text-slate-600"
              >
                Đóng
              </button>
              <button
                type="submit"
                className="min-h-[40px] px-4 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl"
              >
                Lưu & Duyệt ngay
              </button>
            </div>
          </form>
        )}

        {pendingErrors.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500">
            Hiện không có lỗi mới nào đang chờ duyệt.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {pendingErrors.map((item) => {
              const grp = ERROR_GROUPS[item.nhom_loi];
              return (
                <div
                  key={item.id}
                  className="py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div className="space-y-1 flex-1">
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-slate-700">Lớp {item.khoi}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.chuong}</span>
                      <span aria-hidden="true">·</span>
                      <span>{grp.shortName}</span>
                    </div>
                    <div className="text-sm font-bold text-slate-900">
                      <MathText text={item.ten_loi} />
                    </div>
                    {item.bieu_hien && (
                      <div className="text-xs text-slate-600">
                        Biểu hiện: <MathText text={item.bieu_hien} />
                      </div>
                    )}
                    {item.bai_va_3_phut && (
                      <div className="text-xs text-slate-700">
                        Bài vá: <MathText text={item.bai_va_3_phut} />
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleApproveError(item.id)}
                      className="min-h-[44px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Check className="w-4 h-4" />
                      Duyệt
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteError(item.id)}
                      className="min-h-[44px] px-4 py-2 bg-white border border-slate-200 hover:bg-rose-50 hover:text-rose-700 text-slate-700 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Trash2 className="w-4 h-4" />
                      Bỏ qua
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Analytics & Exports from Nhat_Ky_HS */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Thống kê tổng hợp từ Nhật ký Học sinh
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Dữ liệu ẩn danh theo Mã lớp & Mã HS
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="min-h-[44px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Xuất Excel (.csv UTF-8 BOM)
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="min-h-[44px] px-4 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              Xuất Kho Lỗ Sai (.json)
            </button>
          </div>
        </div>

        {/* KPI Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
            <div className="text-xs text-slate-500">Tổng lượt chẩn đoán</div>
            <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
              {stats.total}
            </div>
          </div>
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
            <div className="text-xs text-slate-500">Đúng ngay Lần 1</div>
            <div className="text-2xl font-bold text-emerald-700 font-mono tabular-nums mt-1">
              {stats.correctFirst}
            </div>
          </div>
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
            <div className="text-xs text-slate-500">Tỷ lệ HS tự sửa thành công</div>
            <div className="text-2xl font-bold text-sky-700 font-mono tabular-nums mt-1">
              {stats.selfRepairRate}%
            </div>
            <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
              {stats.fixedSuccess}/{stats.neededFix} bài cần sửa
            </div>
          </div>
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
            <div className="text-xs text-slate-500">Lỗi đã duyệt trong kho</div>
            <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
              {approvedCount}
            </div>
          </div>
        </div>

        {/* Distribution of 4 Physics Error Groups */}
        <div className="space-y-3 pt-2">
          <h3 className="text-sm font-bold text-slate-900">
            Phân bố 4 Nhóm Lỗ hổng Vật lí
          </h3>
          <div className="space-y-3">
            {ERROR_GROUP_LIST.map((grp) => {
              const count = stats.groupCounts[grp.key];
              const pct =
                stats.totalErrorsLogged > 0
                  ? Math.round((count / stats.totalErrorsLogged) * 100)
                  : 0;
              return (
                <div key={grp.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800">{grp.fullName}</span>
                    <span className="font-mono tabular-nums text-slate-600">
                      {count} lượt ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full ${grp.barColor} transition-all duration-300`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Recent Logs Table */}
        <div className="space-y-2 pt-2">
          <h3 className="text-sm font-bold text-slate-900">Nhật ký gần đây</h3>
          {reports.length === 0 ? (
            <div className="text-xs text-slate-500 py-4">
              Chưa có lượt chẩn đoán nào được ghi nhận.
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-3 font-semibold">Lớp · Mã HS</th>
                    <th className="py-2.5 px-3 font-semibold">Khối & Chương</th>
                    <th className="py-2.5 px-3 font-semibold">Lỗ hổng phát hiện</th>
                    <th className="py-2.5 px-3 font-semibold">Lần 1</th>
                    <th className="py-2.5 px-3 font-semibold">Tự sửa Lần 2</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reports.slice(0, 20).map((rep) => (
                    <tr key={rep.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        {rep.ma_lop} · {rep.ma_hs}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">
                        Lớp {rep.khoi} · {rep.chuong}
                      </td>
                      <td className="py-2.5 px-3 text-slate-800 max-w-xs">
                        <MathText text={rep.ten_loi} />
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`font-semibold ${
                            rep.ket_qua_lan_1 === 'DUNG' ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {rep.ket_qua_lan_1 === 'DUNG' ? '✓ Đúng' : '⚠ Còn sai'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {rep.ket_qua_lan_1 === 'DUNG' ? (
                          <span className="text-slate-400">—</span>
                        ) : rep.da_tu_sua ? (
                          <span className="font-semibold text-emerald-700">✓ Đã sửa đúng</span>
                        ) : (
                          <span className="text-slate-500">Chưa xong</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
