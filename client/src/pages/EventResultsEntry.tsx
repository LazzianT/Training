import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { EventDetail } from '@training/contracts';
import { useAuth } from '../auth/AuthContext.js';
import {
  fetchAssessmentResults,
  fetchEvent,
  fetchFeedbackSheet,
  fetchScoreSheet,
  saveAttendance,
  saveFeedbackSheet,
  saveScoreSheet,
} from '../api/events.js';
import { ResultsEntry, type ResultsEntryApi } from '../components/ResultsEntry.js';

const linkClass =
  'text-sm font-semibold text-slate-900 underline underline-offset-4 outline-none transition duration-150 hover:text-slate-600 focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2';

/** Regular training: participants are employees, identified by NIP. */
export const EventResultsEntry = () => {
  const { id } = useParams();
  const eventId = Number(id);
  const { session } = useAuth();
  const [event, setEvent] = useState<EventDetail | null>(null);

  useEffect(() => {
    if (!session || !Number.isInteger(eventId)) return;
    fetchEvent(session.accessToken, eventId).then(setEvent).catch(() => setEvent(null));
  }, [eventId, session]);

  const api = useMemo<ResultsEntryApi>(() => ({
    loadScores: async (token, phase) => {
      const sheet = await fetchScoreSheet(token, eventId, phase);
      return { ...sheet, participants: sheet.participants.map((row) => ({ ...row, id: row.nip, code: row.nip })) };
    },
    saveScores: (token, phase, nip, body) => saveScoreSheet(token, eventId, nip, { phase, ...body }),
    loadFeedback: async (token) =>
      (await fetchFeedbackSheet(token, eventId)).map((row) => ({ ...row, id: row.nip, code: row.nip })),
    saveFeedback: (token, nip, body) => saveFeedbackSheet(token, eventId, nip, body),
    /*
      The manual status lives on the participant row; a QR signature only leaves an
      attendance row. Both are read so HR sees who signed in on their own.
    */
    loadAttendance: async (token) => {
      const [detail, results] = await Promise.all([fetchEvent(token, eventId), fetchAssessmentResults(token, eventId)]);
      const byNip = new Map(results.attendance.map((row) => [row.nip, row]));
      return detail.participants.map((person) => {
        const row = byNip.get(person.nip);
        const manual = person.attendanceStatus !== 'not_recorded';
        // A QR sign-in or test also sets the status, but leaves its row without a recorder.
        const self = Boolean(row?.capturedAt) && !row?.recordedBy && person.attendanceStatus !== 'absent';
        return {
          id: person.nip,
          code: person.nip,
          name: person.name ?? person.nip,
          status: manual ? person.attendanceStatus : row?.attended ? 'present' : null,
          source: self ? 'self' : manual ? 'admin' : null,
          recordedBy: row?.recordedBy ?? null,
          recordedAt: row?.capturedAt ?? null,
        };
      });
    },
    saveAttendance: (token, entries) =>
      saveAttendance(token, eventId, entries.map((entry) => ({ nip: entry.id, status: entry.status as 'present' | 'absent' }))),
    attendanceOptions: [{ value: 'present', label: 'Hadir' }, { value: 'absent', label: 'Tidak hadir' }],
  }), [eventId]);

  return (
    <ResultsEntry
      api={api}
      scopeKey={String(eventId)}
      header={
        <>
          <Link to={`/events/${eventId}`} className={linkClass}>Kembali ke Detail Acara</Link>
          <h1 className="mt-4 text-2xl font-semibold tracking-[-0.04em] text-slate-900 sm:text-3xl">Catat Hasil Training</h1>
          <p className="mt-1.5 text-sm text-slate-500">
            {event ? `${event.judul} · ${event.tgl}` : 'Memuat acara...'} — salin daftar hadir, lembar jawaban, dan formulir feedback.
          </p>
          <p className="mt-2 text-sm">
            <Link to={`/events/${eventId}/cetak`} className={linkClass}>Cetak lembar kosong</Link>
          </p>
        </>
      }
    />
  );
};
