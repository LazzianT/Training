import { createHash, randomBytes, randomUUID } from 'node:crypto';
import sql from 'mssql';
import { query, transaction } from '../../db/pool.js';
import { config } from '../../config.js';
import { storeQuestionImage } from './question-image-storage.js';

export const ensureAssessmentSchema = async () => {
  await query(`
    IF COL_LENGTH('dbo.training_question_pg', 'image_data') IS NULL
      ALTER TABLE dbo.training_question_pg ADD image_data nvarchar(max) NULL;
    IF COL_LENGTH('dbo.training_question_pg', 'option_a_image') IS NULL ALTER TABLE dbo.training_question_pg ADD option_a_image nvarchar(500) NULL;
    IF COL_LENGTH('dbo.training_question_pg', 'option_b_image') IS NULL ALTER TABLE dbo.training_question_pg ADD option_b_image nvarchar(500) NULL;
    IF COL_LENGTH('dbo.training_question_pg', 'option_c_image') IS NULL ALTER TABLE dbo.training_question_pg ADD option_c_image nvarchar(500) NULL;
    IF COL_LENGTH('dbo.training_question_pg', 'option_d_image') IS NULL ALTER TABLE dbo.training_question_pg ADD option_d_image nvarchar(500) NULL;
    IF COL_LENGTH('dbo.training_question_essay', 'image_data') IS NULL
      ALTER TABLE dbo.training_question_essay ADD image_data nvarchar(max) NULL;
    IF COL_LENGTH('dbo.training_absensi', 'signature_data') IS NULL
      ALTER TABLE dbo.training_absensi ADD signature_data nvarchar(max) NULL;
    -- Who typed it in. NULL means the participant submitted it themselves.
    IF COL_LENGTH('dbo.training_absensi', 'recorded_by_nip') IS NULL
      ALTER TABLE dbo.training_absensi ADD recorded_by_nip nvarchar(50) NULL;
    IF COL_LENGTH('dbo.training_feedback', 'recorded_by_nip') IS NULL
      ALTER TABLE dbo.training_feedback ADD recorded_by_nip nvarchar(50) NULL;
    -- Same marker on the OJT chain (ojt.manual.repository.js).
    IF OBJECT_ID('dbo.training_ojt_answer_grade_pg') IS NOT NULL AND COL_LENGTH('dbo.training_ojt_answer_grade_pg', 'graded_by_nip') IS NULL
      ALTER TABLE dbo.training_ojt_answer_grade_pg ADD graded_by_nip nvarchar(50) NULL;
    IF OBJECT_ID('dbo.training_ojt_feedback') IS NOT NULL AND COL_LENGTH('dbo.training_ojt_feedback', 'dicatat_oleh_nip') IS NULL
      ALTER TABLE dbo.training_ojt_feedback ADD dicatat_oleh_nip nvarchar(50) NULL;
    -- The sheet itself names its recorder, so an HR sheet with every answer blank still reads as HR's.
    IF COL_LENGTH('dbo.training_test_session', 'recorded_by_nip') IS NULL
      ALTER TABLE dbo.training_test_session ADD recorded_by_nip nvarchar(50) NULL;
    IF OBJECT_ID('dbo.training_ojt_test_session') IS NOT NULL AND COL_LENGTH('dbo.training_ojt_test_session', 'dicatat_oleh_nip') IS NULL
      ALTER TABLE dbo.training_ojt_test_session ADD dicatat_oleh_nip nvarchar(50) NULL;
    IF EXISTS (
      SELECT 1 FROM sys.check_constraints
      WHERE name = 'CK_training_qr_access_purpose'
        AND parent_object_id = OBJECT_ID('dbo.training_qr_access')
    ) ALTER TABLE dbo.training_qr_access DROP CONSTRAINT CK_training_qr_access_purpose;
    IF NOT EXISTS (
      SELECT 1 FROM sys.check_constraints
      WHERE name = 'CK_training_qr_access_purpose'
        AND parent_object_id = OBJECT_ID('dbo.training_qr_access')
    ) ALTER TABLE dbo.training_qr_access ADD CONSTRAINT CK_training_qr_access_purpose
    CHECK (purpose IN ('assessment', 'pre_test', 'post_test', 'feedback', 'attendance'));
  `);
};

const hash = (value) => createHash('sha256').update(value).digest('hex');

export const createQrAccess = async (eventId, purpose, actorNip) => {
  const rawToken = randomBytes(32).toString('base64url');
  const id = randomUUID();
  await query(`
    INSERT INTO dbo.training_qr_access (id, event_id, token_hash, purpose, expires_at, max_uses)
    VALUES (@id, @eventId, @tokenHash, @purpose, DATEADD(day, 30, SYSUTCDATETIME()), 10000);`,
    (request) => request.input('id', sql.UniqueIdentifier, id)
      .input('eventId', sql.Int, eventId).input('tokenHash', sql.Char(64), hash(rawToken))
      .input('purpose', sql.VarChar(30), purpose),
  );
  return { id, purpose, token: rawToken, createdByNip: actorNip };
};

export const getAssessmentQrReadiness = async (eventId) => {
  const { recordset } = await query(`
    SELECT TOP 1 s.id, s.status,
      (SELECT COUNT(*) FROM dbo.training_question_pg q WHERE q.test_set_id = s.id) AS pg_question_count
    FROM dbo.training_test_set s
    WHERE s.event_id = @eventId AND s.test_type IN ('pg', 'mixed')
    ORDER BY s.id DESC;`,
    (request) => request.input('eventId', sql.Int, eventId),
  );
  const test = recordset[0];
  if (!test) return { ok: false, reason: 'TEST_NOT_CREATED' };
  if (Number(test.pg_question_count) === 0) return { ok: false, reason: 'TEST_NO_QUESTIONS' };
  if (test.status !== 'published') return { ok: false, reason: 'TEST_NOT_PUBLISHED' };
  return { ok: true };
};

