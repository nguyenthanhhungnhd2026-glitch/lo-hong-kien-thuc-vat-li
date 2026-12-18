import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileSearch,
  Loader2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Target,
  Zap,
} from 'lucide-react';
import { ERROR_GROUPS, PHYSICS_CURRICULUM } from '../data/physicsCurriculum';
import type {
  DiagnosisResult,
  GradeLevel,
  RemedyPackResult,
  TranscribeResult,
} from '../types';
import {
  compareNumericAnswer,
  getDailyQuotaUsage,
  incrementDailyQuota,
} from '../utils/quotaAndScoring';
import { ImageCaptureCard } from './ImageCaptureCard';
import { MathText } from './MathText';

interface StudentWorkspaceProps {
  onReportLogged?: () => void;
}

export const StudentWorkspace: React.FC<StudentWorkspaceProps> = ({ onReportLogged }) => {
  // Anonymous declaration
  const [khoi, setKhoi] = useState<GradeLevel>('12');
  const [chuong, setChuong] = useState<string>(PHYSICS_CURRICULUM['12'].chapters[0]);
  const [maLop, setMaLop] = useState<string>('');
  const [maHs, setMaHs] = useState<string>('');

  // Images
  const [problemImage, setProblemImage] = useState<string | null>(null);
  const [workImage, setWorkImage] = useState<string | null>(null);
  const [recheckImage, setRecheckImage] = useState<string | null>(null);

  // Step 1 OCR/Transcribe state
  const [transcribing, setTranscribing] = useState(false);
  const [transcribeData, setTranscribeData] = useState<TranscribeResult | null>(null);
  const [editedProblem, setEditedProblem] = useState('');
  const [editedWork, setEditedWork] = useState('');
  const [showLatexPreview, setShowLatexPreview] = useState(true);

  // Step 2 Diagnosis state
  const [diagnosing, setDiagnosing] = useState(false);
  const [diagnosis, setDiagnosis] = useState<(DiagnosisResult & { reportId?: string }) | null>(null);
  const [rechecking, setRechecking] = useState(false);

  // Remedy Pack state
  const [loadingRemedy, setLoadingRemedy] = useState(false);
  const [remedyPack, setRemedyPack] = useState<RemedyPackResult | null>(null);
  const [userAnswers, setUserAnswers] = useState<Record<number, string>>({});
  const [checkedAnswers, setCheckedAnswers] = useState<Record<number, boolean | null>>({});
  const [showSolution, setShowSolution] = useState<Record<number, boolean>>({});

  // Quota & Error
  const [quota, setQuota] = useState(() => getDailyQuotaUsage());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setChuong(PHYSICS_CURRICULUM[khoi].chapters[0]);
  }, [khoi]);

  const handleResetSession = () => {
    setProblemImage(null);
    setWorkImage(null);
    setRecheckImage(null);
    setTranscribeData(null);
    setEditedProblem('');
    setEditedWork('');
    setDiagnosis(null);
    setRemedyPack(null);
    setUserAnswers({});
    setCheckedAnswers({});
    setShowSolution({});
    setErrorMsg(null);
  };

  const handleTranscribe = async () => {
    setErrorMsg(null);
    if (!problemImage || !workImage) {
      setErrorMsg('Vui lòng chụp hoặc tải đủ Ảnh 1 (Đề bài) và Ảnh 2 (Bài làm viết tay).');
      return;
    }
    if (quota.remaining <= 0) {
      setErrorMsg('Thiết bị này đã dùng hết 6 lượt phân tích trong ngày hôm nay. Vui lòng quay lại vào ngày mai.');
      return;
    }

    setTranscribing(true);
    setDiagnosis(null);
    setRemedyPack(null);
    try {
      const resp = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'transcribe',
          khoi,
          chuong,
          problemImage,
          workImage,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json.error || 'Không đọc được ảnh đề bài và bài làm.');
      }
      const data = json as TranscribeResult;
      setTranscribeData(data);
      const summaryLines = [
        data.de_bai_tom_tat,
        data.dai_luong_cho_truoc?.length
          ? `Đại lượng cho trước: ${data.dai_luong_cho_truoc.join('; ')}`
          : '',
        data.yeu_cau_de_bai ? `Yêu cầu: ${data.yeu_cau_de_bai}` : '',
      ]
        .filter(Boolean)
        .join('\n');
      setEditedProblem(summaryLines);
      setEditedWork(data.bai_lam_phien_am || '');
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setTranscribing(false);
    }
  };

  const fetchRemedyPack = async (diag: DiagnosisResult) => {
    setLoadingRemedy(true);
    try {
      const resp = await fetch('/api/remedy-pack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          khoi,
          chuong,
          nhom_loi: diag.nhom_loi,
          ten_lo_hong: diag.ten_lo_hong,
        }),
      });
      const json = await resp.json();
      if (resp.ok && Array.isArray(json.cau_hoi)) {
        setRemedyPack(json as RemedyPackResult);
        setUserAnswers({});
        setCheckedAnswers({});
        setShowSolution({});
      }
    } catch {
      // Non-blocking if remedy pack fails
    } finally {
      setLoadingRemedy(false);
    }
  };

  const handleDiagnose = async () => {
    setErrorMsg(null);
    if (!editedProblem.trim() || !editedWork.trim()) {
      setErrorMsg('Vui lòng kiểm tra phần Đề bài và Phiên âm bài làm trước khi chấm.');
      return;
    }
    if (quota.remaining <= 0) {
      setErrorMsg('Thiết bị này đã hết 6 lượt phân tích trong ngày.');
      return;
    }

    setDiagnosing(true);
    try {
      const resp = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'diagnose',
          khoi,
          chuong,
          ma_lop: maLop,
          ma_hs: maHs,
          problemImage,
          workImage,
          de_bai_da_xac_nhan: editedProblem,
          bai_lam_da_xac_nhan: editedWork,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json.error || 'Lỗi khi chẩn đoán bài làm.');
      }
      const nextQuota = incrementDailyQuota();
      setQuota(nextQuota);
      const result = json as DiagnosisResult & { reportId?: string };
      setDiagnosis(result);
      onReportLogged?.();

      if (result.ket_luan === 'DUNG') {
        void fetchRemedyPack(result);
      }
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setDiagnosing(false);
    }
  };

  const handleRecheck = async () => {
    setErrorMsg(null);
    if (!recheckImage) {
      setErrorMsg('Vui lòng chụp hoặc tải ảnh bài làm đã tự sửa (Lần 2).');
      return;
    }

    setRechecking(true);
    try {
      const resp = await fetch('/api/recheck', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          khoi,
          chuong,
          de_bai_da_xac_nhan: editedProblem,
          loi_truoc_do: diagnosis?.ten_lo_hong || '',
          recheckImage,
          reportId: diagnosis?.reportId,
        }),
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json.error || 'Không thể kiểm tra bài tự sửa Lần 2.');
      }
      const result = json as DiagnosisResult;
      setDiagnosis((prev) => ({ ...result, reportId: prev?.reportId }));
      onReportLogged?.();

      if (result.ket_luan === 'DUNG') {
        void fetchRemedyPack(result);
      }
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setRechecking(false);
    }
  };

  const handleCheckRemedyAnswer = (idx: number, expected: string) => {
    const val = userAnswers[idx] || '';
    const ok = compareNumericAnswer(val, expected);
    setCheckedAnswers((prev) => ({ ...prev, [idx]: ok }));
  };

  const groupMeta =
    diagnosis && diagnosis.nhom_loi !== 'KHONG_CO_LOI'
      ? ERROR_GROUPS[diagnosis.nhom_loi]
      : null;

  return (
    <div className="space-y-6">
      {/* Khối 1: Khai báo ẩn danh & Chương trình */}
      <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">01. Khai báo ẩn danh & Chương học</h2>
            <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              Chỉ nhập mã lớp và mã học sinh, không nhập họ tên thật
            </p>
          </div>
          <div className="text-xs text-slate-600 font-mono tabular-nums">
            Còn {quota.remaining}/{quota.limit} lượt hôm nay
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          {/* Segmented Grade selector */}
          <div className="lg:col-span-4 space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700">Khối lớp (KNTT)</label>
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
              {(['10', '11', '12'] as GradeLevel[]).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setKhoi(g)}
                  className={`min-h-[40px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    khoi === g
                      ? 'bg-white text-sky-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Lớp {g}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-4 space-y-1.5">
            <label htmlFor="chuong-select" className="block text-xs font-semibold text-slate-700">
              Chương học
            </label>
            <select
              id="chuong-select"
              value={chuong}
              onChange={(e) => setChuong(e.target.value)}
              className="w-full min-h-[44px] px-3 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
            >
              {PHYSICS_CURRICULUM[khoi].chapters.map((ch) => (
                <option key={ch} value={ch}>
                  {ch}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2 space-y-1.5">
            <label htmlFor="ma-lop" className="block text-xs font-semibold text-slate-700">
              Mã lớp
            </label>
            <input
              id="ma-lop"
              type="text"
              value={maLop}
              onChange={(e) => setMaLop(e.target.value)}
              placeholder="VD: 12A1"
              maxLength={16}
              className="w-full min-h-[44px] px-3 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <div className="lg:col-span-2 space-y-1.5">
            <label htmlFor="ma-hs" className="block text-xs font-semibold text-slate-700">
              Mã HS (ẩn danh)
            </label>
            <input
              id="ma-hs"
              type="text"
              value={maHs}
              onChange={(e) => setMaHs(e.target.value)}
              placeholder="VD: HS01"
              maxLength={16}
              className="w-full min-h-[44px] px-3 bg-white border border-slate-200 rounded-xl text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>
        </div>
      </section>

      {/* Khối 2: Tải 2 ảnh */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">02. Tải 2 ảnh đề bài & bài làm viết tay</h2>
          {(problemImage || workImage || diagnosis) && (
            <button
              type="button"
              onClick={handleResetSession}
              className="min-h-[40px] px-3 text-xs font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Làm bài mới
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <ImageCaptureCard
            title="Ảnh 1 · Đề bài Vật lí"
            subtitle="Chụp rõ đề bài, hình vẽ hoặc đồ thị đính kèm"
            imageDataUrl={problemImage}
            onChange={setProblemImage}
            disabled={transcribing || diagnosing}
          />
          <ImageCaptureCard
            title="Ảnh 2 · Bài làm viết tay của em"
            subtitle="Dùng nút Che 12% mép trên nếu đầu trang có ghi tên"
            imageDataUrl={workImage}
            onChange={setWorkImage}
            showMaskButton
            disabled={transcribing || diagnosing}
          />
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <button
            type="button"
            onClick={handleTranscribe}
            disabled={!problemImage || !workImage || transcribing || diagnosing}
            className="min-h-[48px] px-5 py-3 bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 text-white text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            {transcribing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Đang đọc đề & phiên âm bài làm...
              </>
            ) : (
              <>
                <FileSearch className="w-4 h-4" />
                1. Đọc đề & Phiên âm bài làm
              </>
            )}
          </button>
        </div>
      </section>

      {errorMsg && (
        <div
          role="alert"
          className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-start gap-3 text-rose-900"
        >
          <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="text-sm leading-relaxed">{errorMsg}</div>
        </div>
      )}

      {/* Khối 3: Kiểm tra 2 giây đề & phiên âm */}
      {transcribeData && (
        <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                03. Kiểm tra nhanh số liệu đọc từ ảnh (2 giây)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {transcribeData.ghi_chu_doc_anh || 'Nếu chữ viết tay hơi mờ, em có thể sửa trực tiếp bên dưới trước khi kiểm tra.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowLatexPreview((v) => !v)}
              className="min-h-[40px] px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-medium rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              {showLatexPreview ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              {showLatexPreview ? 'Sửa văn bản thô' : 'Xem công thức chuẩn'}
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                Đề bài & Dữ kiện trích xuất
              </label>
              {showLatexPreview ? (
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 min-h-[120px]">
                  <MathText text={editedProblem} />
                </div>
              ) : (
                <textarea
                  rows={5}
                  value={editedProblem}
                  onChange={(e) => setEditedProblem(e.target.value)}
                  className="w-full p-3 bg-white border border-slate-200 rounded-xl text-sm font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              )}
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                Phiên âm bài làm viết tay của em
              </label>
              {showLatexPreview ? (
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 min-h-[120px]">
                  <MathText text={editedWork} />
                </div>
              ) : (
                <textarea
                  rows={5}
                  value={editedWork}
                  onChange={(e) => setEditedWork(e.target.value)}
                  className="w-full p-3 bg-white border border-slate-200 rounded-xl text-sm font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleDiagnose}
            disabled={diagnosing}
            className="w-full sm:w-auto min-h-[48px] px-6 py-3 bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            {diagnosing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Đang đối chiếu 4 bước Vật lí...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                2. Kiểm tra Lỗ hổng Vật lí
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </section>
      )}

      {/* Khối 4: Kết quả chẩn đoán */}
      {diagnosis && (
        <section className="space-y-5">
          {/* Status Banner & 4-Step Audit */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100">
              <div className="flex items-start gap-3">
                {diagnosis.ket_luan === 'DUNG' ? (
                  <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
                )}
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    {diagnosis.ket_luan === 'DUNG'
                      ? 'Hoàn thành chính xác!'
                      : 'Phát hiện lỗ hổng — Cần tự sửa trước khi mở đáp án'}
                  </h2>
                  <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                    <span>Lớp {khoi}</span>
                    <span aria-hidden="true">·</span>
                    <span>{chuong}</span>
                    {groupMeta && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-semibold text-slate-700">{groupMeta.shortName}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* 4-step breakdown */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {diagnosis.kiem_tra_4_buoc.map((step, i) => {
                const isOk = step.trang_thai === 'DUNG';
                const isFollow = step.trang_thai === 'LOI_KEO_THEO';
                const isErr = step.trang_thai === 'SAI';
                return (
                  <div
                    key={i}
                    className={`p-3.5 rounded-xl border ${
                      isOk
                        ? 'bg-emerald-50/50 border-emerald-200'
                        : isFollow
                        ? 'bg-sky-50/60 border-sky-200'
                        : isErr
                        ? 'bg-rose-50/60 border-rose-200'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-xs font-bold text-slate-900">{step.buoc}</span>
                      <span
                        className={`text-[11px] font-semibold ${
                          isOk
                            ? 'text-emerald-700'
                            : isFollow
                            ? 'text-sky-700'
                            : isErr
                            ? 'text-rose-700'
                            : 'text-slate-500'
                        }`}
                      >
                        {isOk
                          ? '✓ Đúng'
                          : isFollow
                          ? '✓ Đúng công thức (kéo theo)'
                          : isErr
                          ? '✕ Lệch ở đây'
                          : '— Chưa làm'}
                      </span>
                    </div>
                    <div className="text-xs text-slate-700">
                      <MathText text={step.nhan_xet} />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* 4 Sections for CON_SAI (or summary of strengths for DUNG) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-2">
              {/* (a) Bước em làm đúng */}
              <div className="space-y-2">
                <h3 className="text-sm font-bold text-emerald-800 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  (a) Bước em đã làm đúng
                </h3>
                <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-5">
                  {diagnosis.diem_lam_dung.map((item, idx) => (
                    <li key={idx}>
                      <MathText text={item} />
                    </li>
                  ))}
                </ul>
                {diagnosis.co_loi_keo_theo && diagnosis.giai_thich_loi_keo_theo && (
                  <div className="mt-2 p-3 bg-sky-50 border border-sky-200 rounded-xl text-xs text-sky-900">
                    <strong className="font-semibold">Ghi nhận Lỗi kéo theo: </strong>
                    <MathText text={diagnosis.giai_thich_loi_keo_theo} />
                  </div>
                )}
              </div>

              {diagnosis.ket_luan === 'CON_SAI' && (
                /* (b) Dòng đầu tiên bị lệch */
                <div className="space-y-2">
                  <h3 className="text-sm font-bold text-rose-800 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-rose-600" />
                    (b) Dòng đầu tiên bị lệch ({diagnosis.buoc_dau_tien_bi_lech})
                  </h3>
                  <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-sm text-rose-950">
                    <MathText text={diagnosis.dong_bi_lech_cu_the} />
                  </div>
                </div>
              )}
            </div>

            {diagnosis.ket_luan === 'CON_SAI' && (
              <>
                {/* (c) Tên Lỗ hổng + Gốc rễ + Bài vá 3 phút */}
                <div className="pt-4 border-t border-slate-100 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900">
                    (c) Chẩn đoán Lỗ hổng & Cách tự vá trong 3 phút
                  </h3>
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
                      <div className="text-xs font-semibold text-slate-500">Tên lỗ hổng</div>
                      <div className="text-sm font-bold text-slate-900">
                        <MathText text={diagnosis.ten_lo_hong} />
                      </div>
                      {groupMeta && (
                        <div className="text-xs text-slate-600 pt-1">{groupMeta.fullName}</div>
                      )}
                    </div>
                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
                      <div className="text-xs font-semibold text-slate-500">Gốc rễ vấn đề</div>
                      <div className="text-sm text-slate-800">
                        <MathText text={diagnosis.goc_re_van_de} />
                      </div>
                    </div>
                    <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-xl space-y-1">
                      <div className="text-xs font-semibold text-amber-900">Bài vá 3 phút</div>
                      <div className="text-sm text-slate-900">
                        <MathText text={diagnosis.bai_va_3_phut} />
                      </div>
                    </div>
                  </div>
                </div>

                {/* (d) Chụp lại bài đã tự sửa (Lần 2) */}
                <div className="pt-4 border-t border-slate-100 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-slate-900">
                      (d) Tự sửa vào vở rồi chụp lại để mở khóa Giải nhanh & Bài tập
                    </h3>
                    <span className="text-xs text-slate-500 flex items-center gap-1 whitespace-nowrap">
                      <Lock className="w-3.5 h-3.5" />
                      Đang khóa đáp án
                    </span>
                  </div>

                  <ImageCaptureCard
                    title="Ảnh bài làm đã tự sửa (Lần 2)"
                    subtitle="Viết lại từ bước bị lệch đến đáp số cuối cùng rồi chụp lại"
                    imageDataUrl={recheckImage}
                    onChange={setRecheckImage}
                    showMaskButton
                    disabled={rechecking}
                  />

                  <button
                    type="button"
                    onClick={handleRecheck}
                    disabled={!recheckImage || rechecking}
                    className="w-full sm:w-auto min-h-[48px] px-6 py-3 bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 text-white text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                  >
                    {rechecking ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Đang chấm bài tự sửa (Lần 2)...
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        Nộp kiểm tra bài tự sửa (Lần 2)
                      </>
                    )}
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Unlocked Blocks when DUNG */}
          {diagnosis.ket_luan === 'DUNG' && (
            <div className="space-y-5">
              {/* Block 1: Giải nhanh & Mẹo kiểm tra Vật lí */}
              <div className="bg-white border border-emerald-200 rounded-2xl p-4 sm:p-6 space-y-3">
                <div className="flex items-center gap-2 text-emerald-800">
                  <Zap className="w-5 h-5 text-emerald-600 shrink-0" />
                  <h3 className="text-base font-bold">Cách giải nhanh & Mẹo kiểm tra Vật lí</h3>
                </div>
                <div className="text-sm text-slate-800 leading-relaxed">
                  <MathText text={diagnosis.giai_nhanh_va_meo} />
                </div>
                {diagnosis.canh_bao_khong_dung_meo && (
                  <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-950 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <strong className="font-semibold">Khi nào KHÔNG được dùng mẹo: </strong>
                      <MathText text={diagnosis.canh_bao_khong_dung_meo} />
                    </div>
                  </div>
                )}
              </div>

              {/* Block 2: Gói 3 bài tập khắc phục lỗ hổng tăng dần */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Target className="w-5 h-5 text-sky-600 shrink-0" />
                    <h3 className="text-base font-bold text-slate-900">
                      {remedyPack?.tieu_de || 'Gói 3 bài tập khắc phục lỗ hổng tăng dần'}
                    </h3>
                  </div>
                  {loadingRemedy && (
                    <span className="text-xs text-slate-500 inline-flex items-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Đang tạo bài tập...
                    </span>
                  )}
                </div>

                {remedyPack && (
                  <div className="space-y-4">
                    {remedyPack.cau_hoi.map((q, idx) => {
                      const status = checkedAnswers[idx];
                      return (
                        <div
                          key={idx}
                          className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-sky-700">
                              {q.nhan_muc_do}
                            </span>
                            {status === true && (
                              <span className="text-xs font-semibold text-emerald-700">
                                ✓ Chính xác
                              </span>
                            )}
                            {status === false && (
                              <span className="text-xs font-semibold text-rose-700">
                                ✕ Chưa khớp, thử lại nhé
                              </span>
                            )}
                          </div>

                          <div className="text-sm text-slate-900">
                            <MathText text={q.de_bai} />
                          </div>

                          <div className="text-xs text-slate-500">
                            Gợi ý: <MathText text={q.goi_y_ngan} />
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <div className="flex items-center gap-2 flex-1 min-w-[180px]">
                              <input
                                type="text"
                                inputMode="decimal"
                                value={userAnswers[idx] || ''}
                                onChange={(e) =>
                                  setUserAnswers((prev) => ({ ...prev, [idx]: e.target.value }))
                                }
                                placeholder="Nhập đáp số (vd 2,5 hoặc 2.5)"
                                className="w-full min-h-[44px] px-3 bg-white border border-slate-200 rounded-xl text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-500"
                              />
                              {q.don_vi && (
                                <span className="text-xs font-medium text-slate-600 whitespace-nowrap">
                                  <MathText text={q.don_vi} />
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => handleCheckRemedyAnswer(idx, q.dap_so_chuan)}
                              className="min-h-[44px] px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0"
                            >
                              Kiểm tra
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setShowSolution((prev) => ({ ...prev, [idx]: !prev[idx] }))
                              }
                              className="min-h-[44px] px-3 py-2 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-medium rounded-xl transition-colors whitespace-nowrap shrink-0"
                            >
                              {showSolution[idx] ? 'Ẩn lời giải' : 'Xem hướng dẫn'}
                            </button>
                          </div>

                          {showSolution[idx] && (
                            <div className="p-3 bg-white border border-slate-200 rounded-xl text-xs text-slate-700 space-y-1">
                              <div className="font-semibold text-slate-900">
                                Đáp số chuẩn: <span className="font-mono">{q.dap_so_chuan}</span>{' '}
                                <MathText text={q.don_vi} />
                              </div>
                              <div>
                                <MathText text={q.loi_giai_chi_tiet} />
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
