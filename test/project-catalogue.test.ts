import assert from 'node:assert/strict';
import { test } from 'bun:test';
import type { OnTrackApiClient } from '../src/lib/api.js';
import { OnTrackHttpError } from '../src/lib/auth.js';
import { AGENT_REMOTE_READ_CONCURRENCY } from '../src/lib/async-pool.js';
import { loadProjectsWithTaskMetadata } from '../src/lib/project-catalogue.js';
import type { ProjectSummary, SessionData, UnitSummary } from '../src/lib/types.js';

const session = {} as SessionData;

/** An API whose reads resolve one turn later, recording what was in flight together. */
function fakeApi(
  overview: ProjectSummary[],
  detail: (id: number) => ProjectSummary,
  unit: (id: number) => UnitSummary = (id) => ({ id, code: `U${id}` }) as UnitSummary,
) {
  const rounds: string[][] = [];
  let inFlight = 0;
  let peak = 0;
  const read = async <T>(name: string, value: () => T): Promise<T> => {
    if (inFlight === 0) rounds.push([]);
    rounds.at(-1)!.push(name);
    inFlight += 1;
    peak = Math.max(peak, inFlight);
    await Bun.sleep(1);
    inFlight -= 1;
    return value();
  };
  const listProjects = () => read('projects', () => overview);
  const getProject = (_: SessionData, id: number) => read(`project ${id}`, () => detail(id));
  const getUnit = (_: SessionData, id: number) => read(`unit ${id}`, () => unit(id));
  const api = {
    listProjects,
    getProject,
    getUnit,
    listProjectsForAgent: listProjects,
    getProjectForAgent: getProject,
    getUnitForAgent: getUnit,
  } as unknown as OnTrackApiClient;
  return { api, rounds, peak: () => peak };
}

const project = (id: number, unitId?: number): ProjectSummary =>
  ({ id, ...(unitId === undefined ? {} : { unit_id: unitId }), tasks: [] }) as ProjectSummary;

test('units the overview names are read in the same round trip as project details', async () => {
  const { api, rounds } = fakeApi([project(1, 10), project(2, 20)], (id) => project(id, id * 10));
  const loaded = await loadProjectsWithTaskMetadata(api, session);
  assert.deepEqual(rounds, [['projects'], ['project 1', 'project 2', 'unit 10', 'unit 20']]);
  assert.deepEqual(
    loaded.map(({ unit }) => unit?.code),
    ['U10', 'U20'],
  );
});

test('a unit only the project detail names is read afterwards and wins over the overview', async () => {
  const { api, rounds } = fakeApi([project(1), project(2, 20)], (id) => project(id, id * 10 + 1));
  const loaded = await loadProjectsWithTaskMetadata(api, session);
  assert.deepEqual(rounds.flat(), [
    'projects',
    'project 1',
    'project 2',
    'unit 20',
    'unit 11',
    'unit 21',
  ]);
  assert.deepEqual(
    loaded.map(({ unit }) => unit?.code),
    ['U11', 'U21'],
  );
});

test('a failed read of a unit no project ended up in does not fail a strict load', async () => {
  const { api } = fakeApi(
    [project(1, 99)],
    () => project(1, 10),
    (id) => {
      if (id === 99) throw new Error('stale unit');
      return { id, code: `U${id}` } as UnitSummary;
    },
  );
  const [loaded] = await loadProjectsWithTaskMetadata(api, session, {}, { strictMetadata: true });
  assert.equal(loaded?.unit?.code, 'U10');
});

test('the Agent transport keeps details and units together under its concurrency ceiling', async () => {
  const overview = Array.from({ length: 12 }, (_, index) => project(index + 1, index + 101));
  const { api, peak } = fakeApi(overview, (id) => project(id, id + 100));
  const loaded = await loadProjectsWithTaskMetadata(api, session, {}, { agentTransport: true });
  assert.equal(peak(), AGENT_REMOTE_READ_CONCURRENCY);
  assert.equal(loaded.at(-1)?.unit?.code, 'U112');
});

for (const agentTransport of [false, true]) {
  test(`an expired session fails the load without waiting for units (agent: ${agentTransport})`, async () => {
    const abandoned: number[] = [];
    const expired = async () => {
      throw new OnTrackHttpError(401, 'expired');
    };
    // Answers only when the load gives up on it.
    const hangingUnit = (_: SessionData, id: number, signal?: AbortSignal) =>
      new Promise<UnitSummary>((_resolve, reject) =>
        signal?.addEventListener('abort', () => {
          abandoned.push(id);
          reject(new Error('aborted'));
        }),
      );
    const overview = async () => [project(1, 10), project(2, 20)];
    const api = {
      listProjects: overview,
      getProject: expired,
      getUnit: hangingUnit,
      listProjectsForAgent: overview,
      getProjectForAgent: expired,
      getUnitForAgent: hangingUnit,
    } as unknown as OnTrackApiClient;
    await assert.rejects(
      loadProjectsWithTaskMetadata(api, session, {}, { agentTransport }),
      /expired/,
    );
    assert.deepEqual(abandoned, [10, 20]);
  });
}