export const listQrAccess = async (eventId) => {
  const { recordset } = await query(`
    SELECT id, purpose, expires_at, max_uses, used_count, revoked_at, created_at
    FROM dbo.training_qr_access WHERE event_id = @eventId ORDER BY created_at DESC;`,
    (request) => request.input('eventId', sql.Int, eventId),
  );
  return recordset.map((row) => ({ id: row.id, purpose: row.purpose, expiresAt: row.expires_at, maxUses: row.max_uses, usedCount: row.used_count, revokedAt: row.revoked_at, createdAt: row.created_at }));
};

export const resolveQrAccess = async (token) => {
  /*
    No `kind` column here.

    training_acara.kind was how the training chain told its own rows apart from the
    OJT rows that used to borrow it. OJT got its own tables, the column was dropped,
    and this select kept asking for it, so every participant link for the training
    chain failed on "Invalid column name 'kind'" from the day of that migration
    onwards. Nothing read the flag it fed either: the route passed it on as isOjt
    and no client code has ever looked at it.
  */
  const { recordset } = await query(`
    SELECT TOP 1 q.id, q.event_id, q.purpose, a.judul, a.tgl, a.waktu_mulai, a.waktu_selesai,
           r.nama_ruangan, q.expires_at, q.max_uses, q.used_count
    FROM dbo.training_qr_access q
    JOIN dbo.training_acara a ON a.id = q.event_id
    LEFT JOIN dbo.training_ruang_acara r ON r.id = a.ruang_id
    WHERE q.token_hash = @tokenHash AND q.revoked_at IS NULL
      AND q.expires_at > SYSUTCDATETIME() AND q.used_count < q.max_uses;`,
    (request) => request.input('tokenHash', sql.Char(64), hash(token)),
  );
  return recordset[0] ?? null;
};

/**
 * The participants of one event, for the name picker on the form.
 *
 * Only the NIP and the name. This is the one list a QR holder can read without an
 * account, and it is scoped to the event the code belongs to rather than the whole
 * directory: a participant needs to find themselves, not to browse the company.
 *
 * The picker exists because a NIP is something a person has to still be holding.
 * HR issues it once, and by the day of the training it is a number nobody
 * remembers, which turns a two minute form into a trip to the HR desk.
 */
export const listEventParticipants = async (eventId) => {
  const { recordset } = await query(
    `SELECT participant_nip, participant_name
     FROM dbo.training_peserta_acara
     WHERE event_id = @eventId
     ORDER BY participant_name, participant_nip;`,
    (request) => request.input('eventId', sql.Int, eventId),
  );
  return recordset.map((row) => ({
    nip: row.participant_nip,
    name: row.participant_name ?? row.participant_nip,
  }));
};

export const listTestSets = async (eventId) => {
  const { recordset } = await query(`
    SELECT id, test_type, test_date, question_count, status, published_at
    FROM dbo.training_test_set WHERE event_id = @eventId ORDER BY test_type, id;`,
    (request) => request.input('eventId', sql.Int, eventId),
  );
  return recordset.map((row) => ({ id: row.id, type: row.test_type, date: row.test_date, questionCount: row.question_count, status: row.status, publishedAt: row.published_at }));
};

export const createTestSet = async (eventId, type, trainerNip) => {
  const existing = await query(`SELECT TOP 1 id, test_type, status FROM dbo.training_test_set WHERE event_id=@eventId AND test_type=@type ORDER BY id;`, (request) => request.input('eventId', sql.Int, eventId).input('type', sql.VarChar(20), type));
  if (existing.recordset[0]) return { id: existing.recordset[0].id, type: existing.recordset[0].test_type, status: existing.recordset[0].status, existing: true };
  const { recordset } = await query(`
    INSERT INTO dbo.training_test_set (event_id, test_type, trainer_nip, test_date, question_count)
    OUTPUT INSERTED.id, INSERTED.test_type, INSERTED.status
    VALUES (@eventId, @type, @trainerNip, CAST(SYSUTCDATETIME() AS date), 1);`,
    (request) => request.input('eventId', sql.Int, eventId).input('type', sql.VarChar(20), type).input('trainerNip', sql.NVarChar(50), trainerNip),
  );
  return { id: recordset[0].id, type: recordset[0].test_type, status: recordset[0].status };
};

export const deleteEmptyTestSet = async (testSetId) => {
  const { rowsAffected } = await query(`DELETE FROM dbo.training_test_set WHERE id=@id AND status='draft' AND NOT EXISTS (SELECT 1 FROM dbo.training_question_pg WHERE test_set_id=@id) AND NOT EXISTS (SELECT 1 FROM dbo.training_question_essay WHERE test_set_id=@id);`, (request) => request.input('id', sql.Int, testSetId));
  return (rowsAffected?.[0] ?? 0) > 0;
};

export const addMultipleChoiceQuestion = async (testSetId, input) => {
  const savedImages = [];
  try {
    const imageUrls = [];
    for (const image of [input.imageData, input.optionImages?.A, input.optionImages?.B, input.optionImages?.C, input.optionImages?.D]) {
      if (!image?.startsWith('data:')) { imageUrls.push(image || null); continue; }
      const saved = await storeQuestionImage(image, config.UPLOAD_ROOT);
      savedImages.push(saved);
      imageUrls.push(saved.url);
    }
    const [questionImage, optionA, optionB, optionC, optionD] = imageUrls;
    const { recordset } = await query(`
    INSERT INTO dbo.training_question_pg
      (test_set_id, question_no, question_text, option_a, option_b, option_c, option_d, correct_answer, image_data, option_a_image, option_b_image, option_c_image, option_d_image, point)
    SELECT @testSetId, COALESCE(MAX(question_no), 0) + 1, @questionText, @a, @b, @c, @d, @correct, @imageData, @imageA, @imageB, @imageC, @imageD, @point
    FROM dbo.training_question_pg WHERE test_set_id = @testSetId;
    UPDATE dbo.training_test_set SET question_count = (SELECT COUNT(*) FROM dbo.training_question_pg WHERE test_set_id = @testSetId) WHERE id = @testSetId;
    SELECT TOP 1 id, question_no FROM dbo.training_question_pg WHERE test_set_id = @testSetId ORDER BY id DESC;`,
    (request) => request.input('testSetId', sql.Int, testSetId).input('questionText', sql.NVarChar(2000), input.text)
      .input('a', sql.NVarChar(1000), input.a).input('b', sql.NVarChar(1000), input.b).input('c', sql.NVarChar(1000), input.c)
      .input('d', sql.NVarChar(1000), input.d).input('correct', sql.Char(1), input.correct)
      .input('imageData', sql.NVarChar(500), questionImage)
      .input('imageA', sql.NVarChar(500), optionA).input('imageB', sql.NVarChar(500), optionB)
      .input('imageC', sql.NVarChar(500), optionC).input('imageD', sql.NVarChar(500), optionD)
      .input('point', sql.Decimal(8, 2), input.point),
    );
    return recordset[0];
  } catch (error) {
    await Promise.allSettled(savedImages.map((image) => image.remove()));
    throw error;
  }
};

