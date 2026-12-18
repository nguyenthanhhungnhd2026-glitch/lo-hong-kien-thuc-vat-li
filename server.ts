import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import {
  DEFAULT_SEEDED_ERRORS,
  ERROR_GROUPS,
  PHYSICS_CURRICULUM,
} from './src/data/physicsCurriculum.ts';
import type {
  DiagnosisResult,
  ErrorGroupKey,
  GradeLevel,
  PhysicsErrorItem,
  RemedyPackResult,
  StudentReportItem,
  TranscribeResult,
} from './src/types.ts';

const PORT = Number(process.env.PORT) || 3000;
const MODEL_CHAIN = ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen'] as const;

interface StoreData {
  errors: PhysicsErrorItem[];
  reports: StudentReportItem[];
  gasUrl: string;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'physics_store.json');

// Server-only in-memory secrets & session tokens (never exposed to browser)
let serverBackupApiKey = '';
const teacherTokens = new Set<string>();

function loadStore(): StoreData {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<StoreData>;
      return {
        errors: Array.isArray(parsed.errors) && parsed.errors.length > 0 ? parsed.errors : [...DEFAULT_SEEDED_ERRORS],
        reports: Array.isArray(parsed.reports) ? parsed.reports : [],
        gasUrl: typeof parsed.gasUrl === 'string' ? parsed.gasUrl : (process.env.GAS_WEBAPP_URL || ''),
      };
    }
  } catch (err) {
    console.error('Failed to read local store, using defaults:', err);
  }
  const initial: StoreData = {
    errors: [...DEFAULT_SEEDED_ERRORS],
    reports: [],
    gasUrl: process.env.GAS_WEBAPP_URL || '',
  };
  saveStore(initial);
  return initial;
}

function saveStore(data: StoreData): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STORE_PATH, JSON.stringify(data, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist store:', err);
  }
}

let store: StoreData = loadStore();

function validateGasUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Định dạng URL Google Apps Script không hợp lệ.');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('URL Google Apps Script phải bắt đầu bằng https://');
  }
  const host = parsed.hostname.toLowerCase();
  if (host !== 'script.google.com' && host !== 'script.googleusercontent.com') {
    throw new Error('URL phải thuộc tên miền script.google.com');
  }
  if (host === 'script.google.com' && !parsed.pathname.startsWith('/macros/s/')) {
    throw new Error('URL Web App phải có dạng https://script.google.com/macros/s/.../exec');
  }
  return parsed.toString();
}

function safeCompareSecret(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function requireTeacherAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token || !teacherTokens.has(token)) {
    res.status(401).json({ error: 'Phiên giáo viên chưa được xác thực hoặc đã hết hạn.' });
    return;
  }
  next();
}

