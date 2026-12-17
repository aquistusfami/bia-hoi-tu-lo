import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { ParamService } from '../common/param.service.js';
import { PrismaService } from '../common/prisma.service.js';

type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

// Tham số do use case khác quản lý: chỉ xem (UC-G03 A2).
const READ_ONLY: Record<string, string> = { P13: 'Thuế suất sửa ở màn hình thuế suất (UC-H01)' };
// Khóa phải là số nguyên dương; phần trăm trong 0–100.
const POSITIVE = /^(minutes|days|maxAttempts|lockMinutes)$/;
const PERCENT = /percent$/i;

// UC-G03 bước 3: giá trị mới giữ đúng các khóa và kiểu của giá trị hiện tại; trả lỗi đầu tiên hoặc null.
export function validateParamValue(current: Json, next: Json): string | null {
  if (typeof current !== 'object' || current === null || Array.isArray(current)) return 'Tham số không sửa được ở đây';
  if (typeof next !== 'object' || next === null || Array.isArray(next)) return 'Giá trị phải là một đối tượng';
  const keys = Object.keys(current);
  if (Object.keys(next).length !== keys.length || keys.some((k) => !(k in next))) return `Giá trị phải gồm đúng các mục: ${keys.join(', ')}`;
  for (const k of keys) {
    const v = next[k];
    if (typeof v !== typeof current[k]) return `${k} phải là ${typeof current[k] === 'number' ? 'số' : typeof current[k] === 'boolean' ? 'đúng/sai' : 'chữ'}`;
    if (typeof v === 'number') {
      if (!Number.isFinite(v) || v < 0) return `${k} không được âm`;
      if (POSITIVE.test(k) && (!Number.isInteger(v) || v <= 0)) return `${k} phải là số nguyên dương`;
      if (PERCENT.test(k) && v > 100) return `${k} không quá 100`;
    }
    if (typeof v === 'string' && !v.trim()) return `${k} không được để trống`;
    // P20 (BR-E11): mã BIN ngân hàng NAPAS gồm 6 chữ số, kiểm lúc lưu thay vì đợi lúc sinh QR.
    if (k === 'bankBin' && !/^\d{6}$/.test(v as string)) return 'bankBin phải gồm đúng 6 chữ số';
  }
  return null;
}

// UC-G03 Quản lý tham số P (phần TV1). Giá trị mới áp cho thao tác sau đó, không áp ngược (BR-G09).
@Injectable()
export class ParamAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly params: ParamService,
    private readonly audit: AuditService,
  ) {}

  async list() {
    return (await this.params.list()).map((p) => ({ ...p, readOnly: READ_ONLY[p.code] ?? null }));
  }

  async update(actor: AuthUser, code: string, value: Json, reason: string, device?: string) {
    if (code === 'P15' && (value as { method?: string } | null)?.method !== 'KHAU_TRU')
      throw new BadRequestException('Chỉ hỗ trợ phương pháp khấu trừ');
    if (READ_ONLY[code]) throw new BadRequestException(READ_ONLY[code]);
    return this.prisma.$transaction(async (tx) => {
      const row = await this.params.lockForUpdate(code, tx);
      if (!row) throw new NotFoundException(`Không có tham số ${code}`);
      const error = validateParamValue(row.value as Json, value);
      if (error) throw new BadRequestException(error); // A1
      const updated = await this.params.write(code, value as never, tx);
      // BR-G05: đổi tham số ghi trước/sau và lý do.
      await this.audit.record({ action: 'PARAM_CHANGED', actorId: actor.id, device, target: `param:${code}`, before: row.value as never, after: value as never, reason }, tx);
      return updated;
    });
  }
}