export const addEssayQuestion = async (testSetId, input) => {
  const { recordset } = await query(`
    INSERT INTO dbo.training_question_essay
      (test_set_id, question_no, question_text, instructions, answer_guide, image_data, max_point)
    SELECT @testSetId, COALESCE(MAX(question_no), 0) + 1, @questionText, @instructions, @answerGuide, @imageData, @maxPoint
    FROM dbo.training_question_essay WHERE test_set_id=@testSetId;
    UPDATE dbo.training_test_set SET question_count=(
      (SELECT COUNT(*) FROM dbo.training_question_pg WHERE test_set_id=@testSetId) +
      (SELECT COUNT(*) FROM dbo.training_question_essay WHERE test_set_id=@testSetId)
    ) WHERE id=@testSetId;
    SELECT TOP 1 id, question_no FROM dbo.training_question_essay WHERE test_set_id=@testSetId ORDER BY id DESC;`,
    (request) => request.input('testSetId', sql.Int, testSetId)
      .input('questionText', sql.NVarChar(2000), input.text)
      .input('instructions', sql.NVarChar(sql.MAX), input.instructions ?? null)
      .input('answerGuide', sql.NVarChar(sql.MAX), input.answerGuide ?? null)
      .input('imageData', sql.NVarChar(sql.MAX), input.imageData ?? null)
      .input('maxPoint', sql.Decimal(8, 2), input.point ?? null),
  );
  return recordset[0];
};

export const listQuestions = async (testSetId) => {
  const { recordset } = await query(`
    SELECT id, 'pg' AS type, question_no, question_text FROM dbo.training_question_pg WHERE test_set_id=@testSetId
    UNION ALL
    SELECT id, 'essay' AS type, question_no, question_text FROM dbo.training_question_essay WHERE test_set_id=@testSetId
    ORDER BY question_no;`,
    (request) => request.input('testSetId', sql.Int, testSetId),
  );
  return recordset.map((row) => ({ id: row.id, type: row.type, number: row.question_no, text: row.question_text }));
};

export const deleteQuestion = async (testSetId, type, questionId) => {
  const table = type === 'essay' ? 'training_question_essay' : 'training_question_pg';
  const { rowsAffected } = await query(`
    DELETE FROM dbo.${table} WHERE id=@questionId AND test_set_id=@testSetId AND EXISTS (
      SELECT 1 FROM dbo.training_test_set WHERE id=@testSetId AND status='draft'
    );
    UPDATE dbo.training_test_set SET question_count=(
      (SELECT COUNT(*) FROM dbo.training_question_pg WHERE test_set_id=@testSetId) +
      (SELECT COUNT(*) FROM dbo.training_question_essay WHERE test_set_id=@testSetId)
    ) WHERE id=@testSetId;`,
    (request) => request.input('testSetId', sql.Int, testSetId).input('questionId', sql.Int, questionId),
  );
  return (rowsAffected?.[0] ?? 0) > 0;
};

