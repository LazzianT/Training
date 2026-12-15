import sql from 'mssql';
import { query, transaction } from '../../db/pool.js';

/*
  OJT paper flow: participants answer on paper, HR types each sheet in.

  Same rule as the training chain: HR's entry replaces whatever the participant
  submitted over QR, and every row HR writes names HR. On OJT that is
  graded_by_nip on grades and dicatat_oleh_nip on attendance and feedback; a NULL
  there means the participant submitted it.

  Everything is scoped to one material of one batch, as the QR chain is: the
  question bank belongs to the material, the participants to the batch.
*/

const ESSAY_PAPER_PLACEHOLDER = '(dijawab pada lembar jawaban kertas)';

const toIso = (value) =>
  value instanceof Date ? value.toISOString().slice(0, 10) : String(value ?? '').slice(0, 10);

/** The schedule row ties a material to this batch and gives its date. */
const findSchedule = async (run, batchId, materiId) => {
  const { recordset } = await run(`
    SELECT j.tanggal, m.nama AS materi_nama, m.kode AS materi_kode, b.judul, b.kode AS batch_kode, b.lokasi, b.status
    FROM dbo.training_ojt_jadwal_materi j
    JOIN dbo.training_ojt_materi m ON m.id = j.materi_id
    JOIN dbo.training_ojt_batch b ON b.id = j.batch_id
    WHERE j.batch_id = @batchId AND j.materi_id = @materiId;`,
    (r) => r.input('batchId', sql.Int, batchId).input('materiId', sql.Int, materiId));
  const row = recordset[0];
  return row ? {
    tanggal: toIso(row.tanggal), materiNama: row.materi_nama, materiKode: row.materi_kode,
    batchJudul: row.judul, batchKode: row.batch_kode, lokasi: row.lokasi ?? null, batchStatus: row.status,
  } : null;
};

const findPublishedSet = async (run, materiId) => {
  const { recordset } = await run(`
    SELECT TOP 1 id FROM dbo.training_ojt_test_set WHERE materi_id = @materiId AND status = 'published' ORDER BY id DESC;`,
    (r) => r.input('materiId', sql.Int, materiId));
  return recordset[0]?.id ?? null;
};

/** A closed batch is final: recording is what closing it says is finished. */
const writableSchedule = async (run, batchId, materiId) => {
  const schedule = await findSchedule(run, batchId, materiId);
  if (!schedule) return { reason: 'MATERIAL_NOT_SCHEDULED' };
  if (schedule.batchStatus === 'closed') return { reason: 'BATCH_CLOSED' };
  return schedule;
};

const isMember = async (run, batchId, pesertaId) => {
  const { recordset } = await run(
    'SELECT 1 AS found FROM dbo.training_ojt_peserta WHERE id = @pesertaId AND batch_id = @batchId AND aktif = 1;',
    (r) => r.input('pesertaId', sql.Int, pesertaId).input('batchId', sql.Int, batchId));
  return recordset.length > 0;
};

const roster = (batchId) => query(`
  SELECT id, kode_peserta, nama_lengkap, departemen FROM dbo.training_ojt_peserta
  WHERE batch_id = @batchId AND aktif = 1 ORDER BY nama_lengkap, kode_peserta;`,
  (r) => r.input('batchId', sql.Int, batchId));

