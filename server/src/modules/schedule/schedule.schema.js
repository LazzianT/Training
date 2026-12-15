import { z } from 'zod';

export const scheduleDateBody = z.object({
  bulan: z.number().int().min(1).max(12),
  jenis: z.enum(['plan', 'actual']),
  tanggal: z.iso.date().nullable(),
}).refine(({ bulan, tanggal }) => tanggal === null || Number(tanggal.slice(5, 7)) === bulan, { path: ['tanggal'], message: 'Tanggal harus sesuai bulan.' });

export const scheduleBody = z.object({
  tahun: z.number().int().min(1900).max(9999),
  nama: z.string().trim().min(1).max(200),
  bulan: z.array(z.number().int().min(1).max(12)).max(12),
}).refine(({ bulan }) => new Set(bulan).size === bulan.length, {
  path: ['bulan'], message: 'Bulan tidak boleh duplikat.',
});