/*
  Score and maximum per session come from the whole test set, not only from the
  questions that were answered. Summing the points of answered rows made a blank
  answer shrink the maximum, so a participant who skipped half the paper could
  still show 100%. Essay grades count too; they used to be left out entirely.

  source: 'admin' when HR typed the sheet in (the session or any grade names a recorder),
  'self' when the participant submitted it. HR input overrides the participant's.
*/
export const getAssessmentResults = async (eventId) => {
  const result = await query(`
    WITH scored AS (
      SELECT s.id, s.phase, s.participant_nip, s.status, s.test_set_id,
        (SELECT COALESCE(SUM(g.score), 0) FROM dbo.training_answer_pg a
           JOIN dbo.training_answer_grade_pg g ON g.answer_id=a.id WHERE a.session_id=s.id)
        + (SELECT COALESCE(SUM(g.score), 0) FROM dbo.training_answer_essay a
           JOIN dbo.training_answer_grade_essay g ON g.answer_id=a.id WHERE a.session_id=s.id) AS score,
        (SELECT COALESCE(SUM(q.point), 0) FROM dbo.training_question_pg q WHERE q.test_set_id=s.test_set_id)
        + (SELECT COALESCE(SUM(q.max_point), 0) FROM dbo.training_question_essay q WHERE q.test_set_id=s.test_set_id) AS total_score,
        -- Every essay in the set needs a score. The QR form never serves essays,
        -- so a QR session stays incomplete until HR scores the paper.
        (SELECT COUNT(*) FROM dbo.training_question_essay q
           WHERE q.test_set_id=s.test_set_id AND NOT EXISTS (
             SELECT 1 FROM dbo.training_answer_essay a
             JOIN dbo.training_answer_grade_essay g ON g.answer_id=a.id
             WHERE a.session_id=s.id AND a.question_id=q.id AND g.score IS NOT NULL)) AS ungraded_essays,
        CASE WHEN s.recorded_by_nip IS NOT NULL
               OR EXISTS (SELECT 1 FROM dbo.training_answer_pg a JOIN dbo.training_answer_grade_pg g ON g.answer_id=a.id
                          WHERE a.session_id=s.id AND g.graded_by_nip IS NOT NULL)
               OR EXISTS (SELECT 1 FROM dbo.training_answer_essay a JOIN dbo.training_answer_grade_essay g ON g.answer_id=a.id
                          WHERE a.session_id=s.id AND g.graded_by_nip IS NOT NULL)
             THEN 'admin' ELSE 'self' END AS source
      FROM dbo.training_test_session s
      WHERE s.event_id=@eventId AND s.status IN ('submitted', 'locked')
    )
    SELECT sc.phase, sc.participant_nip,
      COALESCE(NULLIF(LTRIM(RTRIM(p.participant_name)), ''), LTRIM(RTRIM(h.Name)), sc.participant_nip) AS participant_name,
      sc.status, sc.score, sc.total_score, sc.ungraded_essays, sc.source
    FROM scored sc
    LEFT JOIN dbo.training_peserta_acara p ON p.event_id=@eventId AND p.participant_nip=sc.participant_nip
    LEFT JOIN dbo.hris_Employee h ON h.NIP=sc.participant_nip
    ORDER BY sc.phase, participant_name;

    SELECT s.phase, q.question_no, q.question_text,
      COUNT(a.id) AS answered_count,
      SUM(CASE WHEN g.is_correct=0 THEN 1 ELSE 0 END) AS wrong_count
    FROM dbo.training_test_session s
    JOIN dbo.training_answer_pg a ON a.session_id=s.id
    JOIN dbo.training_question_pg q ON q.id=a.question_id
    LEFT JOIN dbo.training_answer_grade_pg g ON g.answer_id=a.id
    WHERE s.event_id=@eventId
    GROUP BY s.phase, q.question_no, q.question_text
    ORDER BY s.phase, q.question_no;

    -- The manual status wins over the QR row: HR overrides what was self-recorded.
    SELECT p.participant_nip, COALESCE(NULLIF(LTRIM(RTRIM(p.participant_name)), ''), LTRIM(RTRIM(h.Name)), p.participant_nip) AS participant_name,
      CASE p.attendance_status WHEN 'present' THEN 1 WHEN 'absent' THEN 0
        ELSE CASE WHEN a.id IS NULL THEN 0 ELSE 1 END END AS attended,
      a.captured_at, a.recorded_by_nip
    FROM dbo.training_peserta_acara p
    LEFT JOIN dbo.hris_Employee h ON h.NIP=p.participant_nip
    LEFT JOIN dbo.training_absensi a ON a.event_id=p.event_id AND a.participant_nip=p.participant_nip
    WHERE p.event_id=@eventId
    ORDER BY participant_name;`,
    (request) => request.input('eventId', sql.Int, eventId),
  );
  return {
    submissions: result.recordsets[0].map((row) => ({
      phase: row.phase, nip: row.participant_nip, name: row.participant_name, status: row.status,
      score: Number(row.score), totalScore: Number(row.total_score),
      percentage: Number(row.total_score) ? Math.round((Number(row.score) / Number(row.total_score)) * 100) : null,
      // An essay waiting for HR is not a zero. The report must not average it in yet.
      complete: Number(row.ungraded_essays) === 0,
      source: row.source,
    })),
    questionStats: result.recordsets[1].map((row) => ({ phase: row.phase, number: row.question_no, text: row.question_text, answered: Number(row.answered_count), wrong: Number(row.wrong_count), wrongPercentage: row.answered_count ? Math.round((Number(row.wrong_count) / Number(row.answered_count)) * 100) : 0 })),
    attendance: result.recordsets[2].map((row) => ({ nip: row.participant_nip, name: row.participant_name, attended: Boolean(row.attended), capturedAt: row.captured_at, recordedBy: row.recorded_by_nip ?? null })),
  };
};

export const publishTestSet = async (testSetId) => {
  const { rowsAffected } = await query(`UPDATE dbo.training_test_set SET status='published', question_count=(SELECT COUNT(*) FROM dbo.training_question_pg WHERE test_set_id=@id) + (SELECT COUNT(*) FROM dbo.training_question_essay WHERE test_set_id=@id), published_at=SYSUTCDATETIME() WHERE id=@id AND (EXISTS (SELECT 1 FROM dbo.training_question_pg WHERE test_set_id=@id) OR EXISTS (SELECT 1 FROM dbo.training_question_essay WHERE test_set_id=@id));`, (request) => request.input('id', sql.Int, testSetId));
  return (rowsAffected?.[0] ?? 0) > 0;
};

