import { beforeEach, describe, expect, it, vi } from 'vitest';

const query = vi.fn();
vi.mock('../../db/pool.js', () => ({ query }));

const { getMyEvents } = await import('./event.repository.js');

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