export const getOjtScoreSheet = async (batchId, materiId, phase) => {
  const schedule = await findSchedule(query, batchId, materiId);
  if (!schedule) return { reason: 'MATERIAL_NOT_SCHEDULED' };
  const testSetId = await findPublishedSet(query, materiId);
  if (!testSetId) return { reason: 'TEST_NOT_PUBLISHED' };

  const [people, questions] = await Promise.all([
    roster(batchId),
    query(`
      SELECT id, question_no, question_text, option_a, option_b, option_c, option_d, correct_answer, point
      FROM dbo.training_ojt_question_pg WHERE test_set_id = @testSetId ORDER BY question_no;
      SELECT id, question_no, question_text, max_point
      FROM dbo.training_ojt_question_essay WHERE test_set_id = @testSetId ORDER BY question_no;
      SELECT s.id, s.peserta_id, s.dikirim_pada, s.dicatat_oleh_nip FROM dbo.training_ojt_test_session s
      WHERE s.test_set_id = @testSetId AND s.phase = @phase AND s.status = 'locked';
      SELECT a.session_id, a.question_id, a.answer, g.graded_by_nip
      FROM dbo.training_ojt_answer_pg a
      JOIN dbo.training_ojt_test_session s ON s.id = a.session_id
      LEFT JOIN dbo.training_ojt_answer_grade_pg g ON g.answer_id = a.id
      WHERE s.test_set_id = @testSetId AND s.phase = @phase;
      SELECT a.session_id, a.question_id, g.score, g.graded_by_nip, g.graded_at
      FROM dbo.training_ojt_answer_essay a
      JOIN dbo.training_ojt_test_session s ON s.id = a.session_id
      LEFT JOIN dbo.training_ojt_answer_grade_essay g ON g.answer_id = a.id
      WHERE s.test_set_id = @testSetId AND s.phase = @phase;`,
      (r) => r.input('testSetId', sql.Int, testSetId).input('phase', sql.VarChar(4), phase)),
  ]);
  const [pgRows, essayRows, sessions, pgAnswers, essayGrades] = questions.recordsets;
  const sessionOf = new Map(sessions.map((row) => [row.peserta_id, row]));
  const sheets = new Map();
  const sheet = (sessionId) => {
    if (!sheets.has(sessionId)) sheets.set(sessionId, { answers: {}, essayScores: {}, recordedBy: null });
    return sheets.get(sessionId);
  };
  for (const row of pgAnswers) {
    const target = sheet(row.session_id);
    target.answers[row.question_id] = row.answer;
    if (row.graded_by_nip) target.recordedBy = row.graded_by_nip;
  }
  for (const row of essayGrades) {
    const target = sheet(row.session_id);
    target.essayScores[row.question_id] = row.score === null ? null : Number(row.score);
    if (row.graded_by_nip) target.recordedBy = row.graded_by_nip;
  }
  return {
    context: { ...schedule, phase },
    pg: pgRows.map((row) => ({ id: row.id, number: row.question_no, text: row.question_text, options: { A: row.option_a, B: row.option_b, C: row.option_c, D: row.option_d }, correct: row.correct_answer, point: Number(row.point) })),
    essay: essayRows.map((row) => ({ id: row.id, number: row.question_no, text: row.question_text, maxPoint: row.max_point === null ? null : Number(row.max_point) })),
    participants: people.recordset.map((person) => {
      const session = sessionOf.get(person.id);
      const entry = session ? sheet(session.id) : null;
      if (entry && session.dicatat_oleh_nip) entry.recordedBy = session.dicatat_oleh_nip;
      return {
        id: String(person.id), code: person.kode_peserta, name: person.nama_lengkap, department: person.departemen ?? null,
        source: !session ? null : entry.recordedBy ? 'admin' : 'self',
        recordedBy: entry?.recordedBy ?? null,
        recordedAt: session?.dikirim_pada ?? null,
        answers: entry?.answers ?? {},
        essayScores: entry?.essayScores ?? {},
      };
    }),
  };
};