const publicContext = async (token, nip) => {
  const access = await resolveQrAccess(token);
  if (!access) return null;
  const participant = await query(`
    SELECT TOP 1 participant_nip, attendance_status FROM dbo.training_peserta_acara
    WHERE event_id=@eventId AND (
      LTRIM(RTRIM(participant_nip))=LTRIM(RTRIM(@nip)) OR
      (TRY_CONVERT(bigint, LTRIM(RTRIM(participant_nip))) IS NOT NULL AND TRY_CONVERT(bigint, LTRIM(RTRIM(@nip))) IS NOT NULL AND TRY_CONVERT(bigint, LTRIM(RTRIM(participant_nip)))=TRY_CONVERT(bigint, LTRIM(RTRIM(@nip))))
    );`,
    (request) => request.input('eventId', sql.Int, access.event_id).input('nip', sql.NVarChar(50), nip),
  );
  if (!participant.recordset[0]) return { access, reason: 'PARTICIPANT_NOT_FOUND' };
  const canonicalNip = participant.recordset[0].participant_nip;
  if (access.purpose === 'attendance') {
    // HR already recorded this participant from the paper list; the QR must not change it.
    if (participant.recordset[0].attendance_status !== 'not_recorded') return { access, reason: 'ALREADY_SUBMITTED' };
    const attendance = await query(`SELECT TOP 1 id FROM dbo.training_absensi WHERE event_id=@eventId AND participant_nip=@nip;`, (request) => request.input('eventId', sql.Int, access.event_id).input('nip', sql.NVarChar(50), canonicalNip));
    return attendance.recordset[0] ? { access, reason: 'ALREADY_SUBMITTED' } : { access, participantNip: canonicalNip, testSetId: null };
  }
  if (access.purpose === 'feedback') {
    const feedback = await query(`SELECT TOP 1 id FROM dbo.training_feedback WHERE event_id=@eventId AND participant_nip=@nip;`, (request) => request.input('eventId', sql.Int, access.event_id).input('nip', sql.NVarChar(50), canonicalNip));
    return feedback.recordset[0] ? { access, reason: 'ALREADY_SUBMITTED' } : { access, participantNip: canonicalNip, testSetId: null };
  }
  const tests = await query(`SELECT TOP 1 id FROM dbo.training_test_set WHERE event_id=@eventId AND test_type IN ('pg','mixed') AND status='published' ORDER BY id DESC;`, (request) => request.input('eventId', sql.Int, access.event_id));
  if (!tests.recordset[0]) return { access, reason: 'TEST_NOT_PUBLISHED' };
  const phase = access.purpose === 'pre_test' ? 'pre' : 'post';
  const session = await query(`SELECT TOP 1 id FROM dbo.training_test_session WHERE event_id=@eventId AND test_set_id=@testSetId AND participant_nip=@nip AND phase=@phase AND status IN ('submitted','locked');`, (request) => request.input('eventId', sql.Int, access.event_id).input('testSetId', sql.Int, tests.recordset[0].id).input('nip', sql.NVarChar(50), canonicalNip).input('phase', sql.VarChar(4), phase));
  return session.recordset[0] ? { access, reason: 'ALREADY_SUBMITTED' } : { access, participantNip: canonicalNip, testSetId: tests.recordset[0].id };
};

export const getPublicAssessment = async (token, nip) => {
  const context = await publicContext(token, nip.trim());
  if (!context || context.reason) return context;
  if (context.access.purpose === 'feedback') return { ...context.access, questions: [], sessionId: null };
  const { recordset } = await query(`SELECT id, question_no, question_text, option_a, option_b, option_c, option_d, image_data, option_a_image, option_b_image, option_c_image, option_d_image FROM dbo.training_question_pg WHERE test_set_id=@testSetId ORDER BY question_no`, (request) => request.input('testSetId', sql.Int, context.testSetId));
  return { ...context.access, sessionId: null, questions: recordset.map((row) => ({ id: row.id, number: row.question_no, text: row.question_text, image: row.image_data ?? null, options: { A: row.option_a, B: row.option_b, C: row.option_c, D: row.option_d }, optionImages: { A: row.option_a_image ?? null, B: row.option_b_image ?? null, C: row.option_c_image ?? null, D: row.option_d_image ?? null } })) };
};

export const submitPublicAssessment = async (token, nip, answers) => {
  const context = await publicContext(token, nip.trim());
  if (!context || context.reason || context.access.purpose === 'feedback') return context;
  const phase = context.access.purpose === 'pre_test' ? 'pre' : 'post';
  const { recordset } = await query(`
    MERGE dbo.training_test_session AS target
    USING (SELECT @eventId event_id, @testSetId test_set_id, @nip participant_nip, @phase phase) AS source
    ON target.test_set_id=source.test_set_id AND target.participant_nip=source.participant_nip AND target.phase=source.phase
    WHEN MATCHED THEN UPDATE SET status='submitted', submitted_at=SYSUTCDATETIME()
    WHEN NOT MATCHED THEN INSERT (event_id,test_set_id,participant_nip,phase,status,started_at,submitted_at) VALUES (source.event_id,source.test_set_id,source.participant_nip,source.phase,'submitted',SYSUTCDATETIME(),SYSUTCDATETIME())
    OUTPUT INSERTED.id;`, (request) => request.input('eventId', sql.Int, context.access.event_id).input('testSetId', sql.Int, context.testSetId).input('nip', sql.NVarChar(50), nip).input('phase', sql.VarChar(4), phase));
  const sessionId = recordset[0].id;
  for (const answer of answers) {
    await query(`MERGE dbo.training_answer_pg AS target USING (SELECT @sessionId session_id,@testSetId test_set_id,@questionId question_id) s ON target.session_id=s.session_id AND target.question_id=s.question_id WHEN MATCHED THEN UPDATE SET answer=@answer,submitted_at=SYSUTCDATETIME() WHEN NOT MATCHED THEN INSERT(session_id,test_set_id,question_id,answer,submitted_at) VALUES(@sessionId,@testSetId,@questionId,@answer,SYSUTCDATETIME());`, (request) => request.input('sessionId', sql.Int, sessionId).input('testSetId', sql.Int, context.testSetId).input('questionId', sql.Int, answer.questionId).input('answer', sql.Char(1), answer.answer));
    await query(`MERGE dbo.training_answer_grade_pg AS target USING (SELECT TOP 1 a.id answer_id, CASE WHEN a.answer=q.correct_answer THEN q.point ELSE 0 END score, CASE WHEN a.answer=q.correct_answer THEN 1 ELSE 0 END is_correct FROM dbo.training_answer_pg a JOIN dbo.training_question_pg q ON q.id=a.question_id WHERE a.session_id=@sessionId AND a.question_id=@questionId) source ON target.answer_id=source.answer_id WHEN MATCHED THEN UPDATE SET score=source.score,is_correct=source.is_correct,graded_at=SYSUTCDATETIME() WHEN NOT MATCHED THEN INSERT(answer_id,score,is_correct,graded_at) VALUES(source.answer_id,source.score,source.is_correct,SYSUTCDATETIME());`, (request) => request.input('sessionId', sql.Int, sessionId).input('questionId', sql.Int, answer.questionId));
  }
  await query(`
    MERGE dbo.training_absensi WITH (HOLDLOCK) AS target
    USING (SELECT @eventId AS event_id, @nip AS participant_nip) AS source
    ON target.event_id=source.event_id AND target.participant_nip=source.participant_nip
    WHEN NOT MATCHED THEN INSERT (event_id, participant_nip, photo_path, captured_at)
      VALUES (source.event_id, source.participant_nip, 'auto-test', SYSUTCDATETIME());
    UPDATE dbo.training_peserta_acara
      SET attendance_status='present', updated_at=SYSUTCDATETIME()
      WHERE event_id=@eventId AND participant_nip=@nip AND attendance_status = 'not_recorded';`,
    (request) => request.input('eventId', sql.Int, context.access.event_id).input('nip', sql.NVarChar(50), context.participantNip));
  return { sessionId, attendanceRecorded: true };
};

