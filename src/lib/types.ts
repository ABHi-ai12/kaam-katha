export type InvoiceStatus = "unpaid" | "partial" | "paid" | "disputed";

export interface AttachmentDto {
  id: string;
  fileUrl: string;
  caption: string | null;
  uploadedAt: string;
}

export interface EmployerDto {
  id: string;
  workerId: string;
  name: string;
  phone: string | null;
  defaultSite: string | null;
}

export interface WorkerDto {
  id: string;
  fullName: string;
  phone: string | null;
  primaryTrade: string;
  city: string | null;
  upiId: string | null;
  publicSlug: string;
  publicEnabled: boolean;
  createdAt: string;
  workLogCount?: number;
  invoiceCount?: number;
}

export interface WorkLogDto {
  id: string;
  workerId: string;
  employerId: string | null;
  employerName: string | null;
  invoiceId: string | null;
  invoiceNumber: string | null;
  invoiceStatus: InvoiceStatus | null;
  workDate: string;
  taskSummary: string;
  skills: string[];
  hoursWorked: number;
  location: string | null;
  wageAgreed: number;
  amountReceived: number;
  advanceAmount: number;
  materialCost: number;
  materialsNote: string | null;
  deductMaterial: boolean;
  pendingAmount: number;
  rawTranscript: string;
  recordedAt: string;
  attachments: AttachmentDto[];
}

export interface InvoiceWorkLogLineDto {
  id: string;
  workDate: string;
  taskSummary: string;
  hoursWorked: number;
  wageAgreed: number;
  amountReceived: number;
  advanceAmount: number;
  materialCost: number;
  deductMaterial: boolean;
  pendingAmount: number;
}

export interface InvoiceDto {
  id: string;
  workerId: string;
  employerId: string;
  employerName: string;
  employerPhone: string | null;
  employerDefaultSite: string | null;
  invoiceNumber: string;
  totalAmount: number;
  paidAmount: number;
  balanceDue: number;
  status: InvoiceStatus;
  reminderText: string | null;
  disputeNote: string | null;
  waMeUrl: string;
  issuedAt: string;
  updatedAt: string;
  workLogs: InvoiceWorkLogLineDto[];
  attachments: AttachmentDto[];
}

export interface SkillStatDto {
  name: string;
  count: number;
}

export interface PassportKpisDto {
  totalDaysWorked: number;
  totalRecords: number;
  totalAgreed: number;
  totalReceived: number;
  totalAdvances: number;
  totalPending: number;
  totalMaterialCost: number;
}

export interface PassportSummaryDto {
  worker: WorkerDto;
  kpis: PassportKpisDto;
  skills: SkillStatDto[];
  employers: EmployerDto[];
  records: WorkLogDto[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface PublicWorkLogDto {
  workDate: string;
  employerName: string | null;
  taskSummary: string;
  skills: string[];
  hoursWorked: number;
  location: string | null;
  wageAgreed: number;
  amountReceived: number;
  advanceAmount: number;
  materialCost: number;
  materialsNote: string | null;
  deductMaterial: boolean;
  pendingAmount: number;
  recordedAt: string;
  attachmentUrls: string[];
  selfReported: true;
}

export interface PublicPassportDto {
  fullName: string;
  primaryTrade: string;
  city: string | null;
  publicSlug: string;
  kpis: PassportKpisDto;
  skills: SkillStatDto[];
  logs: PublicWorkLogDto[];
  selfReportedLabel: string;
  generatedAt: string;
}

export interface ParsedWorkLogDraft {
  workDate: string | null;
  suggestedDate: string;
  employerName: string;
  taskSummary: string;
  skills: string[];
  hoursWorked: number | null;
  wageAgreed: number | null;
  amountReceived: number;
  advanceAmount: number;
  materialCost: number;
  materialsNote: string;
  location: string;
  deductMaterialRequested: boolean;
  pendingAmount: number;
}

export interface ParsedInvoiceRequestDraft {
  employerQuery: string;
  requestedAmount: number | null;
  matchedEmployer: EmployerDto | null;
  unbilledLogs: WorkLogDto[];
  unbilledTotal: number;
  amountMismatchNote: string | null;
}

export interface ParseVoiceResponse {
  unclear: boolean;
  message?: string;
  intent: "work_log" | "invoice_request";
  source: "deterministic" | "llm";
  rawTranscript: string;
  missingFields: string[];
  ambiguities: string[];
  workLog?: ParsedWorkLogDraft;
  invoiceRequest?: ParsedInvoiceRequestDraft;
}

export interface PaginatedResponse<T> {
  items: T[];
  nextCursor: string | null;
  hasMore: boolean;
}