/** Replaces one participant's sheet for one material and phase. See the training twin in assessment.repository.js. */
export const saveOjtManualScore = async (batchId, materiId, pesertaId, phase, input, actorNip) => transaction(async (request) => {
  const run = (text, bind) => bind(request()).query(text);
  const writable = await writableSchedule(run, batchId, materiId);
  if (writable.reason) return writable;
  const testSetId = await findPublishedSet(run, materiId);
  if (!testSetId) return { reason: 'TEST_NOT_PUBLISHED' };
  if (!await isMember(run, batchId, pesertaId)) return { reason: 'PARTICIPANT_NOT_FOUND' };

  const questions = await run(`
    SELECT id, 'pg' AS type, point AS max_point FROM dbo.training_ojt_question_pg WHERE test_set_id = @testSetId
    UNION ALL
    SELECT id, 'essay', max_point FROM dbo.training_ojt_question_essay WHERE test_set_id = @testSetId;`,
    (r) => r.input('testSetId', sql.Int, testSetId));
  const known = new Map(questions.recordset.map((row) => [`${row.type}:${row.id}`, row.max_point === null ? null : Number(row.max_point)]));
  for (const answer of input.pg) if (!known.has(`pg:${answer.questionId}`)) return { reason: 'QUESTION_NOT_IN_TEST' };
  for (const grade of input.essay) {
    const key = `essay:${grade.questionId}`;
    if (!known.has(key)) return { reason: 'QUESTION_NOT_IN_TEST' };
    const max = known.get(key);
    if (grade.score !== null && max !== null && grade.score > max) return { reason: 'SCORE_OUT_OF_RANGE', max };
  }

  const session = await run(`
    MERGE dbo.training_ojt_test_session WITH (HOLDLOCK) AS target
    USING (SELECT @testSetId test_set_id, @pesertaId peserta_id, @phase phase) AS source
    ON target.test_set_id = source.test_set_id AND target.peserta_id = source.peserta_id AND target.phase = source.phase
    WHEN MATCHED THEN UPDATE SET status = 'locked', dikirim_pada = SYSUTCDATETIME(), dikunci_pada = SYSUTCDATETIME(), dicatat_oleh_nip = @actorNip
    WHEN NOT MATCHED THEN INSERT (test_set_id, peserta_id, phase, status, dimulai_pada, dikirim_pada, dikunci_pada, dicatat_oleh_nip)
      VALUES (source.test_set_id, source.peserta_id, source.phase, 'locked', SYSUTCDATETIME(), SYSUTCDATETIME(), SYSUTCDATETIME(), @actorNip)
    OUTPUT INSERTED.id;`,
    (r) => r.input('testSetId', sql.Int, testSetId).input('pesertaId', sql.Int, pesertaId).input('phase', sql.VarChar(4), phase)
      .input('actorNip', sql.NVarChar(50), actorNip));
  const sessionId = session.recordset[0].id;

  // Replace, not merge: a question left blank on the new sheet must not keep the old answer.
  const previous = await run(`
    SELECT (SELECT COUNT(*) FROM dbo.training_ojt_answer_pg WHERE session_id = @sessionId)
         + (SELECT COUNT(*) FROM dbo.training_ojt_answer_essay WHERE session_id = @sessionId) AS n;
    DELETE g FROM dbo.training_ojt_answer_grade_pg g JOIN dbo.training_ojt_answer_pg a ON a.id = g.answer_id WHERE a.session_id = @sessionId;
    DELETE FROM dbo.training_ojt_answer_pg WHERE session_id = @sessionId;
    DELETE g FROM dbo.training_ojt_answer_grade_essay g JOIN dbo.training_ojt_answer_essay a ON a.id = g.answer_id WHERE a.session_id = @sessionId;
    DELETE FROM dbo.training_ojt_answer_essay WHERE session_id = @sessionId;`,
    (r) => r.input('sessionId', sql.Int, sessionId));
  const replaced = Number(previous.recordset[0].n) > 0;

  for (const answer of input.pg) {
    if (!answer.answer) continue;
    await run(`
      DECLARE @answerId int;
      INSERT INTO dbo.training_ojt_answer_pg (session_id, question_id, answer) VALUES (@sessionId, @questionId, @answer);
      SET @answerId = SCOPE_IDENTITY();
      INSERT INTO dbo.training_ojt_answer_grade_pg (answer_id, is_correct, score, graded_by_nip)
      SELECT @answerId, CASE WHEN q.correct_answer = @answer THEN 1 ELSE 0 END,
        CASE WHEN q.correct_answer = @answer THEN q.point ELSE 0 END, @actorNip
      FROM dbo.training_ojt_question_pg q WHERE q.id = @questionId;`,
      (r) => r.input('sessionId', sql.Int, sessionId).input('questionId', sql.Int, answer.questionId)
        .input('answer', sql.Char(1), answer.answer).input('actorNip', sql.NVarChar(50), actorNip));
  }
  for (const grade of input.essay) {
    await run(`
      DECLARE @answerId int;
      INSERT INTO dbo.training_ojt_answer_essay (session_id, question_id, answer_text) VALUES (@sessionId, @questionId, @placeholder);
      SET @answerId = SCOPE_IDENTITY();
      INSERT INTO dbo.training_ojt_answer_grade_essay (answer_id, score, graded_by_nip) VALUES (@answerId, @score, @actorNip);`,
      (r) => r.input('sessionId', sql.Int, sessionId).input('questionId', sql.Int, grade.questionId)
        .input('placeholder', sql.NVarChar(200), ESSAY_PAPER_PLACEHOLDER)
        .input('score', sql.Decimal(8, 2), grade.score).input('actorNip', sql.NVarChar(50), actorNip));
  }
  await run(`
    INSERT INTO dbo.training_audit_log (actor_nip, action, entity_type, entity_id, result, metadata)
    VALUES (@actorNip, N'ojt_manual_score_recorded', N'training_ojt_test_session', CAST(@sessionId AS nvarchar(50)), 'success',
      (SELECT @batchId AS batchId, @materiId AS materiId, @pesertaId AS pesertaId, @phase AS phase, @replaced AS replacedPrevious FOR JSON PATH, WITHOUT_ARRAY_WRAPPER));`,
    (r) => r.input('actorNip', sql.NVarChar(50), actorNip).input('sessionId', sql.Int, sessionId)
      .input('batchId', sql.Int, batchId).input('materiId', sql.Int, materiId).input('pesertaId', sql.Int, pesertaId)
      .input('phase', sql.VarChar(4), phase).input('replaced', sql.Bit, replaced));
  return { sessionId, replaced };
});