export const submitFeedback = async (token, nip, entries) => {
  const context = await publicContext(token, nip.trim());
  if (!context || context.reason || context.access.purpose !== 'feedback') return context;
  for (const entry of entries) await query(`MERGE dbo.training_feedback AS target USING (SELECT @eventId event_id,@nip participant_nip,'user' feedback_type,@aspect aspect_code) s ON target.event_id=s.event_id AND target.participant_nip=s.participant_nip AND target.feedback_type=s.feedback_type AND target.aspect_code=s.aspect WHEN MATCHED THEN UPDATE SET score=@score,comment=@comment,submitted_at=SYSUTCDATETIME() WHEN NOT MATCHED THEN INSERT(event_id,participant_nip,feedback_type,aspect_code,score,comment) VALUES(@eventId,@nip,'user',@aspect,@score,@comment);`, (request) => request.input('eventId', sql.Int, context.access.event_id).input('nip', sql.NVarChar(50), nip).input('aspect', sql.NVarChar(100), entry.aspect).input('score', sql.Decimal(3, 1), entry.score).input('comment', sql.NVarChar(sql.MAX), entry.comment ?? null));
  return { saved: entries.length };
};

export const submitAttendance = async (token, nip, signatureData) => {
  const context = await publicContext(token, nip.trim());
  if (!context || context.reason || context.access.purpose !== 'attendance') return context;
  await query(`INSERT INTO dbo.training_absensi (event_id, participant_nip, photo_path, signature_data, captured_at) VALUES (@eventId, @nip, 'online-signature', @signatureData, SYSUTCDATETIME());`, (request) => request.input('eventId', sql.Int, context.access.event_id).input('nip', sql.NVarChar(50), context.participantNip).input('signatureData', sql.NVarChar(sql.MAX), signatureData));
  return { saved: true };
};

/*
  ---- Manual entry by HR (paper flow) ----

  Participants answer on paper; HR types the sheet in. The same tables hold both
  paths, and an HR entry replaces whatever the participant submitted over QR:
  the paper HR holds is the evidence of record. Every grade written here carries
  graded_by_nip, which is how an HR row is told apart from a QR one.
*/

const ESSAY_PAPER_PLACEHOLDER = '(dijawab pada lembar jawaban kertas)';

/** `run` is `query`, or a transaction-bound equivalent with the same signature. */
const findPublishedTestSet = async (run, eventId) => {
  const { recordset } = await run(`
    SELECT TOP 1 id FROM dbo.training_test_set
    WHERE event_id=@eventId AND status='published' ORDER BY id DESC;`,
    (request) => request.input('eventId', sql.Int, eventId));
  return recordset[0]?.id ?? null;
};

export const getScoreSheet = async (eventId, phase) => {
  const testSetId = await findPublishedTestSet(query, eventId);
  if (!testSetId) return null;
  const result = await query(`
    SELECT id, question_no, question_text, option_a, option_b, option_c, option_d, correct_answer, point
    FROM dbo.training_question_pg WHERE test_set_id=@testSetId ORDER BY question_no;

    SELECT id, question_no, question_text, max_point
    FROM dbo.training_question_essay WHERE test_set_id=@testSetId ORDER BY question_no;

    SELECT p.participant_nip,
      COALESCE(NULLIF(LTRIM(RTRIM(p.participant_name)), ''), LTRIM(RTRIM(h.Name)), p.participant_nip) AS participant_name,
      p.department_name, s.id AS session_id, s.status, s.submitted_at, s.recorded_by_nip
    FROM dbo.training_peserta_acara p
    LEFT JOIN dbo.hris_Employee h ON h.NIP=p.participant_nip
    LEFT JOIN dbo.training_test_session s ON s.test_set_id=@testSetId AND s.participant_nip=p.participant_nip
      AND s.phase=@phase AND s.status IN ('submitted', 'locked')
    WHERE p.event_id=@eventId
    ORDER BY participant_name;

    SELECT a.session_id, a.question_id, a.answer, g.graded_by_nip, g.graded_at
    FROM dbo.training_answer_pg a
    JOIN dbo.training_test_session s ON s.id=a.session_id
    LEFT JOIN dbo.training_answer_grade_pg g ON g.answer_id=a.id
    WHERE s.test_set_id=@testSetId AND s.phase=@phase;

    SELECT a.session_id, a.question_id, g.score, g.graded_by_nip, g.graded_at
    FROM dbo.training_answer_essay a
    JOIN dbo.training_test_session s ON s.id=a.session_id
    LEFT JOIN dbo.training_answer_grade_essay g ON g.answer_id=a.id
    WHERE s.test_set_id=@testSetId AND s.phase=@phase;`,
    (request) => request.input('testSetId', sql.Int, testSetId).input('eventId', sql.Int, eventId).input('phase', sql.VarChar(4), phase),
  );
  const [pgRows, essayRows, people, pgAnswers, essayGrades] = result.recordsets;
  const bySession = new Map();
  const entry = (sessionId) => {
    if (!bySession.has(sessionId)) bySession.set(sessionId, { pg: {}, essay: {}, recordedBy: null, recordedAt: null });
    return bySession.get(sessionId);
  };
  const noteRecorder = (target, row) => {
    if (row.graded_by_nip) { target.recordedBy = row.graded_by_nip; target.recordedAt = row.graded_at; }
  };
  for (const row of pgAnswers) { const target = entry(row.session_id); target.pg[row.question_id] = row.answer; noteRecorder(target, row); }
  for (const row of essayGrades) {
    const target = entry(row.session_id);
    target.essay[row.question_id] = row.score === null ? null : Number(row.score);
    noteRecorder(target, row);
  }
  return {
    testSetId,
    phase,
    pg: pgRows.map((row) => ({ id: row.id, number: row.question_no, text: row.question_text, options: { A: row.option_a, B: row.option_b, C: row.option_c, D: row.option_d }, correct: row.correct_answer, point: Number(row.point) })),
    essay: essayRows.map((row) => ({ id: row.id, number: row.question_no, text: row.question_text, maxPoint: row.max_point === null ? null : Number(row.max_point) })),
    participants: people.map((row) => {
      const sheet = row.session_id ? entry(row.session_id) : null;
      if (sheet && row.recorded_by_nip) { sheet.recordedBy = row.recorded_by_nip; sheet.recordedAt = row.submitted_at; }
      return {
        nip: row.participant_nip,
        name: row.participant_name,
        department: row.department_name ?? null,
        submittedAt: row.submitted_at ?? null,
        source: !sheet ? null : sheet.recordedBy ? 'admin' : 'self',
        recordedBy: sheet?.recordedBy ?? null,
        recordedAt: sheet?.recordedAt ?? null,
        answers: sheet?.pg ?? {},
        essayScores: sheet?.essay ?? {},
      };
    }),
  };
};

