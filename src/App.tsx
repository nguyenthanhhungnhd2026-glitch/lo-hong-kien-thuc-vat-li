import React, { useCallback, useEffect, useState } from 'react';
import { BookOpen, GraduationCap, RefreshCw, ShieldAlert } from 'lucide-react';
import { ErrorBankTab } from './components/ErrorBankTab';
import { StudentWorkspace } from './components/StudentWorkspace';
import { TeacherDashboardTab } from './components/TeacherDashboardTab';
import type { PhysicsErrorItem, StudentReportItem } from './types';

type AppTab = 'student' | 'error_bank' | 'teacher';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('student');
  const [errors, setErrors] = useState<PhysicsErrorItem[]>([]);
  const [reports, setReports] = useState<StudentReportItem[]>([]);
  const [teacherToken, setTeacherToken] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  const loadAllData = useCallback(async (forceRemote = false) => {
    setSyncing(true);
    try {
      const qs = forceRemote ? '?refresh=1' : '';
      const [errResp, repResp] = await Promise.all([
        fetch(`/api/error-bank${qs}`),
        fetch(`/api/reports${qs}`),
      ]);
      if (errResp.ok) {
        const errJson = await errResp.json();
        if (Array.isArray(errJson.errors)) setErrors(errJson.errors);
      }
      if (repResp.ok) {
        const repJson = await repResp.json();
        if (Array.isArray(repJson.reports)) setReports(repJson.reports);
      }
    } catch {
      // Retain existing state if network temporarily unavailable
    } finally {
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    void loadAllData(false);
  }, [loadAllData]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Navigation Bar: 3-zone desktop contract, compact 52px mobile header */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-13 md:h-15 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('student')}
            className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 text-left"
          >
            Trợ Lý Vật Lí KNTT
          </button>

          {/* Zone 2: Desktop concise text nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('student')}
              className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'student'
                  ? 'border-sky-600 text-sky-700 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Học sinh tự sửa
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('error_bank')}
              className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'error_bank'
                  ? 'border-sky-600 text-sky-700 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Kho Lỗi Sai
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('teacher')}
              className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'teacher'
                  ? 'border-sky-600 text-sky-700 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              Giáo viên
            </button>
          </nav>

          {/* Zone 3: Single primary contextual action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => void loadAllData(true)}
              disabled={syncing}
              className="min-h-[40px] px-3.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              Đồng bộ
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pt-5 pb-24 md:pb-12">
        <div className="mb-5">
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight text-balance">
            {activeTab === 'student'
              ? 'Trợ Lý Tự Sửa Lỗ Hổng Vật Lí 10-11-12 (KNTT)'
              : activeTab === 'error_bank'
              ? 'Kho Lỗ Hổng Kiến Thức Vật Lí (KNTT)'
              : 'Bảng Điều Khiển & Kiểm Duyệt Giáo Viên'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            {activeTab === 'student'
              ? 'Chụp đề bài và bài làm viết tay để tìm đúng bước đầu tiên bị lệch và tự sửa trước khi mở mẹo giải nhanh.'
              : activeTab === 'error_bank'
              ? 'Tổng hợp các lỗi sai kinh điển theo 4 nhóm Vật lí 10-11-12 giúp học sinh phòng tránh bẫy đề thi.'
              : 'Quản lý đồng bộ Google Sheets, duyệt lỗ hổng mới từ AI và theo dõi tiến bộ tự sửa của lớp.'}
          </p>
        </div>

        {activeTab === 'student' && (
          <StudentWorkspace onReportLogged={() => void loadAllData(false)} />
        )}

        {activeTab === 'error_bank' && (
          <ErrorBankTab
            errors={errors}
            onRefresh={async () => {
              await loadAllData(false);
            }}
          />
        )}

        {activeTab === 'teacher' && (
          <TeacherDashboardTab
            teacherToken={teacherToken}
            onAuthenticated={setTeacherToken}
            errors={errors}
            reports={reports}
            onRefreshAll={loadAllData}
          />
        )}
      </main>

      {/* Mobile Bottom Tab Bar (Thumb-zone ergonomic navigation) */}
      <nav
        aria-label="Điều hướng chính"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-3 h-16 items-center">
          <button
            type="button"
            onClick={() => setActiveTab('student')}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors ${
              activeTab === 'student' ? 'text-sky-600' : 'text-slate-500'
            }`}
          >
            <GraduationCap className="w-5 h-5" />
            <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">
              Học sinh
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('error_bank')}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors ${
              activeTab === 'error_bank' ? 'text-sky-600' : 'text-slate-500'
            }`}
          >
            <BookOpen className="w-5 h-5" />
            <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">
              Kho Lỗi Sai
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('teacher')}
            className={`min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors ${
              activeTab === 'teacher' ? 'text-sky-600' : 'text-slate-500'
            }`}
          >
            <ShieldAlert className="w-5 h-5" />
            <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">
              Giáo viên
            </span>
          </button>
        </div>
      </nav>
    </div>
  );
}
