import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/authenticate.js';
import { scheduleBody, scheduleDateBody } from './schedule.schema.js';
import { deleteSchedule, listSchedules, saveSchedule, saveScheduleDate } from './schedule.repository.js';

export const scheduleRouter = Router();
scheduleRouter.use(authenticate, (_request, response, next) => {
  if (response.locals.actor.departId !== '0300') return response.status(403).json({ error: { message: 'Hanya admin HC yang dapat mengelola jadwal.' } });
  next();
});
const idSchema = z.coerce.number().int().positive();
scheduleRouter.get('/', async (request, response, next) => {
  const year = z.coerce.number().int().min(1900).max(9999).safeParse(request.query.tahun);
  if (!year.success) return response.status(400).json({ error: { message: 'Tahun tidak valid.' } });
  try { return response.json(await listSchedules(year.data, response.locals.actor.nip)); } catch (error) { return next(error); }
});
const save = async (request, response, next) => {
  const parsed = scheduleBody.safeParse(request.body);
  const id = request.params.id === undefined ? null : idSchema.safeParse(request.params.id);
  if (!parsed.success || (id && !id.success)) return response.status(400).json({ error: { message: 'Periksa rencana dan bulan.' } });
  try {
    const result = await saveSchedule(id?.data ?? null, parsed.data, response.locals.actor.nip);
    return result == null ? response.status(404).json({ error: { message: 'Rencana tidak ditemukan.' } }) : response.status(id ? 200 : 201).json({ id: result });
  } catch (error) { return next(error); }
};
scheduleRouter.post('/', save);
scheduleRouter.put('/:id', save);
scheduleRouter.put('/:id/tanggal', async (request, response, next) => {
  const id = idSchema.safeParse(request.params.id);
  const body = scheduleDateBody.safeParse(request.body);
  if (!id.success || !body.success) return response.status(400).json({ error: { message: 'Tanggal tidak valid.' } });
  try {
    const result = await saveScheduleDate(id.data, body.data, response.locals.actor.nip);
    if (result === 'not_found') return response.status(404).json({ error: { message: 'Rencana tidak ditemukan.' } });
    if (result === 'invalid_year') return response.status(400).json({ error: { message: 'Tahun tidak sesuai jadwal.' } });
    return response.status(204).end();
  } catch (error) { return next(error); }
});
scheduleRouter.delete('/:id', async (request, response, next) => {
  const id = idSchema.safeParse(request.params.id);
  if (!id.success) return response.status(400).json({ error: { message: 'ID tidak valid.' } });
  try {
    const result = await deleteSchedule(id.data, response.locals.actor.nip);
    if (result === 'linked') return response.status(409).json({ error: { message: 'Rencana sudah terhubung ke acara.' } });
    if (result === 'not_found') return response.status(404).json({ error: { message: 'Rencana tidak ditemukan.' } });
    return response.status(204).end();
  } catch (error) { return next(error); }
});
