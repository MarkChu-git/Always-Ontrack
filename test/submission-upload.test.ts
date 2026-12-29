import { afterEach, beforeEach, test } from 'bun:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AgentProtocolError } from '../src/lib/agent-protocol.js';
import { OnTrackApiClient } from '../src/lib/api.js';
import { OnTrackHttpError } from '../src/lib/auth.js';
import { applySubmissionUpload } from '../src/lib/submission-upload.js';

/**
 * An upload cannot be taken back, so what OnTrack answered decides what the
 * caller hears, and a journal that cannot be written must neither hide that
 * answer nor let the same upload go out twice.
 */

const session = {
  baseUrl: 'https://ontrack.example.test/api',
  username: 'student1',
  authToken: 'token-123',
  user: { username: 'student1' },
  savedAt: '2026-08-01T00:00:00.000Z',
  source: 'browser-sso',
} as const;

const originalFetch = globalThis.fetch;
const originalConfigHome = process.env.XDG_CONFIG_HOME;
let root = '';

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'ontrack-upload-'));
  process.env.XDG_CONFIG_HOME = root;
  await writeFile(join(root, 'report.pdf'), '%PDF-1.4\n');
});

afterEach(async () => {
  globalThis.fetch = originalFetch;
  if (originalConfigHome === undefined) delete process.env.XDG_CONFIG_HOME;
  else process.env.XDG_CONFIG_HOME = originalConfigHome;
  await rm(root, { recursive: true, force: true });
});

const journal = () => join(root, 'ontrack-cli', 'executions');

/** Another process holds the record from the moment the files arrive. */
async function blockJournal(): Promise<void> {
  const record = (await readdir(journal())).find((name) => name.endsWith('.json'))!;
  await mkdir(join(journal(), record.replace('.json', '.lock')));
}

/** A server with one task. Returns how many uploads reached it. */
function serve(answer: () => Response | Promise<Response>): () => number {
  let uploads = 0;
  const unit = { id: 3, code: 'FIT1000' };
  const reads: Record<string, unknown> = {
    '/projects': [{ id: 5, unit, target_grade: 0 }],
    '/projects/5': { id: 5, unit, unit_id: 3, target_grade: 0, tasks: [] },
    '/units/3': {
      ...unit,
      task_definitions: [
        {
          id: 11,
          abbreviation: 'T1',
          name: 'Report',
          target_grade: 0,
          upload_requirements: [{ key: 'file0', name: 'Report', type: 'document' }],
        },
      ],
    },
  };
  globalThis.fetch = (async (input: URL | RequestInfo, init?: RequestInit) => {
    if (init?.method === 'POST') {
      uploads += 1;
      await blockJournal();
      return answer();
    }
    const path = new URL(String(input)).pathname.replace('/api', '');
    return path in reads
      ? Response.json(reads[path])
      : Response.json({ error: 'not found' }, { status: 404 });
  }) as typeof fetch;
  return () => uploads;
}

const upload = () =>
  applySubmissionUpload(new OnTrackApiClient(session.baseUrl), session, {
    selector: { projectId: 5, taskDefinitionId: 11 },
    mode: 'upload',
    files: [{ path: join(root, 'report.pdf') }],
    allowExternalFile: true,
    confirm: true,
    idempotencyKey: 'tui:1',
  });

const outcomeUnknown = (error: unknown) =>
  error instanceof AgentProtocolError && error.code === 'IDEMPOTENCY_OUTCOME_UNKNOWN';

for (const [answered, answer, check] of [
  [
    'an accepted upload is a success',
    () => Response.json({ id: 900, status: 'ready_for_feedback' }, { status: 201 }),
    async () => assert.equal((await upload()).kind, 'completed'),
  ],
  [
    'a refused upload is a refusal',
    () => Response.json({ error: 'closed' }, { status: 403 }),
    () =>
      assert.rejects(
        upload,
        (error: unknown) => error instanceof OnTrackHttpError && error.status === 403,
      ),
  ],
  [
    'an upload without an answer stays unknown',
    () => Promise.reject(new TypeError('connection lost')),
    () => assert.rejects(upload, outcomeUnknown),
  ],
] as const) {
  test(`${answered} although the journal could not be written, and is not sent again`, async () => {
    const uploads = serve(answer);
    await check();
    await assert.rejects(upload);
    for (const name of await readdir(journal())) {
      if (name.endsWith('.lock')) await rm(join(journal(), name), { recursive: true });
    }
    await assert.rejects(upload, outcomeUnknown);
    assert.equal(uploads(), 1);
  });
}
