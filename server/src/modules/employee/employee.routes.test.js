import { afterEach, describe, expect, it, vi } from 'vitest';

const monitorEmployees = vi.fn();
vi.mock('./employee.repository.js', () => ({
  getEmployeeTrainingHistory: vi.fn(),
  monitorEmployees,
  searchEmployees: vi.fn(),
  suggestEmployeesForTraining: vi.fn(),
}));
vi.mock('../../middleware/authenticate.js', () => ({ authenticate: (_request, _response, next) => next() }));

const { employeeRouter } = await import('./employee.routes.js');
const { default: express } = await import('express');

const request = async (url) => {
  const app = express();
  app.use((req, res, next) => {
    res.locals.actor = { departId: '0300' };
    res.locals.requestId = 'test';
    next();
  });
  app.use('/api/employees', employeeRouter);
  const server = app.listen(0);
  try {
    const address = server.address();
    return await fetch(`http://127.0.0.1:${address.port}${url}`);
  } finally {
    server.close();
  }
};

afterEach(() => monitorEmployees.mockReset());

describe('employee monitoring route pagination', () => {
  it('passes requested page and limit and returns the paginated envelope', async () => {
    monitorEmployees.mockResolvedValue({ items: [{ nip: '1' }], total: 51 });
    const response = await request('/api/employees/monitoring?q=a&page=2&limit=50');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ items: [{ nip: '1' }], total: 51 });
    expect(monitorEmployees).toHaveBeenCalledWith('a', 2, 50);
  });

  it('rejects page values whose SQL offset could overflow', async () => {
    const response = await request('/api/employees/monitoring?page=21474838');
    expect(response.status).toBe(400);
    expect(monitorEmployees).not.toHaveBeenCalled();
  });
});