export const getOjtFeedbackSheet = async (batchId, materiId) => {
  const schedule = await findSchedule(query, batchId, materiId);
  if (!schedule) return { reason: 'MATERIAL_NOT_SCHEDULED' };
  const [people, rows] = await Promise.all([
    roster(batchId),
    query(`
      SELECT peserta_id, aspect_code, score, comment, dicatat_oleh_nip FROM dbo.training_ojt_feedback
      WHERE batch_id = @batchId AND materi_id = @materiId;`,
      (r) => r.input('batchId', sql.Int, batchId).input('materiId', sql.Int, materiId)),
  ]);
  return {
    context: schedule,
    participants: people.recordset.map((person) => {
      const own = rows.recordset.filter((row) => row.peserta_id === person.id);
      return {
        id: String(person.id), code: person.kode_peserta, name: person.nama_lengkap,
        source: own.length === 0 ? null : own.some((row) => row.dicatat_oleh_nip) ? 'admin' : 'self',
        recordedBy: own.find((row) => row.dicatat_oleh_nip)?.dicatat_oleh_nip ?? null,
        scores: Object.fromEntries(own.map((row) => [row.aspect_code, row.score === null ? null : Number(row.score)])),
        comment: own.find((row) => row.comment)?.comment ?? null,
      };
    }),
  };
};

export const saveOjtManualFeedback = async (batchId, materiId, pesertaId, entries, comment, actorNip) => transaction(async (request) => {
  const run = (text, bind) => bind(request()).query(text);
  const writable = await writableSchedule(run, batchId, materiId);
  if (writable.reason) return writable;
  if (!await isMember(run, batchId, pesertaId)) return { reason: 'PARTICIPANT_NOT_FOUND' };
  const scope = (r) => r.input('batchId', sql.Int, batchId).input('materiId', sql.Int, materiId).input('pesertaId', sql.Int, pesertaId);
  await run('DELETE FROM dbo.training_ojt_feedback WHERE batch_id = @batchId AND materi_id = @materiId AND peserta_id = @pesertaId;', scope);
  for (const entry of entries) {
    await run(`
      INSERT INTO dbo.training_ojt_feedback (batch_id, materi_id, peserta_id, aspect_code, score, comment, dicatat_oleh_nip)
      VALUES (@batchId, @materiId, @pesertaId, @aspect, @score, @comment, @actorNip);`,
      (r) => scope(r).input('aspect', sql.NVarChar(100), entry.aspect).input('score', sql.Decimal(3, 1), entry.score)
        .input('comment', sql.NVarChar(sql.MAX), comment || null).input('actorNip', sql.NVarChar(50), actorNip));
  }
  await run(`
    INSERT INTO dbo.training_audit_log (actor_nip, action, entity_type, entity_id, result, metadata)
    VALUES (@actorNip, N'ojt_manual_feedback_recorded', N'training_ojt_feedback', CONCAT(@batchId, N':', @materiId, N':', @pesertaId), 'success', NULL);`,
    (r) => scope(r).input('actorNip', sql.NVarChar(50), actorNip));
  return { saved: entries.length };
});

