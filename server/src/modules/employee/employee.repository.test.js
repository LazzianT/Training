import { beforeEach, describe, expect, it, vi } from 'vitest';

const query = vi.fn();
vi.mock('../../db/pool.js', () => ({ query: (...args) => query(...args) }));

describe('monitorEmployees', () => {
  beforeEach(() => query.mockReset());

  it('returns an empty page and matching total when offset is past the results', async () => {
    query.mockResolvedValue({ recordsets: [[], [{ total: 51 }]] });
    const { monitorEmployees } = await import('./employee.repository.js');

    const result = await monitorEmployees('ci', 3, 50);

    expect(result).toEqual({ items: [], total: 51 });
    expect(query).toHaveBeenCalledWith(expect.stringContaining('OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY'), expect.any(Function));
    expect(query).toHaveBeenCalledWith(expect.stringContaining('COUNT(DISTINCT e.NIP) AS total'), expect.any(Function));
  });
});
