export type GradeLevel = '10' | '11' | '12';

export type ErrorGroupKey =
  | 'LOAI_1_TOAN_DON_VI'
  | 'LOAI_2_DINH_LUAT_DAU'
  | 'LOAI_3_DO_THI_SAI_SO'
  | 'LOAI_4_MO_HINH_DIEU_KIEN';

export type ErrorStatus = 'Duyet' | 'Cho_duyet';

export interface PhysicsErrorItem {
  id: string;
  khoi: GradeLevel;
  chuong: string;
  nhom_loi: ErrorGroupKey;
  ten_loi: string;
  bieu_hien: string;
  goc_re: string;
  bai_va_3_phut: string;
  trang_thai: ErrorStatus;
  nguon?: 'mac_dinh' | 'giao_vien' | 'ai_de_xuat' | 'hoc_sinh';
  ngay_tao?: string;
}

export interface StudentReportItem {
  id: string;
  thoi_gian: string;
  ma_lop: string;
  ma_hs: string;
  khoi: GradeLevel;
  chuong: string;
  nhom_loi: ErrorGroupKey | 'KHONG_CO_LOI';
  ten_loi: string;
  ket_qua_lan_1: 'DUNG' | 'CON_SAI';
  ket_qua_lan_2?: 'DA_SUA_DUNG' | 'VAN_SAI' | 'CHUA_SUA';
  da_tu_sua: boolean;
}

export interface TranscribeResult {
  de_bai_tom_tat: string;
  dai_luong_cho_truoc: string[];
  yeu_cau_de_bai: string;
  bai_lam_phien_am: string;
  ghi_chu_doc_anh: string;
}

export interface AuditStepStatus {
  buoc: string;
  trang_thai: 'DUNG' | 'SAI' | 'LOI_KEO_THEO' | 'CHUA_LAM';
  nhan_xet: string;
}

export interface ProposedNewError {
  co_loi_moi: boolean;
  nhom_loi: ErrorGroupKey;
  ten_loi: string;
  bieu_hien: string;
  goc_re: string;
  bai_va_3_phut: string;
}

export interface DiagnosisResult {
  ket_luan: 'DUNG' | 'CON_SAI';
  diem_lam_dung: string[];
  buoc_dau_tien_bi_lech: string;
  dong_bi_lech_cu_the: string;
  co_loi_keo_theo: boolean;
  giai_thich_loi_keo_theo: string;
  nhom_loi: ErrorGroupKey | 'KHONG_CO_LOI';
  ten_lo_hong: string;
  goc_re_van_de: string;
  bai_va_3_phut: string;
  kiem_tra_4_buoc: AuditStepStatus[];
  giai_nhanh_va_meo: string;
  canh_bao_khong_dung_meo: string;
  de_xuat_loi_moi?: ProposedNewError;
}

export interface RemedyQuestion {
  muc_do: 1 | 2 | 3;
  nhan_muc_do: string;
  de_bai: string;
  goi_y_ngan: string;
  dap_so_chuan: string;
  don_vi: string;
  loi_giai_chi_tiet: string;
}

export interface RemedyPackResult {
  tieu_de: string;
  cau_hoi: RemedyQuestion[];
}