/**
 * Writes one participant's paper sheet, replacing any earlier answer for that
 * phase, QR or manual. A blank PG answer is stored as no row (scored 0, the
 * maximum still counts it). A blank essay score is stored as ungraded, so the
 * result reads "belum lengkap" instead of zero.
 *
 * Returns { reason } instead of throwing for the cases the route reports.
 */
export const saveManualScore = async (eventId, phase, nip, input, actorNip) => transaction(async (request) => {
  const run = (text, bind) => bind(request()).query(text);
  const testSetId = await findPublishedTestSet(run, eventId);
  if (!testSetId) return { reason: 'TEST_NOT_PUBLISHED' };

  const participant = await run('SELECT 1 AS found FROM dbo.training_peserta_acara WHERE event_id=@eventId AND participant_nip=@nip;',
    (r) => r.input('eventId', sql.Int, eventId).input('nip', sql.NVarChar(50), nip));
  if (!participant.recordset.length) return { reason: 'PARTICIPANT_NOT_FOUND' };

  const questions = await run(`
    SELECT id, 'pg' AS type, point AS max_point FROM dbo.training_question_pg WHERE test_set_id=@testSetId
    UNION ALL
    SELECT id, 'essay', max_point FROM dbo.training_question_essay WHERE test_set_id=@testSetId;`,
    (r) => r.input('testSetId', sql.Int, testSetId));
  const known = new Map(questions.recordset.map((row) => [`${row.type}:${row.id}`, row.max_point === null ? null : Number(row.max_point)]));
  for (const answer of input.pg) if (!known.has(`pg:${answer.questionId}`)) return { reason: 'QUESTION_NOT_IN_TEST' };
  for (const grade of input.essay) {
    const key = `essay:${grade.questionId}`;
    if (!known.has(key)) return { reason: 'QUESTION_NOT_IN_TEST' };
    const max = known.get(key);
    if (grade.score !== null && max !== null && grade.score > max) return { reason: 'SCORE_OUT_OF_RANGE', questionId: grade.questionId, max };
  }

  const session = await run(`
    MERGE dbo.training_test_session WITH (HOLDLOCK) AS target
    USING (SELECT @eventId event_id, @testSetId test_set_id, @nip participant_nip, @phase phase) AS source
    ON target.test_set_id=source.test_set_id AND target.participant_nip=source.participant_nip AND target.phase=source.phase
    WHEN MATCHED THEN UPDATE SET status='submitted', submitted_at=SYSUTCDATETIME(), recorded_by_nip=@actorNip
    WHEN NOT MATCHED THEN INSERT (event_id, test_set_id, participant_nip, phase, status, started_at, submitted_at, recorded_by_nip)
      VALUES (source.event_id, source.test_set_id, source.participant_nip, source.phase, 'submitted', SYSUTCDATETIME(), SYSUTCDATETIME(), @actorNip)
    OUTPUT INSERTED.id;`,
    (r) => r.input('eventId', sql.Int, eventId).input('testSetId', sql.Int, testSetId).input('nip', sql.NVarChar(50), nip).input('phase', sql.VarChar(4), phase)
      .input('actorNip', sql.NVarChar(50), actorNip));
  const sessionId = session.recordset[0].id;

  // Replace, not merge: a question left blank on the new sheet must not keep the old answer.
  const previous = await run(`
    SELECT
      (SELECT COUNT(*) FROM dbo.training_answer_pg WHERE session_id=@sessionId) AS pg_count,
      (SELECT COUNT(*) FROM dbo.training_answer_essay WHERE session_id=@sessionId) AS essay_count;
    DELETE g FROM dbo.training_answer_grade_pg g JOIN dbo.training_answer_pg a ON a.id=g.answer_id WHERE a.session_id=@sessionId;
    DELETE FROM dbo.training_answer_pg WHERE session_id=@sessionId;
    DELETE g FROM dbo.training_answer_grade_essay g JOIN dbo.training_answer_essay a ON a.id=g.answer_id WHERE a.session_id=@sessionId;
    DELETE FROM dbo.training_answer_essay WHERE session_id=@sessionId;`,
    (r) => r.input('sessionId', sql.Int, sessionId));
  const replaced = Number(previous.recordset[0].pg_count) + Number(previous.recordset[0].essay_count) > 0;

  for (const answer of input.pg) {
    if (!answer.answer) continue;
    await run(`
      DECLARE @answerId int;
      INSERT INTO dbo.training_answer_pg (session_id, test_set_id, question_id, answer, submitted_at)
      VALUES (@sessionId, @testSetId, @questionId, @answer, SYSUTCDATETIME());
      SET @answerId = SCOPE_IDENTITY();
      INSERT INTO dbo.training_answer_grade_pg (answer_id, score, is_correct, graded_by_nip, graded_at)
      SELECT @answerId, CASE WHEN q.correct_answer=@answer THEN q.point ELSE 0 END,
        CASE WHEN q.correct_answer=@answer THEN 1 ELSE 0 END, @actorNip, SYSUTCDATETIME()
      FROM dbo.training_question_pg q WHERE q.id=@questionId;`,
      (r) => r.input('sessionId', sql.Int, sessionId).input('testSetId', sql.Int, testSetId)
        .input('questionId', sql.Int, answer.questionId).input('answer', sql.Char(1), answer.answer)
        .input('actorNip', sql.NVarChar(50), actorNip));
  }
  for (const grade of input.essay) {
    await run(`
      DECLARE @answerId int;
      INSERT INTO dbo.training_answer_essay (session_id, test_set_id, question_id, answer_text, submitted_at)
      VALUES (@sessionId, @testSetId, @questionId, @placeholder, SYSUTCDATETIME());
      SET @answerId = SCOPE_IDENTITY();
      INSERT INTO dbo.training_answer_grade_essay (answer_id, score, graded_by_nip, graded_at)
      VALUES (@answerId, @score, @actorNip, SYSUTCDATETIME());`,
      (r) => r.input('sessionId', sql.Int, sessionId).input('testSetId', sql.Int, testSetId)
        .input('questionId', sql.Int, grade.questionId).input('placeholder', sql.NVarChar(200), ESSAY_PAPER_PLACEHOLDER)
        .input('score', sql.Decimal(8, 2), grade.score).input('actorNip', sql.NVarChar(50), actorNip));
  }

  await run(`
    INSERT INTO dbo.training_audit_log (actor_nip, action, entity_type, entity_id, result, metadata)
    VALUES (@actorNip, N'manual_score_recorded', N'training_test_session', CAST(@sessionId AS nvarchar(50)), 'success',
      (SELECT @eventId AS eventId, @nip AS nip, @phase AS phase, @replaced AS replacedPrevious FOR JSON PATH, WITHOUT_ARRAY_WRAPPER));`,
    (r) => r.input('actorNip', sql.NVarChar(50), actorNip).input('sessionId', sql.Int, sessionId)
      .input('eventId', sql.Int, eventId).input('nip', sql.NVarChar(50), nip).input('phase', sql.VarChar(4), phase)
      .input('replaced', sql.Bit, replaced));
  return { sessionId, replaced };
});