/** True when HR already recorded this participant's feedback, so the QR form must not overwrite it. */
export const hasHrFeedback = async (batchId, materiId, pesertaId) => {
  const { recordset } = await query(`
    SELECT TOP 1 1 AS found FROM dbo.training_ojt_feedback
    WHERE batch_id = @batchId AND materi_id = @materiId AND peserta_id = @pesertaId AND dicatat_oleh_nip IS NOT NULL;`,
    (r) => r.input('batchId', sql.Int, batchId).input('materiId', sql.Int, materiId).input('pesertaId', sql.Int, pesertaId));
  return recordset.length > 0;
};

/** Attendance for one material, on the date the schedule gives it. */
export const getOjtAttendanceSheet = async (batchId, materiId) => {
  const schedule = await findSchedule(query, batchId, materiId);
  if (!schedule) return { reason: 'MATERIAL_NOT_SCHEDULED' };
  const [people, rows] = await Promise.all([
    roster(batchId),
    query(`
      SELECT a.peserta_id, a.status, a.dicatat_oleh_nip, a.dicatat_pada
      FROM dbo.training_ojt_absensi a JOIN dbo.training_ojt_peserta p ON p.id = a.peserta_id
      WHERE p.batch_id = @batchId AND a.materi_id = @materiId AND a.tanggal = @tanggal;`,
      (r) => r.input('batchId', sql.Int, batchId).input('materiId', sql.Int, materiId).input('tanggal', sql.Date, new Date(`${schedule.tanggal}T00:00:00Z`))),
  ]);
  const byPeserta = new Map(rows.recordset.map((row) => [row.peserta_id, row]));
  return {
    context: schedule,
    participants: people.recordset.map((person) => {
      const row = byPeserta.get(person.id);
      return {
        id: String(person.id), code: person.kode_peserta, name: person.nama_lengkap,
        status: row?.status ?? null,
        source: !row ? null : row.dicatat_oleh_nip ? 'admin' : 'self',
        recordedBy: row?.dicatat_oleh_nip ?? null,
        recordedAt: row?.dicatat_pada ?? null,
      };
    }),
  };
};

/** Writes HR's attendance list for one material. A QR row for the same day is taken over. */
export const saveOjtAttendance = async (batchId, materiId, entries, actorNip) => transaction(async (request) => {
  const run = (text, bind) => bind(request()).query(text);
  const schedule = await writableSchedule(run, batchId, materiId);
  if (schedule.reason) return schedule;
  for (const entry of entries) if (!await isMember(run, batchId, entry.pesertaId)) return { reason: 'PARTICIPANT_NOT_FOUND' };
  const tanggal = new Date(`${schedule.tanggal}T00:00:00Z`);
  for (const entry of entries) {
    await run(`
      MERGE dbo.training_ojt_absensi WITH (HOLDLOCK) AS target
      USING (SELECT @pesertaId AS peserta_id, @materiId AS materi_id, @tanggal AS tanggal) AS source
      ON target.peserta_id = source.peserta_id AND target.materi_id = source.materi_id AND target.tanggal = source.tanggal
      WHEN MATCHED THEN UPDATE SET status = @status, dicatat_oleh_nip = @actorNip, dicatat_pada = SYSUTCDATETIME()
      WHEN NOT MATCHED THEN INSERT (peserta_id, materi_id, tanggal, status, catatan, dicatat_oleh_nip)
        VALUES (@pesertaId, @materiId, @tanggal, @status, N'Dicatat dari daftar hadir', @actorNip);`,
      (r) => r.input('pesertaId', sql.Int, entry.pesertaId).input('materiId', sql.Int, materiId)
        .input('tanggal', sql.Date, tanggal).input('status', sql.VarChar(20), entry.status).input('actorNip', sql.NVarChar(50), actorNip));
  }
  await run(`
    INSERT INTO dbo.training_audit_log (actor_nip, action, entity_type, entity_id, result, metadata)
    VALUES (@actorNip, N'ojt_manual_attendance_recorded', N'training_ojt_absensi', CONCAT(@batchId, N':', @materiId), 'success',
      (SELECT @count AS entries FOR JSON PATH, WITHOUT_ARRAY_WRAPPER));`,
    (r) => r.input('actorNip', sql.NVarChar(50), actorNip).input('batchId', sql.Int, batchId).input('materiId', sql.Int, materiId).input('count', sql.Int, entries.length));
  return { recorded: entries.length };
});