function getEffectiveApiKey(): string {
  const envKey = (process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim();
  if (envKey && envKey !== 'MY_GEMINI_API_KEY') return envKey;
  return serverBackupApiKey.trim();
}

function stripBase64Header(dataUrl: string): { mimeType: string; data: string } {
  const trimmed = (dataUrl || '').trim();
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(trimmed);
  if (match) {
    return { mimeType: match[1], data: match[2] };
  }
  return { mimeType: 'image/jpeg', data: trimmed };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractStatusCode(err: unknown): number {
  if (!err || typeof err !== 'object') return 500;
  const e = err as Record<string, unknown>;
  if (typeof e.status === 'number') return e.status;
  if (typeof e.statusCode === 'number') return e.statusCode;
  if (typeof e.code === 'number') return e.code;
  const msg = String(e.message || '');
  if (msg.includes('503') || msg.toLowerCase().includes('unavailable')) return 503;
  if (msg.includes('429') || msg.toLowerCase().includes('resource_exhausted') || msg.toLowerCase().includes('quota')) return 429;
  if (msg.includes('404') || msg.toLowerCase().includes('not_found')) return 404;
  if (msg.includes('400') || msg.toLowerCase().includes('invalid_argument')) return 400;
  if (msg.includes('401') || msg.includes('403')) return 403;
  return 500;
}

function cleanJsonText(raw: string): string {
  let text = (raw || '').trim();
  if (text.startsWith('```')) {
    text = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  }
  return text;
}

async function callGeminiJson<T>({
  systemInstruction,
  input,
  schema,
}: {
  systemInstruction: string;
  input: string | Array<{ type: 'text'; text: string } | { type: 'image'; mime_type: string; data: string }>;
  schema: Record<string, unknown>;
}): Promise<{ data: T; modelUsed: string }> {
  const apiKey = getEffectiveApiKey();
  if (!apiKey) {
    throw Object.assign(
      new Error('Chưa cấu hình GEMINI_API_KEY trên máy chủ. Giáo viên có thể nhập API Key dự phòng trong Tab Giáo viên hoặc cấu hình Secrets.'),
      { status: 400 }
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  let lastError: unknown = null;

  for (const model of MODEL_CHAIN) {
    const retryDelays = [2000, 4000];
    for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
      try {
        const interaction = await ai.interactions.create({
          model,
          input: input as Parameters<typeof ai.interactions.create>[0]['input'],
          system_instruction: systemInstruction,
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema,
          },
        });

        const rawText = cleanJsonText(interaction.output_text || '');
        if (!rawText) {
          throw new Error(`Mô hình ${model} trả về phản hồi rỗng.`);
        }
        const parsed = JSON.parse(rawText) as T;
        return { data: parsed, modelUsed: model };
      } catch (err) {
        lastError = err;
        const status = extractStatusCode(err);
        if ((status === 503 || status === 429) && attempt < retryDelays.length) {
          await sleep(retryDelays[attempt]);
          continue;
        }
        // On 404 (model alias unavailable) or exhausted retries for 503/429, fall back to next model
        if (status === 404 || status === 503 || status === 429) {
          break;
        }
        // On 400/403 non-model errors, also try next model if 400, or throw if key invalid
        if (status === 403) {
          throw err;
        }
        break;
      }
    }
  }

  throw lastError || new Error('Không thể kết nối tới dịch vụ AI.');
}

async function fetchGasGet(type: 'errors' | 'reports'): Promise<unknown[] | null> {
  if (!store.gasUrl) return null;
  try {
    const validUrl = validateGasUrl(store.gasUrl);
    const url = new URL(validUrl);
    url.searchParams.set('type', type);
    const resp = await fetch(url.toString(), {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) return null;
    const json = (await resp.json()) as unknown;
    if (Array.isArray(json)) return json;
    if (json && typeof json === 'object' && Array.isArray((json as { data?: unknown[] }).data)) {
      return (json as { data: unknown[] }).data;
    }
    return null;
  } catch (err) {
    console.warn(`Google Sheets GET (${type}) fallback to local:`, (err as Error).message);
    return null;
  }
}

async function pushGasPost(payload: Record<string, unknown>): Promise<boolean> {
  if (!store.gasUrl) return false;
  try {
    const validUrl = validateGasUrl(store.gasUrl);
    const resp = await fetch(validUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      redirect: 'follow',
      signal: AbortSignal.timeout(8000),
    });
    return resp.ok;
  } catch (err) {
    console.warn('Google Sheets POST failed (saved locally):', (err as Error).message);
    return false;
  }
}

function normalizeErrorItem(raw: Record<string, unknown>): PhysicsErrorItem | null {
  const ten_loi = String(raw.ten_loi || '').trim();
  if (!ten_loi) return null;
  const khoiRaw = String(raw.khoi || '12').trim();
  const khoi: GradeLevel = khoiRaw === '10' || khoiRaw === '11' || khoiRaw === '12' ? khoiRaw : '12';
  const nhomRaw = String(raw.nhom_loi || 'LOAI_1_TOAN_DON_VI').trim() as ErrorGroupKey;
  const validGroups: ErrorGroupKey[] = [
    'LOAI_1_TOAN_DON_VI',
    'LOAI_2_DINH_LUAT_DAU',
    'LOAI_3_DO_THI_SAI_SO',
    'LOAI_4_MO_HINH_DIEU_KIEN',
  ];
  const nhom_loi = validGroups.includes(nhomRaw) ? nhomRaw : 'LOAI_1_TOAN_DON_VI';
  const trangThaiRaw = String(raw.trang_thai || 'Duyet').trim();
  const trang_thai = trangThaiRaw === 'Cho_duyet' ? 'Cho_duyet' : 'Duyet';

  return {
    id: String(raw.id || `ERR-${Date.now()}-${Math.floor(Math.random() * 1000)}`),
    khoi,
    chuong: String(raw.chuong || PHYSICS_CURRICULUM[khoi].chapters[0]),
    nhom_loi,
    ten_loi,
    bieu_hien: String(raw.bieu_hien || ''),
    goc_re: String(raw.goc_re || ''),
    bai_va_3_phut: String(raw.bai_va_3_phut || ''),
    trang_thai,
    nguon: (raw.nguon as PhysicsErrorItem['nguon']) || 'giao_vien',
    ngay_tao: String(raw.ngay_tao || new Date().toISOString().slice(0, 10)),
  };
}

function buildApprovedErrorsContext(khoi: GradeLevel, chuong: string): string {
  const approved = store.errors.filter((e) => e.trang_thai === 'Duyet');
  const relevant = approved.filter((e) => e.khoi === khoi && e.chuong === chuong);
  const others = approved.filter((e) => e.khoi === khoi && e.chuong !== chuong).slice(0, 6);
  const combined = [...relevant, ...others];
  if (combined.length === 0) return 'Chưa có lỗi mẫu riêng cho chương này.';
  return combined
    .map(
      (e, idx) =>
        `${idx + 1}. [${e.id}] (${e.nhom_loi}) ${e.ten_loi} | Biểu hiện: ${e.bieu_hien} | Gốc rễ: ${e.goc_re}`
    )
    .join('\n');
}

const LATEX_SYSTEM_RULE = `
QUY TẮC ĐỊNH DẠNG TOÁN/VẬT LÍ BẮT BUỘC:
- Mọi công thức, ký hiệu vector, đơn vị có chỉ số mũ hoặc biểu thức Vật lí đặt trong $...$ (inline) hoặc $$...$$ (block).
- TRONG CHUỖI JSON, MỌI DẤU GẠCH CHÉO NGƯỢC (backslash) CỦA LATEX BẮT BUỘC PHẢI ESCAPE KÉP: ví dụ \\\\frac{1}{2}mv^2, \\\\vec{F}, \\\\Delta\\\\Phi, \\\\text{m/s}^2, ^\\\\circ\\\\text{C}, \\\\times, \\\\alpha, \\\\sin, \\\\cos. Tuyệt đối không viết \\frac hay \\text đơn lẻ vì JSON.parse sẽ biến \\f, \\t thành ký tự điều khiển.
- Dùng dấu phẩy cho số thập phân tiếng Việt khi trình bày tự nhiên (ví dụ $9{,}8\\text{ m/s}^2$).
`;

const TRANSCRIBE_SCHEMA = {
  type: 'object',
  properties: {
    de_bai_tom_tat: {
      type: 'string',
      description: 'Đề bài trích xuất đầy đủ, rõ ràng các dữ kiện và câu hỏi.',
    },
    dai_luong_cho_truoc: {
      type: 'array',
      items: { type: 'string' },
      description: 'Danh sách các đại lượng và đơn vị gốc cho trong đề bài (kèm LaTeX).',
    },
    yeu_cau_de_bai: {
      type: 'string',
      description: 'Đại lượng hoặc kết luận đề bài yêu cầu tìm.',
    },
    bai_lam_phien_am: {
      type: 'string',
      description: 'Phiên âm nguyên văn từng dòng bài làm viết tay của học sinh (bỏ qua phần gạch bỏ, ghi [khó đọc] nếu mờ).',
    },
    ghi_chu_doc_anh: {
      type: 'string',
      description: 'Ghi chú ngắn gọn nếu có chỗ chữ viết tay bị mờ, nghiêng hoặc cần học sinh kiểm tra lại số liệu.',
    },
  },
  required: ['de_bai_tom_tat', 'dai_luong_cho_truoc', 'yeu_cau_de_bai', 'bai_lam_phien_am', 'ghi_chu_doc_anh'],
};

const DIAGNOSIS_SCHEMA = {
  type: 'object',
  properties: {
    ket_luan: {
      type: 'string',
      enum: ['DUNG', 'CON_SAI'],
      description: 'DUNG nếu bài làm hoàn toàn đúng cả phương pháp, đổi đơn vị và đáp số cuối; CON_SAI nếu có bất kỳ sai sót hoặc chưa xong.',
    },
    diem_lam_dung: {
      type: 'array',
      items: { type: 'string' },
      description: 'Các bước học sinh đã làm đúng (bao gồm cả phần công thức/biến đổi đúng nhờ xét lỗi kéo theo).',
    },
    buoc_dau_tien_bi_lech: {
      type: 'string',
      description: 'Tên bước đầu tiên bị sai trong quy trình 4 bước Vật lí, hoặc "Không có" nếu đúng hoàn toàn.',
    },
    dong_bi_lech_cu_the: {
      type: 'string',
      description: 'Trích chính xác dòng viết của học sinh bị lệch và giải thích ngắn vì sao sai (KHÔNG tiết lộ đáp số cuối nếu CON_SAI).',
    },
    co_loi_keo_theo: {
      type: 'boolean',
      description: 'true nếu học sinh sai số liệu/đơn vị ở bước đầu nhưng các bước sau áp dụng đúng công thức trên số sai đó.',
    },
    giai_thich_loi_keo_theo: {
      type: 'string',
      description: 'Ghi nhận công thức/phương pháp đúng ở các bước sau nếu có lỗi kéo theo.',
    },
    nhom_loi: {
      type: 'string',
      enum: [
        'LOAI_1_TOAN_DON_VI',
        'LOAI_2_DINH_LUAT_DAU',
        'LOAI_3_DO_THI_SAI_SO',
        'LOAI_4_MO_HINH_DIEU_KIEN',
        'KHONG_CO_LOI',
      ],
    },
    ten_lo_hong: { type: 'string' },
    goc_re_van_de: { type: 'string' },
    bai_va_3_phut: { type: 'string' },
    kiem_tra_4_buoc: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          buoc: { type: 'string' },
          trang_thai: {
            type: 'string',
            enum: ['DUNG', 'SAI', 'LOI_KEO_THEO', 'CHUA_LAM'],
          },
          nhan_xet: { type: 'string' },
        },
        required: ['buoc', 'trang_thai', 'nhan_xet'],
      },
    },
    giai_nhanh_va_meo: {
      type: 'string',
      description: 'Cách giải nhanh & mẹo kiểm tra Vật lí. Chỉ cung cấp đầy đủ khi ket_luan là DUNG; nếu CON_SAI để chuỗi rỗng.',
    },
    canh_bao_khong_dung_meo: {
      type: 'string',
      description: 'Cảnh báo điều kiện không được dùng mẹo giải nhanh. Nếu CON_SAI để chuỗi rỗng.',
    },
    de_xuat_loi_moi: {
      type: 'object',
      properties: {
        co_loi_moi: { type: 'boolean' },
        nhom_loi: {
          type: 'string',
          enum: [
            'LOAI_1_TOAN_DON_VI',
            'LOAI_2_DINH_LUAT_DAU',
            'LOAI_3_DO_THI_SAI_SO',
            'LOAI_4_MO_HINH_DIEU_KIEN',
          ],
        },
        ten_loi: { type: 'string' },
        bieu_hien: { type: 'string' },
        goc_re: { type: 'string' },
        bai_va_3_phut: { type: 'string' },
      },
      required: ['co_loi_moi', 'nhom_loi', 'ten_loi', 'bieu_hien', 'goc_re', 'bai_va_3_phut'],
    },
  },
  required: [
    'ket_luan',
    'diem_lam_dung',
    'buoc_dau_tien_bi_lech',
    'dong_bi_lech_cu_the',
    'co_loi_keo_theo',
    'giai_thich_loi_keo_theo',
    'nhom_loi',
    'ten_lo_hong',
    'goc_re_van_de',
    'bai_va_3_phut',
    'kiem_tra_4_buoc',
    'giai_nhanh_va_meo',
    'canh_bao_khong_dung_meo',
    'de_xuat_loi_moi',
  ],
};