export const getFeedbackSheet = async (eventId) => {
  const result = await query(`
    SELECT p.participant_nip,
      COALESCE(NULLIF(LTRIM(RTRIM(p.participant_name)), ''), LTRIM(RTRIM(h.Name)), p.participant_nip) AS participant_name
    FROM dbo.training_peserta_acara p
    LEFT JOIN dbo.hris_Employee h ON h.NIP=p.participant_nip
    WHERE p.event_id=@eventId ORDER BY participant_name;

    SELECT participant_nip, aspect_code, score, comment, recorded_by_nip, submitted_at
    FROM dbo.training_feedback WHERE event_id=@eventId AND feedback_type='user';`,
    (request) => request.input('eventId', sql.Int, eventId));
  const [people, rows] = result.recordsets;
  return people.map((person) => {
    const own = rows.filter((row) => row.participant_nip === person.participant_nip);
    return {
      nip: person.participant_nip,
      name: person.participant_name,
      source: own.length === 0 ? null : own.some((row) => row.recorded_by_nip) ? 'admin' : 'self',
      recordedBy: own.find((row) => row.recorded_by_nip)?.recorded_by_nip ?? null,
      scores: Object.fromEntries(own.map((row) => [row.aspect_code, row.score === null ? null : Number(row.score)])),
      comment: own.find((row) => row.comment)?.comment ?? null,
    };
  });
};

/** Replaces one participant's feedback form with what HR copied from paper. */
export const saveManualFeedback = async (eventId, nip, entries, comment, actorNip) => transaction(async (request) => {
  const run = (text, bind) => bind(request()).query(text);
  const participant = await run('SELECT 1 AS found FROM dbo.training_peserta_acara WHERE event_id=@eventId AND participant_nip=@nip;',
    (r) => r.input('eventId', sql.Int, eventId).input('nip', sql.NVarChar(50), nip));
  if (!participant.recordset.length) return { reason: 'PARTICIPANT_NOT_FOUND' };
  await run(`DELETE FROM dbo.training_feedback WHERE event_id=@eventId AND participant_nip=@nip AND feedback_type='user';`,
    (r) => r.input('eventId', sql.Int, eventId).input('nip', sql.NVarChar(50), nip));
  for (const entry of entries) {
    await run(`
      INSERT INTO dbo.training_feedback (event_id, participant_nip, feedback_type, aspect_code, score, comment, recorded_by_nip)
      VALUES (@eventId, @nip, 'user', @aspect, @score, @comment, @actorNip);`,
      (r) => r.input('eventId', sql.Int, eventId).input('nip', sql.NVarChar(50), nip)
        .input('aspect', sql.NVarChar(100), entry.aspect).input('score', sql.Decimal(3, 1), entry.score)
        .input('comment', sql.NVarChar(sql.MAX), comment || null).input('actorNip', sql.NVarChar(50), actorNip));
  }
  await run(`
    INSERT INTO dbo.training_audit_log (actor_nip, action, entity_type, entity_id, result, metadata)
    VALUES (@actorNip, N'manual_feedback_recorded', N'training_feedback', CONCAT(@eventId, N':', @nip), 'success', NULL);`,
    (r) => r.input('actorNip', sql.NVarChar(50), actorNip).input('eventId', sql.Int, eventId).input('nip', sql.NVarChar(50), nip));
  return { saved: entries.length };
});
