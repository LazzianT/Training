import { describe, expect, it, vi } from 'vitest';
vi.mock('./schedule.repository.js', () => ({ listSchedules: vi.fn().mockResolvedValue([]), saveSchedule: vi.fn().mockResolvedValue(1), deleteSchedule: vi.fn().mockResolvedValue('linked') }));
vi.mock('../../middleware/authenticate.js', () => ({ authenticate: (_req, _res, next) => next() }));
const { scheduleRouter } = await import('./schedule.routes.js');
const { default: express } = await import('express');
const request = async (method, path, body, departId = '0300') => {
  const app = express(); app.use(express.json()); app.use((_req, res, next) => { res.locals.actor = { departId, nip: '123' }; next(); }); app.use('/s', scheduleRouter);
  const server = app.listen(0);
  try { return await fetch(`http://127.0.0.1:${server.address().port}/s${path}`, { method, headers: { 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }); } finally { server.close(); }
};
describe('schedule routes', () => {
  it('rejects non-HC access', async () => expect((await request('GET', '?tahun=2026', null, '0200')).status).toBe(403));
  it('rejects invalid months', async () => expect((await request('POST', '', { tahun: 2026, nama: 'A', bulan: [1, 1] })).status).toBe(400));
  it('refuses to delete linked plans', async () => expect((await request('DELETE', '/1')).status).toBe(409));
});