const REMEDY_PACK_SCHEMA = {
  type: 'object',
  properties: {
    tieu_de: { type: 'string' },
    cau_hoi: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          muc_do: { type: 'integer' },
          nhan_muc_do: { type: 'string' },
          de_bai: { type: 'string' },
          goi_y_ngan: { type: 'string' },
          dap_so_chuan: {
            type: 'string',
            description: 'Chỉ ghi giá trị số thuần túy (ví dụ "15" hoặc "2.5" hoặc "-0.4") để hệ thống chấm tự động.',
          },
          don_vi: { type: 'string' },
          loi_giai_chi_tiet: { type: 'string' },
        },
        required: ['muc_do', 'nhan_muc_do', 'de_bai', 'goi_y_ngan', 'dap_so_chuan', 'don_vi', 'loi_giai_chi_tiet'],
      },
    },
  },
  required: ['tieu_de', 'cau_hoi'],
};

const SUGGEST_ERRORS_SCHEMA = {
  type: 'object',
  properties: {
    errors: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          nhom_loi: {
            type: 'string',
            enum: [
              'LOAI_1_TOAN_DON_VI',
              'LOAI_2_DINH_LUAT_DAU',
              'LOAI_3_DO_THI_SAI_SO',
              'LOAI_4_MO_HINH_DIEU_KIEN',
            ],
          },
          ten_loi: { type: 'string' },
          bieu_hien: { type: 'string' },
          goc_re: { type: 'string' },
          bai_va_3_phut: { type: 'string' },
        },
        required: ['nhom_loi', 'ten_loi', 'bieu_hien', 'goc_re', 'bai_va_3_phut'],
      },
    },
  },
  required: ['errors'],
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16mb' }));

  // 1. Auth for Teacher Tab (PIN verified server-side, returns Bearer token)
  app.post('/api/teacher/auth', (req, res) => {
    const { pin } = req.body as { pin?: string };
    const expectedPin = process.env.TEACHER_PIN || 'GV2026';
    if (!pin || !safeCompareSecret(String(pin).trim(), expectedPin)) {
      res.status(401).json({ error: 'Mã PIN không đúng. Vui lòng kiểm tra lại.' });
      return;
    }
    const token = crypto.randomBytes(32).toString('hex');
    teacherTokens.add(token);
    res.json({ token });
  });

  // 2. Teacher Settings (Google Apps Script URL & Backup API Key status)
  app.get('/api/teacher/settings', requireTeacherAuth, (_req, res) => {
    const envKey = (process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim();
    const hasEnvKey = Boolean(envKey && envKey !== 'MY_GEMINI_API_KEY');
    res.json({
      gasUrl: store.gasUrl,
      hasSystemKey: hasEnvKey,
      hasBackupKey: Boolean(serverBackupApiKey),
    });
  });

  app.post('/api/teacher/settings', requireTeacherAuth, (req, res) => {
    try {
      const { gasUrl, backupApiKey, clearBackupKey } = req.body as {
        gasUrl?: string;
        backupApiKey?: string;
        clearBackupKey?: boolean;
      };

      if (typeof gasUrl === 'string') {
        store.gasUrl = validateGasUrl(gasUrl);
        saveStore(store);
      }
      if (clearBackupKey) {
        serverBackupApiKey = '';
      } else if (typeof backupApiKey === 'string' && backupApiKey.trim()) {
        serverBackupApiKey = backupApiKey.trim();
      }

      const envKey = (process.env.GEMINI_API_KEY || process.env.API_KEY || '').trim();
      const hasEnvKey = Boolean(envKey && envKey !== 'MY_GEMINI_API_KEY');
      res.json({
        ok: true,
        gasUrl: store.gasUrl,
        hasSystemKey: hasEnvKey,
        hasBackupKey: Boolean(serverBackupApiKey),
      });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // 3. Error Bank (Kho_Lo_Sai) - GET & POST
  app.get('/api/error-bank', async (req, res) => {
    const refresh = req.query.refresh === '1';
    let syncedFromSheet = false;

    if (store.gasUrl && (refresh || store.errors.length === 0)) {
      const remote = await fetchGasGet('errors');
      if (remote && remote.length > 0) {
        const normalized = remote
          .map((item) => normalizeErrorItem(item as Record<string, unknown>))
          .filter((item): item is PhysicsErrorItem => item !== null);
        if (normalized.length > 0) {
          store.errors = normalized;
          saveStore(store);
          syncedFromSheet = true;
        }
      }
    }

    res.json({
      errors: store.errors,
      syncedFromSheet,
      hasGasUrl: Boolean(store.gasUrl),
    });
  });

  app.post('/api/error-bank', async (req, res) => {
    const body = req.body as Record<string, unknown>;
    const action = String(body.action || 'add_error');

    // Approve / Delete / Direct-Approved Add require Teacher auth
    const needsTeacher =
      action === 'approve_error' ||
      action === 'delete_error' ||
      (action === 'add_error' && body.trang_thai === 'Duyet');

    if (needsTeacher) {
      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!token || !teacherTokens.has(token)) {
        res.status(401).json({ error: 'Thao tác này yêu cầu quyền Giáo viên.' });
        return;
      }
    }

    if (action === 'approve_error') {
      const id = String(body.id || '');
      const target = store.errors.find((e) => e.id === id);
      if (!target) {
        res.status(404).json({ error: 'Không tìm thấy lỗi cần duyệt.' });
        return;
      }
      target.trang_thai = 'Duyet';
      saveStore(store);
      const synced = await pushGasPost({ action: 'approve_error', id });
      res.json({ ok: true, errorItem: target, synced });
      return;
    }

    if (action === 'delete_error') {
      const id = String(body.id || '');
      store.errors = store.errors.filter((e) => e.id !== id);
      saveStore(store);
      const synced = await pushGasPost({ action: 'delete_error', id });
      res.json({ ok: true, synced });
      return;
    }

    // add_error (default)
    const item = normalizeErrorItem({
      ...body,
      id: body.id || `ERR-${Date.now().toString(36).toUpperCase()}`,
      trang_thai: needsTeacher && body.trang_thai === 'Duyet' ? 'Duyet' : 'Cho_duyet',
    });

    if (!item) {
      res.status(400).json({ error: 'Thiếu tên lỗi sai.' });
      return;
    }

    store.errors.unshift(item);
    saveStore(store);
    const synced = await pushGasPost({ action: 'add_error', ...item });
    res.json({ ok: true, errorItem: item, synced });
  });

  // 4. Reports (Nhat_Ky_HS) - GET & POST
  app.get('/api/reports', async (req, res) => {
    const refresh = req.query.refresh === '1';
    let syncedFromSheet = false;

    if (store.gasUrl && refresh) {
      const remote = await fetchGasGet('reports');
      if (remote) {
        store.reports = remote as StudentReportItem[];
        saveStore(store);
        syncedFromSheet = true;
      }
    }

    res.json({
      reports: store.reports,
      syncedFromSheet,
      hasGasUrl: Boolean(store.gasUrl),
    });
  });

  app.post('/api/reports', async (req, res) => {
    const body = req.body as Partial<StudentReportItem>;
    const report: StudentReportItem = {
      id: body.id || `REP-${Date.now().toString(36).toUpperCase()}`,
      thoi_gian: body.thoi_gian || new Date().toISOString(),
      ma_lop: String(body.ma_lop || 'Khác').trim().slice(0, 20),
      ma_hs: String(body.ma_hs || 'HS00').trim().slice(0, 20),
      khoi: (body.khoi === '10' || body.khoi === '11' || body.khoi === '12' ? body.khoi : '12'),
      chuong: String(body.chuong || ''),
      nhom_loi: body.nhom_loi || 'KHONG_CO_LOI',
      ten_loi: String(body.ten_loi || 'Không có lỗi'),
      ket_qua_lan_1: body.ket_qua_lan_1 === 'DUNG' ? 'DUNG' : 'CON_SAI',
      ket_qua_lan_2: body.ket_qua_lan_2,
      da_tu_sua: Boolean(body.da_tu_sua),
    };

    const existingIdx = store.reports.findIndex((r) => r.id === report.id);
    if (existingIdx >= 0) {
      store.reports[existingIdx] = report;
    } else {
      store.reports.unshift(report);
    }
    saveStore(store);
    const synced = await pushGasPost({ action: 'add_report', ...report });
    res.json({ ok: true, report, synced });
  });

  // 5. /api/analyze - Handles Step 1 (transcribe) AND Step 2 (diagnose)
  app.post('/api/analyze', async (req, res) => {
    try {
      const {
        mode = 'diagnose',
        khoi = '12',
        chuong = 'Chương I: Vật lí nhiệt',
        ma_lop = '',
        ma_hs = '',
        problemImage,
        workImage,
        de_bai_da_xac_nhan,
        bai_lam_da_xac_nhan,
      } = req.body as {
        mode?: 'transcribe' | 'diagnose';
        khoi?: GradeLevel;
        chuong?: string;
        ma_lop?: string;
        ma_hs?: string;
        problemImage?: string;
        workImage?: string;
        de_bai_da_xac_nhan?: string;
        bai_lam_da_xac_nhan?: string;
      };

      if (mode === 'transcribe') {
        if (!problemImage || !workImage) {
          res.status(400).json({ error: 'Vui lòng tải đủ Ảnh 1 (Đề bài) và Ảnh 2 (Bài làm).' });
          return;
        }
        const img1 = stripBase64Header(problemImage);
        const img2 = stripBase64Header(workImage);

        const sysPrompt = `Bạn là trợ lý OCR chuyên sâu Vật lí THPT Việt Nam (SGK Kết nối tri thức - Khối ${khoi}, ${chuong}).
Nhiệm vụ:
1. Đọc Ảnh 1 (Đề bài Vật lí) -> tóm tắt chính xác số liệu, đơn vị gốc và yêu cầu của đề.
2. Đọc Ảnh 2 (Bài làm viết tay của học sinh) -> phiên âm trung thực TỪNG DÒNG bài làm.
   - Bỏ qua các chữ/dòng bị gạch bỏ (không đưa vào phiên âm, hoặc chỉ bỏ qua tự nhiên).
   - Nếu chữ/số nào quá mờ không chắc chắn, ghi rõ [khó đọc] ngay vị trí đó và nhắc trong ghi_chu_doc_anh.
   - Giữ nguyên công thức, dấu âm/dương, đơn vị mà học sinh viết (kể cả khi học sinh viết sai, KHÔNG tự ý sửa hộ!).
${LATEX_SYSTEM_RULE}`;

        const result = await callGeminiJson<TranscribeResult>({
          systemInstruction: sysPrompt,
          input: [
            { type: 'text', text: 'Ảnh 1: Đề bài Vật lí. Hãy đọc đề bài từ ảnh này.' },
            { type: 'image', mime_type: img1.mimeType, data: img1.data },
            { type: 'text', text: 'Ảnh 2: Bài làm viết tay của học sinh. Hãy phiên âm nguyên văn từng dòng bài làm.' },
            { type: 'image', mime_type: img2.mimeType, data: img2.data },
          ],
          schema: TRANSCRIBE_SCHEMA,
        });

        res.json({ ...result.data, modelUsed: result.modelUsed });
        return;
      }

      // Mode = 'diagnose' (Step 2)
      const problemText = (de_bai_da_xac_nhan || '').trim();
      const workText = (bai_lam_da_xac_nhan || '').trim();

      if (!problemText || !workText) {
        res.status(400).json({ error: 'Thiếu nội dung đề bài hoặc phiên âm bài làm để kiểm tra.' });
        return;
      }

      const errorBankContext = buildApprovedErrorsContext(khoi, chuong);
      const inputBlocks: Array<{ type: 'text'; text: string } | { type: 'image'; mime_type: string; data: string }> = [
        {
          type: 'text',
          text: `Khối ${khoi} - ${chuong}.
ĐỀ BÀI ĐÃ XÁC NHẬN:
${problemText}

BÀI LÀM HỌC SINH ĐÃ XÁC NHẬN:
${workText}`,
        },
      ];

      if (problemImage) {
        const img1 = stripBase64Header(problemImage);
        inputBlocks.push({ type: 'image', mime_type: img1.mimeType, data: img1.data });
      }
      if (workImage) {
        const img2 = stripBase64Header(workImage);
        inputBlocks.push({ type: 'image', mime_type: img2.mimeType, data: img2.data });
      }

      const sysPrompt = `Bạn là giáo viên Vật lí THPT giàu kinh nghiệm (chương trình Kết nối tri thức 10-11-12).
Hãy chấm và chẩn đoán lỗ hổng bài làm của học sinh theo quy trình 4 bước chuẩn Vật lí:
- Bước 1: Đổi đơn vị SI & Tóm tắt
- Bước 2: Chọn công thức / hệ quy chiếu & Quy tắc dấu
- Bước 3: Biến đổi & Thay số
- Bước 4: Đáp số & Đơn vị

NGUYÊN TẮC BẮT BUỘC:
1. Tìm BƯỚC ĐẦU TIÊN BỊ LỆCH.
2. Kiểm tra LỖI KÉO THEO (follow-through): Ví dụ học sinh quên đổi °C sang K hoặc km/h sang m/s ở Bước 1, nhưng Bước 2–3 áp dụng đúng công thức $p_1/T_1 = p_2/T_2$ trên số sai đó -> BẮT BUỘC ghi nhận điểm đúng phần công thức cho học sinh trong diem_lam_dung và đặt co_loi_keo_theo = true!
3. CHỐNG CHÉP BÀI: Nếu ket_luan === "CON_SAI", TUYỆT ĐỐI KHÔNG đưa đáp số cuối cùng của bài toán trong bất kỳ trường nào; để giải_nhanh_va_meo và canh_bao_khong_dung_meo là chuỗi rỗng "". Chỉ mở khóa giải nhanh khi ket_luan === "DUNG".
4. Phân loại lỗi vào 1 trong 4 nhóm chuẩn:
   - LOAI_1_TOAN_DON_VI: ${ERROR_GROUPS.LOAI_1_TOAN_DON_VI.description}
   - LOAI_2_DINH_LUAT_DAU: ${ERROR_GROUPS.LOAI_2_DINH_LUAT_DAU.description}
   - LOAI_3_DO_THI_SAI_SO: ${ERROR_GROUPS.LOAI_3_DO_THI_SAI_SO.description}
   - LOAI_4_MO_HINH_DIEU_KIEN: ${ERROR_GROUPS.LOAI_4_MO_HINH_DIEU_KIEN.description}
5. Đối chiếu Kho lỗi sai đã duyệt dưới đây. Nếu ket_luan === "CON_SAI" và phát hiện kiểu sai MỚI chưa có trong danh sách, đặt de_xuat_loi_moi.co_loi_moi = true và điền đầy đủ. Ngược lại đặt co_loi_moi = false.
KHO LỖI ĐÃ DUYỆT:
${errorBankContext}
${LATEX_SYSTEM_RULE}`;

      const result = await callGeminiJson<DiagnosisResult>({
        systemInstruction: sysPrompt,
        input: inputBlocks,
        schema: DIAGNOSIS_SCHEMA,
      });

      const diagnosis = result.data;

      // Auto-propose new error to Kho_Lo_Sai with Cho_duyet if AI spotted a new pattern
      if (
        diagnosis.ket_luan === 'CON_SAI' &&
        diagnosis.de_xuat_loi_moi?.co_loi_moi &&
        diagnosis.de_xuat_loi_moi.ten_loi
      ) {
        const duplicate = store.errors.some(
          (e) => e.ten_loi.toLowerCase() === diagnosis.de_xuat_loi_moi!.ten_loi.toLowerCase()
        );
        if (!duplicate) {
          const newErr: PhysicsErrorItem = {
            id: `AI-${Date.now().toString(36).toUpperCase()}`,
            khoi,
            chuong,
            nhom_loi: diagnosis.de_xuat_loi_moi.nhom_loi,
            ten_loi: diagnosis.de_xuat_loi_moi.ten_loi,
            bieu_hien: diagnosis.de_xuat_loi_moi.bieu_hien,
            goc_re: diagnosis.de_xuat_loi_moi.goc_re,
            bai_va_3_phut: diagnosis.de_xuat_loi_moi.bai_va_3_phut,
            trang_thai: 'Cho_duyet',
            nguon: 'ai_de_xuat',
            ngay_tao: new Date().toISOString().slice(0, 10),
          };
          store.errors.unshift(newErr);
          saveStore(store);
          void pushGasPost({ action: 'add_error', ...newErr });
        }
      }

      // Auto-log anonymized report to Nhat_Ky_HS
      const reportId = `REP-${Date.now().toString(36).toUpperCase()}`;
      const report: StudentReportItem = {
        id: reportId,
        thoi_gian: new Date().toISOString(),
        ma_lop: (ma_lop || 'Chưa ghi').trim(),
        ma_hs: (ma_hs || 'Ẩn danh').trim(),
        khoi,
        chuong,
        nhom_loi: diagnosis.ket_luan === 'DUNG' ? 'KHONG_CO_LOI' : diagnosis.nhom_loi,
        ten_loi: diagnosis.ket_luan === 'DUNG' ? 'Làm đúng từ đầu' : diagnosis.ten_lo_hong,
        ket_qua_lan_1: diagnosis.ket_luan,
        ket_qua_lan_2: diagnosis.ket_luan === 'DUNG' ? undefined : 'CHUA_SUA',
        da_tu_sua: false,
      };
      store.reports.unshift(report);
      saveStore(store);
      void pushGasPost({ action: 'add_report', ...report });

      res.json({ ...diagnosis, reportId, modelUsed: result.modelUsed });
    } catch (err) {
      const status = extractStatusCode(err);
      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: (err as Error).message || 'Lỗi khi phân tích bài làm.',
      });
    }
  });

  // 6. /api/recheck - Step 4 Lần 2: Chụp lại bài đã tự sửa
  app.post('/api/recheck', async (req, res) => {
    try {
      const {
        khoi = '12',
        chuong = 'Chương I: Vật lí nhiệt',
        de_bai_da_xac_nhan = '',
        loi_truoc_do = '',
        recheckImage,
        reportId,
      } = req.body as {
        khoi?: GradeLevel;
        chuong?: string;
        de_bai_da_xac_nhan?: string;
        loi_truoc_do?: string;
        recheckImage?: string;
        reportId?: string;
      };

      if (!recheckImage) {
        res.status(400).json({ error: 'Vui lòng tải ảnh bài làm đã tự sửa (Lần 2).' });
        return;
      }

      const img = stripBase64Header(recheckImage);
      const sysPrompt = `Bạn là giáo viên Vật lí THPT (KNTT - Khối ${khoi}, ${chuong}).
Học sinh vừa tự sửa bài làm sau khi mắc lỗi: "${loi_truoc_do}".
Hãy đọc ảnh bài làm MỚI (Lần 2) và kiểm tra lại toàn bộ 4 bước Vật lí (Đổi đơn vị SI -> Công thức & dấu -> Biến đổi/thay số -> Đáp số & đơn vị).
- Nếu học sinh đã sửa đúng và ra đáp số đúng: đặt ket_luan = "DUNG", mở khóa giai_nhanh_va_meo và canh_bao_khong_dung_meo.
- Nếu vẫn còn sai: đặt ket_luan = "CON_SAI", KHÔNG tiết lộ đáp số cuối, chỉ rõ dòng mới bị lệch và gợi ý sửa tiếp.
${LATEX_SYSTEM_RULE}`;

      const result = await callGeminiJson<DiagnosisResult>({
        systemInstruction: sysPrompt,
        input: [
          { type: 'text', text: `ĐỀ BÀI:\n${de_bai_da_xac_nhan}\n\nHãy chấm bài tự sửa Lần 2 trong ảnh dưới đây.` },
          { type: 'image', mime_type: img.mimeType, data: img.data },
        ],
        schema: DIAGNOSIS_SCHEMA,
      });

      const diagnosis = result.data;

      if (reportId) {
        const rep = store.reports.find((r) => r.id === reportId);
        if (rep) {
          rep.ket_qua_lan_2 = diagnosis.ket_luan === 'DUNG' ? 'DA_SUA_DUNG' : 'VAN_SAI';
          rep.da_tu_sua = diagnosis.ket_luan === 'DUNG';
          saveStore(store);
          void pushGasPost({ action: 'add_report', ...rep });
        }
      }

      res.json({ ...diagnosis, modelUsed: result.modelUsed });
    } catch (err) {
      const status = extractStatusCode(err);
      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: (err as Error).message || 'Lỗi khi kiểm tra bài tự sửa Lần 2.',
      });
    }
  });

  // 7. /api/remedy-pack - Gói 3 bài tập khắc phục lỗ hổng tăng dần
  app.post('/api/remedy-pack', async (req, res) => {
    try {
      const {
        khoi = '12',
        chuong = 'Chương I: Vật lí nhiệt',
        nhom_loi = 'LOAI_1_TOAN_DON_VI',
        ten_lo_hong = '',
      } = req.body as {
        khoi?: GradeLevel;
        chuong?: string;
        nhom_loi?: ErrorGroupKey | 'KHONG_CO_LOI';
        ten_lo_hong?: string;
      };

      const sysPrompt = `Bạn là giáo viên Vật lí THPT (SGK Kết nối tri thức - Khối ${khoi}, ${chuong}).
Hãy tạo ĐÚNG 3 câu hỏi trắc nghiệm trả lời ngắn (đáp số là MỘT CON SỐ cụ thể) theo độ khó tăng dần để học sinh khắc phục triệt để lỗ hổng (${nhom_loi}: ${ten_lo_hong || 'luyện tập chuẩn chương'}):
- Câu 1 (muc_do: 1, nhan_muc_do: "Câu 1 · Vá đơn vị & Toán nền"): Tập trung đổi đơn vị SI hoặc kỹ năng nền cơ bản.
- Câu 2 (muc_do: 2, nhan_muc_do: "Câu 2 · Chuẩn SGK tránh bẫy"): Bài toán chuẩn SGK Kết nối tri thức có chứa bẫy thường gặp của chương.
- Câu 3 (muc_do: 3, nhan_muc_do: "Câu 3 · Luyện tốc độ giải nhanh"): Bài toán vận dụng giải nhanh trong 30–60 giây.
QUAN TRỌNG: Trường dap_so_chuan CHỈ chứa số thuần túy (ví dụ "15", "2.5", "-0.4"), KHÔNG chứa chữ hay đơn vị (đơn vị ghi ở trường don_vi).
${LATEX_SYSTEM_RULE}`;

      const result = await callGeminiJson<RemedyPackResult>({
        systemInstruction: sysPrompt,
        input: `Tạo gói 3 bài tập khắc phục lỗ hổng cho Khối ${khoi} - ${chuong}, trọng tâm lỗi: ${ten_lo_hong || chuong}.`,
        schema: REMEDY_PACK_SCHEMA,
      });

      res.json({ ...result.data, modelUsed: result.modelUsed });
    } catch (err) {
      const status = extractStatusCode(err);
      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: (err as Error).message || 'Không tạo được gói bài tập khắc phục.',
      });
    }
  });

  // 8. /api/suggest-errors - Teacher AI suggestion of 5 classic errors for selected chapter
  app.post('/api/suggest-errors', requireTeacherAuth, async (req, res) => {
    try {
      const { khoi = '12', chuong = 'Chương I: Vật lí nhiệt' } = req.body as {
        khoi?: GradeLevel;
        chuong?: string;
      };

      const sysPrompt = `Bạn là chuyên gia sư phạm Vật lí THPT (bộ sách Kết nối tri thức).
Hãy gợi ý ĐÚNG 5 lỗi sai kinh điển mà học sinh lớp ${khoi} thường xuyên mắc phải ở ${chuong}.
Phân bố đa dạng vào 4 nhóm lỗi (LOAI_1_TOAN_DON_VI, LOAI_2_DINH_LUAT_DAU, LOAI_3_DO_THI_SAI_SO, LOAI_4_MO_HINH_DIEU_KIEN).
Mỗi lỗi cần nêu rõ: ten_loi, bieu_hien (ví dụ cụ thể học sinh viết sai), goc_re (nguyên nhân bản chất), và bai_va_3_phut (mẹo khắc phục trong 3 phút).
${LATEX_SYSTEM_RULE}`;

      const result = await callGeminiJson<{
        errors: Array<{
          nhom_loi: ErrorGroupKey;
          ten_loi: string;
          bieu_hien: string;
          goc_re: string;
          bai_va_3_phut: string;
        }>;
      }>({
        systemInstruction: sysPrompt,
        input: `Gợi ý 5 lỗi kinh điển cho Vật lí ${khoi} - ${chuong} (KNTT).`,
        schema: SUGGEST_ERRORS_SCHEMA,
      });

      const items: PhysicsErrorItem[] = result.data.errors.map((e, i) => ({
        id: `SUG-${Date.now().toString(36).toUpperCase()}-${i}`,
        khoi,
        chuong,
        nhom_loi: e.nhom_loi,
        ten_loi: e.ten_loi,
        bieu_hien: e.bieu_hien,
        goc_re: e.goc_re,
        bai_va_3_phut: e.bai_va_3_phut,
        trang_thai: 'Cho_duyet',
        nguon: 'ai_de_xuat',
        ngay_tao: new Date().toISOString().slice(0, 10),
      }));

      store.errors.unshift(...items);
      saveStore(store);
      for (const item of items) {
        void pushGasPost({ action: 'add_error', ...item });
      }

      res.json({ ok: true, added: items, modelUsed: result.modelUsed });
    } catch (err) {
      const status = extractStatusCode(err);
      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: (err as Error).message || 'Không gợi ý được lỗi kinh điển.',
      });
    }
  });

  // Vite dev middleware vs static production serve
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
