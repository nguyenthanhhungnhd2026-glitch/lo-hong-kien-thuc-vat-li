import React, { useMemo, useState } from 'react';
import { BookOpen, Plus, Search, X } from 'lucide-react';
import {
  ERROR_GROUPS,
  ERROR_GROUP_LIST,
  PHYSICS_CURRICULUM,
} from '../data/physicsCurriculum';
import type { ErrorGroupKey, GradeLevel, PhysicsErrorItem } from '../types';
import { MathText } from './MathText';

interface ErrorBankTabProps {
  errors: PhysicsErrorItem[];
  onRefresh: () => Promise<void>;
}

export const ErrorBankTab: React.FC<ErrorBankTabProps> = ({ errors, onRefresh }) => {
  const [gradeFilter, setGradeFilter] = useState<'ALL' | GradeLevel>('ALL');
  const [chapterFilter, setChapterFilter] = useState<string>('ALL');
  const [groupFilter, setGroupFilter] = useState<'ALL' | ErrorGroupKey>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Modal propose new error
  const [showModal, setShowModal] = useState(false);
  const [newKhoi, setNewKhoi] = useState<GradeLevel>('12');
  const [newChuong, setNewChuong] = useState<string>(PHYSICS_CURRICULUM['12'].chapters[0]);
  const [newNhom, setNewNhom] = useState<ErrorGroupKey>('LOAI_1_TOAN_DON_VI');
  const [newTenLoi, setNewTenLoi] = useState('');
  const [newBieuHien, setNewBieuHien] = useState('');
  const [newGocRe, setNewGocRe] = useState('');
  const [newBaiVa, setNewBaiVa] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const approvedErrors = useMemo(
    () => errors.filter((e) => e.trang_thai === 'Duyet'),
    [errors]
  );

  const availableChapters = useMemo(() => {
    if (gradeFilter === 'ALL') return [];
    return PHYSICS_CURRICULUM[gradeFilter].chapters;
  }, [gradeFilter]);

  const filteredErrors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return approvedErrors.filter((e) => {
      if (gradeFilter !== 'ALL' && e.khoi !== gradeFilter) return false;
      if (chapterFilter !== 'ALL' && e.chuong !== chapterFilter) return false;
      if (groupFilter !== 'ALL' && e.nhom_loi !== groupFilter) return false;
      if (q) {
        const haystack = `${e.ten_loi} ${e.bieu_hien} ${e.goc_re} ${e.bai_va_3_phut} ${e.chuong}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [approvedErrors, gradeFilter, chapterFilter, groupFilter, searchQuery]);

  const handleProposeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTenLoi.trim()) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const resp = await fetch('/api/error-bank', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add_error',
          khoi: newKhoi,
          chuong: newChuong,
          nhom_loi: newNhom,
          ten_loi: newTenLoi.trim(),
          bieu_hien: newBieuHien.trim(),
          goc_re: newGocRe.trim(),
          bai_va_3_phut: newBaiVa.trim(),
          trang_thai: 'Cho_duyet',
          nguon: 'hoc_sinh',
        }),
      });
      const json = await resp.json();
      if (!resp.ok) throw new Error(json.error || 'Không gửi được đề xuất.');
      setNewTenLoi('');
      setNewBieuHien('');
      setNewGocRe('');
      setNewBaiVa('');
      setShowModal(false);
      setFeedback('Đã gửi đề xuất lỗi sai mới (trạng thái Chờ duyệt) tới giáo viên.');
      await onRefresh();
    } catch (err) {
      setFeedback((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Propose CTA */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-sky-600 shrink-0" />
            Kho Lỗi Sai Vật Lí 10-11-12 (KNTT)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            Hiển thị {filteredErrors.length} / {approvedErrors.length} lỗ hổng đã được giáo viên kiểm duyệt
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowModal(true)}
          className="min-h-[44px] px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          + Đề xuất lỗi sai mới
        </button>
      </div>

      {feedback && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-xs font-medium text-emerald-900 flex items-center justify-between gap-2">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-emerald-700 hover:text-emerald-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-4 flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
            {(['ALL', '10', '11', '12'] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => {
                  setGradeFilter(g);
                  setChapterFilter('ALL');
                }}
                className={`flex-1 min-h-[38px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  gradeFilter === g
                    ? 'bg-white text-sky-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {g === 'ALL' ? 'Tất cả' : `Lớp ${g}`}
              </button>
            ))}
          </div>

          <div className="lg:col-span-4">
            <select
              value={chapterFilter}
              onChange={(e) => setChapterFilter(e.target.value)}
              disabled={gradeFilter === 'ALL'}
              className="w-full min-h-[44px] px-3 bg-white border border-slate-200 disabled:bg-slate-50 disabled:text-slate-400 rounded-xl text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              <option value="ALL">
                {gradeFilter === 'ALL' ? 'Chọn khối để lọc theo chương' : 'Tất cả các chương'}
              </option>
              {availableChapters.map((ch) => (
                <option key={ch} value={ch}>
                  {ch}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-4 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm lỗi (km/h, Kelvin, từ thông...)"
              className="w-full min-h-[44px] pl-9 pr-3 bg-white border border-slate-200 rounded-xl text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <button
            type="button"
            onClick={() => setGroupFilter('ALL')}
            className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              groupFilter === 'ALL'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            4 Nhóm lỗi
          </button>
          {ERROR_GROUP_LIST.map((grp) => (
            <button
              key={grp.key}
              type="button"
              onClick={() => setGroupFilter(grp.key)}
              className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                groupFilter === grp.key
                  ? 'bg-sky-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {grp.shortName}
            </button>
          ))}
        </div>
      </div>

      {/* Error Cards Grid */}
      {filteredErrors.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
          Không có lỗi sai nào khớp với bộ lọc hiện tại.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredErrors.map((err) => {
            const grp = ERROR_GROUPS[err.nhom_loi];
            return (
              <article
                key={err.id}
                className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3 flex flex-col justify-between"
              >
                <div className="space-y-2">
                  {/* Quiet unboxed metadata line */}
                  <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-slate-700">Lớp {err.khoi}</span>
                    <span aria-hidden="true">·</span>
                    <span>{err.chuong}</span>
                    <span aria-hidden="true">·</span>
                    <span className={grp.accentText}>{grp.shortName}</span>
                  </div>

                  <h3 className="text-sm font-bold text-slate-900 leading-snug">
                    <MathText text={err.ten_loi} />
                  </h3>

                  {err.bieu_hien && (
                    <div className="text-xs text-slate-700">
                      <span className="font-semibold text-slate-900">Biểu hiện hay gặp: </span>
                      <MathText text={err.bieu_hien} />
                    </div>
                  )}

                  {err.goc_re && (
                    <div className="text-xs text-slate-600">
                      <span className="font-semibold text-slate-800">Gốc rễ: </span>
                      <MathText text={err.goc_re} />
                    </div>
                  )}
                </div>

                {err.bai_va_3_phut && (
                  <div className="pt-3 border-t border-slate-100 text-xs text-slate-800">
                    <span className="font-semibold text-sky-700">Cách vá 3 phút: </span>
                    <MathText text={err.bai_va_3_phut} />
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Modal: Propose New Error */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl p-5 max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Đề xuất lỗi sai mới</h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleProposeSubmit} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Khối</label>
                  <select
                    value={newKhoi}
                    onChange={(e) => {
                      const g = e.target.value as GradeLevel;
                      setNewKhoi(g);
                      setNewChuong(PHYSICS_CURRICULUM[g].chapters[0]);
                    }}
                    className="w-full min-h-[44px] px-3 border border-slate-200 rounded-xl text-sm"
                  >
                    <option value="10">Lớp 10</option>
                    <option value="11">Lớp 11</option>
                    <option value="12">Lớp 12</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nhóm lỗi</label>
                  <select
                    value={newNhom}
                    onChange={(e) => setNewNhom(e.target.value as ErrorGroupKey)}
                    className="w-full min-h-[44px] px-3 border border-slate-200 rounded-xl text-sm"
                  >
                    {ERROR_GROUP_LIST.map((g) => (
                      <option key={g.key} value={g.key}>
                        {g.shortName}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Chương học</label>
                <select
                  value={newChuong}
                  onChange={(e) => setNewChuong(e.target.value)}
                  className="w-full min-h-[44px] px-3 border border-slate-200 rounded-xl text-sm"
                >
                  {PHYSICS_CURRICULUM[newKhoi].chapters.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tên lỗi sai *
                </label>
                <input
                  type="text"
                  required
                  value={newTenLoi}
                  onChange={(e) => setNewTenLoi(e.target.value)}
                  placeholder="VD: Quên đổi đơn vị cm^2 sang m^2 khi tính từ thông"
                  className="w-full min-h-[44px] px-3 border border-slate-200 rounded-xl text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Biểu hiện (có thể dùng $...$ cho công thức)
                </label>
                <textarea
                  rows={2}
                  value={newBieuHien}
                  onChange={(e) => setNewBieuHien(e.target.value)}
                  placeholder="VD: Thay $S = 20$ thay vì $S = 20\\times 10^{-4}\\text{ m}^2$"
                  className="w-full p-3 border border-slate-200 rounded-xl text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Gốc rễ</label>
                <input
                  type="text"
                  value={newGocRe}
                  onChange={(e) => setNewGocRe(e.target.value)}
                  placeholder="VD: Nhầm $1\\text{ cm}^2 = 10^{-2}\\text{ m}^2$"
                  className="w-full min-h-[44px] px-3 border border-slate-200 rounded-xl text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Bài vá 3 phút</label>
                <textarea
                  rows={2}
                  value={newBaiVa}
                  onChange={(e) => setNewBaiVa(e.target.value)}
                  placeholder="VD: Nhớ $1\\text{ cm}^2 = (10^{-2}\\text{ m})^2 = 10^{-4}\\text{ m}^2$"
                  className="w-full p-3 border border-slate-200 rounded-xl text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="min-h-[44px] px-4 py-2 bg-slate-100 text-slate-700 text-xs font-semibold rounded-xl"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] px-5 py-2 bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold rounded-xl"
                >
                  {submitting ? 'Đang gửi...' : 'Gửi chờ duyệt'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
