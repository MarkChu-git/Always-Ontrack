/**
 * Regression tests for places where this client disagreed with upstream
 * Doubtfire 11.1.x. Each test cites the upstream rule it pins; see
 * docs/upstream-compatibility.md for the full comparison.
 */
import { afterEach, test } from 'bun:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OnTrackApiClient } from '../src/lib/api.js';
import { applySubmissionUpload } from '../src/lib/submission-upload.js';
import { STUDENT_STATUS_TRIGGERS, type SessionData } from '../src/lib/types.js';
import { isCurrentUnit, teachingPeriodActivity } from '../src/tui/data';

const originalFetch = globalThis.fetch;
const session: SessionData = {
  baseUrl: 'https://ontrack.example.test/api',
  username: 'student1',
  authToken: 'token-123',
  savedAt: '2026-03-11T00:00:00.000Z',
  user: { id: 1, username: 'student1' },
};

interface Recorded {
  method: string;
  path: string;
  headers: Headers;
  body: BodyInit | null | undefined;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function stubFetch(handler: (request: Recorded) => Response): Recorded[] {
  const calls: Recorded[] = [];
  globalThis.fetch = (async (input: URL | RequestInfo, init?: RequestInit) => {
    const url = new URL(String(input));
    const request: Recorded = {
      method: init?.method ?? 'GET',
      path: `${url.pathname.replace(/^\/api/, '')}${url.search}`,
      headers: new Headers(init?.headers),
      body: init?.body,
    };
    calls.push(request);
    return handler(request);
  }) as typeof fetch;
  return calls;
}

afterEach(() => {
  globalThis.fetch = originalFetch;
});

// doubtfire-web src/app/api/models/unit.ts `isActive`:
//   this.active && (!this.teachingPeriod || this.teachingPeriod.active)
// doubtfire-api app/models/teaching_period.rb `active?`: active_until > now,
// which stays true after end_date "so that end of semester marking can finish".
test('a unit past its end date stays current while its teaching period is still active', () => {
  const today = '2026-11-20';
  const periods = teachingPeriodActivity([
    { id: 7, end_date: '2026-11-06', active_until: '2026-12-04T00:00:00.000Z', active: true },
    { id: 6, end_date: '2026-06-05', active_until: '2026-07-03T00:00:00.000Z', active: false },
  ]);
  const marking = { id: 1, active: true, teaching_period_id: 7, end_date: '2026-11-06' };
  assert.equal(isCurrentUnit(marking, today, periods), true);
  assert.equal(
    isCurrentUnit(
      { id: 2, active: true, teaching_period_id: 6, end_date: '2026-06-05' },
      today,
      periods,
    ),
    false,
  );
  // Upstream shows a unit without a teaching period for as long as it is active.
  assert.equal(
    isCurrentUnit({ id: 3, active: true, end_date: '2026-06-05' }, today, periods),
    true,
  );
  assert.equal(
    isCurrentUnit({ id: 4, active: false, teaching_period_id: 7 }, today, periods),
    false,
  );
  // A period the list does not describe falls back to the end-date heuristic.
  assert.equal(
    isCurrentUnit({ id: 5, teaching_period_id: 99, end_date: '2026-06-05' }, today, periods),
    false,
  );
});

test('teachingPeriodActivity ignores malformed rows and non-array bodies', () => {
  assert.equal(teachingPeriodActivity(null), undefined);
  assert.equal(teachingPeriodActivity('<html></html>'), undefined);
  assert.deepEqual(
    [
      ...(teachingPeriodActivity([
        { id: 1, active: true },
        { id: 'x', active: true },
        { id: 2 },
        null,
      ]) ?? []),
    ],
    [[1, true]],
  );
});

test('listTeachingPeriods reads the public upstream route without credentials', async () => {
  const calls = stubFetch(() => json([{ id: 1, active: true }]));
  const periods = await new OnTrackApiClient(session.baseUrl).listTeachingPeriods();
  assert.deepEqual(periods, [{ id: 1, active: true }]);
  assert.equal(calls[0]?.method, 'GET');
  assert.equal(calls[0]?.path, '/teaching_periods');
  assert.equal(calls[0]?.headers.get('Auth-Token'), null);
});

// doubtfire-api app/api/authentication_api.rb `delete '/auth'`: the refresh
// token is destroyed only when the request carries the refresh_token cookie.
test('signOut presents the stored refresh cookie so the server revokes it', async () => {
  const calls = stubFetch(() => json(null));
  await new OnTrackApiClient(session.baseUrl).signOut(session, {
    username: 'student1',
    refreshToken: 'refresh;\r\n-abc',
  });
  assert.equal(calls[0]?.method, 'DELETE');
  assert.equal(calls[0]?.path, '/auth?remember=false');
  assert.equal(calls[0]?.headers.get('Auth-Token'), 'token-123');
  assert.equal(calls[0]?.headers.get('Username'), 'student1');
  assert.equal(calls[0]?.headers.get('Cookie'), 'refresh_token=refresh-abc; username=student1');
});

test('signOut without a stored refresh cookie sends no Cookie header', async () => {
  const calls = stubFetch(() => json(null));
  await new OnTrackApiClient(session.baseUrl).signOut(session);
  assert.equal(calls[0]?.headers.get('Cookie'), null);
});

// doubtfire-web e941b1b "handle null settings response on sign-in": a JSON
// `null` body on a sign-in bootstrap read must not crash the client.
test('getAuthMethod turns a null or non-object body into an empty method record', async () => {
  for (const body of [null, 'Request Rejected', ['saml']]) {
    stubFetch(() => json(body));
    assert.deepEqual(await new OnTrackApiClient(session.baseUrl).getAuthMethod(), {});
  }
  stubFetch(() => json({ method: 'saml', redirect_to: 'https://idp.example.test/sso' }));
  assert.deepEqual(await new OnTrackApiClient(session.baseUrl).getAuthMethod(), {
    method: 'saml',
    redirect_to: 'https://idp.example.test/sso',
  });
});

function portfolioOnlyBackend(calls: { uploads: FormData[]; comments: number }) {
  const definition = {
    id: 11,
    abbreviation: 'D1',
    name: 'Portfolio task',
    target_grade: 0,
    upload_requirements: [{ key: 'file0', name: 'Report', type: 'document' }],
    assess_in_portfolio_only: true,
  };
  return (request: Recorded): Response => {
    if (request.method === 'GET' && request.path === '/projects') {
      return json([{ id: 5, unit: { id: 3, code: 'FIT1000' }, target_grade: 0 }]);
    }
    if (request.method === 'GET' && request.path === '/projects/5') {
      return json({
        id: 5,
        unit: { id: 3, code: 'FIT1000' },
        unit_id: 3,
        target_grade: 0,
        tasks: [],
      });
    }
    if (request.method === 'GET' && request.path === '/units/3') {
      return json({ id: 3, code: 'FIT1000', task_definitions: [definition] });
    }
    if (request.method === 'POST' && request.path.endsWith('/submission')) {
      const form = request.body as FormData;
      calls.uploads.push(form);
      // portfolio_evidence_api.rb: 422 unless a comment travels with the files.
      const comment = form.get('comment');
      if (typeof comment !== 'string' || !comment.trim()) {
        return json(
          { error: 'Please provide a comment requesting specific feedback on your submission.' },
          422,
        );
      }
      return json({ id: 900, task_definition_id: 11, status: 'ready_for_feedback' }, 201);
    }
    if (request.method === 'GET' && request.path.endsWith('/submission_details')) {
      return json({
        has_pdf: false,
        processing_pdf: true,
        submission_date: '2026-08-01T00:00:00.000Z',
        task_status: 'ready_for_feedback',
      });
    }
    if (request.method === 'POST' && request.path.endsWith('/comments')) {
      calls.comments += 1;
      return json({ id: 1, comment: 'x' }, 201);
    }
    return json({ error: `unexpected ${request.method} ${request.path}` }, 500);
  };
}

async function withEvidenceFile<T>(run: (path: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'ontrack-upstream-'));
  try {
    const path = join(dir, 'report.pdf');
    await writeFile(path, '%PDF-1.4\n');
    return await run(path);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// doubtfire-api app/api/submission/portfolio_evidence_api.rb:
//   if task_definition.assess_in_portfolio_only && comment.blank? && trigger == 'ready_for_feedback' -> 422
test('a portfolio-only task upload carries its comment in the submission request', async () => {
  const seen = { uploads: [] as FormData[], comments: 0 };
  stubFetch(portfolioOnlyBackend(seen));
  const outcome = await withEvidenceFile((path) =>
    applySubmissionUpload(new OnTrackApiClient(session.baseUrl), session, {
      selector: { projectId: 5, taskDefinitionId: 11 },
      mode: 'upload',
      files: [{ path }],
      allowExternalFile: true,
      comment: 'Please check my reasoning in section 2.',
      confirm: true,
    }),
  );
  assert.equal(outcome.kind, 'completed');
  assert.equal(seen.uploads.length, 1);
  assert.equal(seen.uploads[0]?.get('comment'), 'Please check my reasoning in section 2.');
  // The server stored the comment with the submission; a second post would duplicate it.
  assert.equal(seen.comments, 0);
  assert.deepEqual(outcome.kind === 'completed' ? outcome.output.comment : null, {
    status: 'sent_with_submission',
  });
});

test('a portfolio-only task upload without a comment is refused before dispatch', async () => {
  const seen = { uploads: [] as FormData[], comments: 0 };
  stubFetch(portfolioOnlyBackend(seen));
  await withEvidenceFile((path) =>
    assert.rejects(
      () =>
        applySubmissionUpload(new OnTrackApiClient(session.baseUrl), session, {
          selector: { projectId: 5, taskDefinitionId: 11 },
          mode: 'upload',
          files: [{ path }],
          allowExternalFile: true,
          confirm: true,
        }),
      /requires a comment/i,
    ),
  );
  assert.equal(seen.uploads.length, 0);
});

test('a need_help upload to a portfolio-only task needs no comment, as upstream allows', async () => {
  const seen = { uploads: [] as FormData[], comments: 0 };
  const backend = portfolioOnlyBackend(seen);
  stubFetch((request) =>
    request.method === 'POST' && request.path.endsWith('/submission')
      ? (seen.uploads.push(request.body as FormData), json({ id: 900, status: 'need_help' }, 201))
      : backend(request),
  );
  const outcome = await withEvidenceFile((path) =>
    applySubmissionUpload(new OnTrackApiClient(session.baseUrl), session, {
      selector: { projectId: 5, taskDefinitionId: 11 },
      mode: 'upload',
      files: [{ path }],
      allowExternalFile: true,
      trigger: 'need_help',
      confirm: true,
    }),
  );
  assert.equal(outcome.kind, 'completed');
  assert.equal(seen.uploads[0]?.get('comment'), null);
});

// doubtfire-web e809c9f "handle WAF HTML responses before entity mapping".
test('an HTML page answered with 200 is rejected instead of being returned as API data', async () => {
  const page = '<!DOCTYPE html><html><body>Request Rejected. Support ID: 1234</body></html>';
  stubFetch(() => new Response(page, { status: 200, headers: { 'content-type': 'text/html' } }));
  const client = new OnTrackApiClient(session.baseUrl);
  await assert.rejects(() => client.listProjects(session), { name: 'InvalidJsonResponseError' });
  await assert.rejects(() => client.updateTaskStatus(session, 5, 11, 'working_on_it'), {
    name: 'InvalidJsonResponseError',
  });
});

test('an intercepted status write is an unknown outcome, never a silent success', async () => {
  const { applyStudentStatusTrigger } = await import('../src/lib/set-task-status.js');
  stubFetch(
    () =>
      new Response('<html><body>blocked</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      }),
  );
  const outcome = await applyStudentStatusTrigger(new OnTrackApiClient(session.baseUrl), session, {
    projectId: 5,
    taskDefinitionId: 11,
    trigger: 'working_on_it',
    before: 'not_started',
  });
  assert.equal(outcome.kind, 'unknown');
});

// --- Snapshot-driven checks -------------------------------------------------
// test/fixtures/upstream/11.1.x/snapshot.json is extracted from the upstream
// sources by scripts/upstream/extract-entities.ts. These tests fail when this
// client starts calling a route, or accepting a status, upstream does not have.

const snapshot = JSON.parse(
  readFileSync(new URL('./fixtures/upstream/11.1.x/snapshot.json', import.meta.url), 'utf8'),
) as {
  routes: Array<{ verb: string; path: string }>;
  taskStatus: { keys: string[]; studentTriggers: string[] };
  auth: { refreshCookieNames: string[] };
};

test('every API path the client builds exists upstream', () => {
  const source = readFileSync(new URL('../src/lib/api.ts', import.meta.url), 'utf8');
  const ours = [...source.matchAll(/withApiPath\(this\.baseUrl, [`']([^`']+)[`']/g)].map((match) =>
    match[1]!.split('?', 1)[0]!.replace(/\$\{[^}]+\}/g, ':param'),
  );
  assert.ok(ours.length >= 15, 'the path extraction regex no longer matches api.ts');
  const upstream = snapshot.routes.map((route) => route.path.replace(/:[a-z_]+/g, ':param'));
  for (const path of new Set(ours)) {
    assert.ok(upstream.includes(`/${path}`), `no upstream route for /${path}`);
  }
});

test('the statuses a student can set are statuses upstream lets a student trigger', () => {
  for (const trigger of STUDENT_STATUS_TRIGGERS) {
    assert.ok(snapshot.taskStatus.studentTriggers.includes(trigger), trigger);
  }
});

test('the refresh cookie pair uses the upstream cookie names', async () => {
  const seen: string[] = [];
  const api = new OnTrackApiClient('http://127.0.0.1:9/api');
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
    seen.push(String(new Headers(init?.headers).get('cookie')));
    return new Response('{}', { status: 419 });
  }) as typeof fetch;
  try {
    await api.refreshAccessTokenWithCookieCapture({ username: 'u', refreshToken: 't' });
  } finally {
    globalThis.fetch = realFetch;
  }
  for (const name of snapshot.auth.refreshCookieNames) {
    assert.ok(
      (seen[0] ?? '').split('; ').some((pair) => pair.startsWith(`${name}=`)),
      name,
    );
  }
});

// doubtfire-api e28b2a9 (11.1.0-41) "expose the submission file size limit in
// settings": `GET /settings` carries `maxSubmissionFileSize`, the per-file
// limit task.rb enforces with a 403 after the body has been received.
test('getMaxSubmissionFileSize reads the limit and ignores anything that is not one', async () => {
  const read = (body: unknown) => {
    stubFetch(() => json(body));
    return new OnTrackApiClient(session.baseUrl).getMaxSubmissionFileSize();
  };
  assert.equal(
    await read({ externalName: 'OnTrack', maxSubmissionFileSize: 10_000_000 }),
    10_000_000,
  );
  for (const body of [
    null,
    'Request Rejected',
    {},
    { maxSubmissionFileSize: '10000000' },
    { maxSubmissionFileSize: 0 },
    { maxSubmissionFileSize: -5 },
    { maxSubmissionFileSize: 1.5 },
  ]) {
    assert.equal(await read(body), undefined, JSON.stringify(body));
  }
});

function withSizeLimit(limit: unknown, calls: { uploads: FormData[]; comments: number }) {
  const backend = portfolioOnlyBackend(calls);
  return (request: Recorded): Response =>
    request.method === 'GET' && request.path === '/settings'
      ? json({ externalName: 'OnTrack', maxSubmissionFileSize: limit })
      : backend(request);
}

const submitEvidence = (path: string, confirm: boolean) =>
  applySubmissionUpload(new OnTrackApiClient(session.baseUrl), session, {
    selector: { projectId: 5, taskDefinitionId: 11 },
    mode: 'upload',
    files: [{ path }],
    allowExternalFile: true,
    comment: 'Please check section 2.',
    confirm,
  });

test('a file over the server limit is refused before any byte of it is sent', async () => {
  for (const confirm of [true, false]) {
    const seen = { uploads: [] as FormData[], comments: 0 };
    stubFetch(withSizeLimit(8, seen)); // the evidence file is 9 bytes
    await assert.rejects(
      () => withEvidenceFile((path) => submitEvidence(path, confirm)),
      /is 9 bytes; this OnTrack accepts at most 8 bytes per file/,
    );
    assert.equal(seen.uploads.length, 0);
  }
});

test('a file at the limit, and a server that states no limit, both upload', async () => {
  for (const limit of [9, undefined]) {
    const seen = { uploads: [] as FormData[], comments: 0 };
    stubFetch(withSizeLimit(limit, seen));
    const outcome = await withEvidenceFile((path) => submitEvidence(path, true));
    assert.equal(outcome.kind, 'completed');
    assert.equal(seen.uploads.length, 1);
  }
  // A server from before 11.1.0-41 has no usable /settings answer at all.
  const seen = { uploads: [] as FormData[], comments: 0 };
  stubFetch(portfolioOnlyBackend(seen)); // answers /settings with 500
  assert.equal((await withEvidenceFile((path) => submitEvidence(path, true))).kind, 'completed');
});
