import { apiBaseUrl, ApiRequestError } from './auth.js';

export type AnnualSchedule = { id: number; tahun: number; nama: string; bulan: number[]; tanggal?: { bulan: number; jenis: 'plan' | 'actual'; tanggal: string }[]; acara: { id: number; judul: string; tanggal: string }[] };
export type ScheduleInput = Pick<AnnualSchedule, 'tahun' | 'nama' | 'bulan'>;

const call = async <T>(token: string, path: string, init: RequestInit = {}): Promise<T> => {
  const response = await fetch(`${apiBaseUrl}/api/schedules${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiRequestError('SCHEDULE_ERROR', body?.error?.message ?? 'Permintaan gagal.', response.status);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
};
export const fetchSchedules = (token: string, tahun: number) => call<AnnualSchedule[]>(token, `?tahun=${tahun}`);
export const saveSchedule = (token: string, input: ScheduleInput, id?: number) => call<{ id: number }>(token, id ? `/${id}` : '', { method: id ? 'PUT' : 'POST', body: JSON.stringify(input) });
export const saveScheduleDate = (token: string, id: number, bulan: number, jenis: 'plan' | 'actual', tanggal: string | null) => call<void>(token, `/${id}/tanggal`, { method: 'PUT', body: JSON.stringify({ bulan, jenis, tanggal }) });
export const deleteSchedule = (token: string, id: number) => call<void>(token, `/${id}`, { method: 'DELETE' });
