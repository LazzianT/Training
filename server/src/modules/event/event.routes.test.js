import { afterEach, describe, expect, it, vi } from 'vitest';

const listEvents = vi.fn();
vi.mock('./event.repository.js', () => ({
  addParticipants: vi.fn(),
  createEvent: vi.fn(),
  getEvent: vi.fn(),
  getMyEvents: vi.fn(),
  listEvents,
  listRooms: vi.fn(),
  recordAttendance: vi.fn(),
  removeParticipant: vi.fn(),
  updateEvent: vi.fn(),
}));
vi.mock('../../middleware/authenticate.js', () => ({ authenticate: (_request, _response, next) => next() }));

const { eventRouter } = await import('./event.routes.js');
const { default: express } = await import('express');

const request = async (url, departId = '0300') => {
  const app = express();
  app.use((req, res, next) => {
    res.locals.actor = { departId, nip: '123' };
    res.locals.requestId = 'test';
    next();
  });
  app.use('/api/events', eventRouter);
  const server = app.listen(0);
  try {
    const address = server.address();
    return await fetch(`http://127.0.0.1:${address.port}${url}`);
  } finally {
    server.close();
  }
};

afterEach(() => listEvents.mockReset());

describe('event list route date range', () => {
  it('lists events from the fixed inclusive start date without monthly query parameters', async () => {
    listEvents.mockResolvedValue([{ id: 1, tgl: '2026-11-01' }, { id: 2, tgl: '2027-01-01' }]);

    const response = await request('/api/events');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([{ id: 1, tgl: '2026-11-01' }, { id: 2, tgl: '2027-01-01' }]);
    expect(listEvents).toHaveBeenCalledWith({ departId: '0300', nip: '123' });
  });

  it('retains the existing administrator-only authorization', async () => {
    const response = await request('/api/events', '0200');

    expect(response.status).toBe(403);
    expect(listEvents).not.toHaveBeenCalled();
  });
});
