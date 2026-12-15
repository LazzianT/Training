import { beforeEach, describe, expect, it, vi } from 'vitest';

const query = vi.fn();
vi.mock('../../db/pool.js', () => ({ query }));

const { getMyEvents, createEvent } = await import('./event.repository.js');

it('creates manual events without referencing schedule tables', async () => {
  query.mockResolvedValueOnce({ recordset: [{ id: 1 }] });
  await createEvent({ judul: 'A', tgl: '2026-01-01', waktuMulai: '09:00:00', waktuSelesai: '10:00:00', sasaran: 'A', status: 'draft', pengisiAcara: { type: 'external', name: 'A' } }, '123');
  expect(query.mock.calls.at(-1)[0]).not.toContain('training_jadwal_tahunan');
});

describe('getMyEvents date range', () => {
  beforeEach(() => query.mockReset().mockResolvedValue({ recordset: [] }));

  it('includes the fixed inclusive start date and leaves future dates unbounded', async () => {
    await getMyEvents({ nip: '123', isCoordinator: false });

    const [statement, bind] = query.mock.calls[0];
    expect(statement).toContain('a.tgl >= @startDate');
    expect(statement).not.toMatch(/a\.tgl\s*</);

    const request = { input: vi.fn(function () { return this; }) };
    bind(request);
    expect(request.input).toHaveBeenCalledWith('startDate', expect.anything(), '2026-11-01');
  });
});
