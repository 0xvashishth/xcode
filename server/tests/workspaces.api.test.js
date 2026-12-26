import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { testApp, signupAgent, fakeRunner } from './helpers.js';
import { applyOverrides } from '../src/routes/workspaces.js';

describe('applyOverrides', () => {
  const files = [{ path: 'a.py', content: '1' }, { path: 'b.py', content: '2' }];
  it('replaces content for known files only', () => {
    expect(applyOverrides(files, undefined)).toBe(files);
    expect(applyOverrides(files, null)).toBe(files);
    expect(applyOverrides(files, { 'b.py': 'new' })).toEqual([{ path: 'a.py', content: '1' }, { path: 'b.py', content: 'new' }]);
    expect(() => applyOverrides(files, [])).toThrow(/object/);
    expect(() => applyOverrides(files, { 'a.py': 3 })).toThrow(/string/);
    expect(() => applyOverrides(files, { 'zzz.py': 'x' })).toThrow(/not a file/);
  });
});

describe('workspaces API', () => {
  let app;
  let alice;
  let bob;

  beforeEach(async () => {
    ({ app } = testApp());
    alice = await signupAgent(app);
    bob = await signupAgent(app, { username: 'bob', email: 'bob@example.com' });
  });

  it('requires authentication', async () => {
    expect((await request(app).get('/api/workspaces')).status).toBe(401);
    expect((await request(app).post('/api/workspaces').send({ name: 'x' })).status).toBe(401);
    expect((await request(app).get('/api/workspaces/templates')).status).toBe(401);
  });

  it('lists templates', async () => {
    const res = await alice.agent.get('/api/workspaces/templates');
    expect(res.status).toBe(200);
    expect(res.body.templates.find((t) => t.id === 'python')).toMatchObject({ entry: 'main.py', files: ['main.py', 'utils/__init__.py', 'utils/math_helpers.py'] });
  });

  it('creates, lists, reads, updates and deletes workspaces', async () => {
    const created = await alice.agent.post('/api/workspaces').send({ name: 'Proj', template: 'javascript' });
    expect(created.status).toBe(201);
    expect(created.body.tree.map((n) => n.path)).toEqual(['lib', 'index.js']);
    const id = created.body.id;

    expect((await alice.agent.get('/api/workspaces')).body.workspaces).toHaveLength(1);
    expect((await bob.agent.get('/api/workspaces')).body.workspaces).toHaveLength(0);
    expect((await alice.agent.get(`/api/workspaces/${id}`)).body.name).toBe('Proj');
    expect((await alice.agent.patch(`/api/workspaces/${id}`).send({ name: 'Renamed' })).body.name).toBe('Renamed');
    expect((await alice.agent.delete(`/api/workspaces/${id}`)).body).toEqual({ id });
    expect((await alice.agent.get(`/api/workspaces/${id}`)).status).toBe(404);
    expect((await alice.agent.post('/api/workspaces').send({})).status).toBe(400);
  });

  it('isolates workspaces between users (404, never 403, to avoid leaking ids)', async () => {
    const { body: ws } = await alice.agent.post('/api/workspaces').send({ name: 'Secret', template: 'python' });
    const attempts = [
      bob.agent.get(`/api/workspaces/${ws.id}`),
      bob.agent.patch(`/api/workspaces/${ws.id}`).send({ name: 'pwned' }),
      bob.agent.delete(`/api/workspaces/${ws.id}`),
      bob.agent.get(`/api/workspaces/${ws.id}/files?path=main.py`),
      bob.agent.put(`/api/workspaces/${ws.id}/files`).send({ path: 'main.py', content: 'evil' }),
      bob.agent.post(`/api/workspaces/${ws.id}/folders`).send({ path: 'x' }),
      bob.agent.post(`/api/workspaces/${ws.id}/files/move`).send({ from: 'main.py', to: 'y.py' }),
      bob.agent.delete(`/api/workspaces/${ws.id}/files?path=main.py`),
      bob.agent.post(`/api/workspaces/${ws.id}/run`).send({}),
      bob.agent.post(`/api/workspaces/${ws.id}/lint`).send({ path: 'main.py' }),
    ];
    for (const res of await Promise.all(attempts)) expect(res.status).toBe(404);
    expect((await alice.agent.get(`/api/workspaces/${ws.id}/files?path=main.py`)).body.content).not.toBe('evil');
  });

  it('manages files and folders', async () => {
    const { body: ws } = await alice.agent.post('/api/workspaces').send({ name: 'Files' });
    const saved = await alice.agent.put(`/api/workspaces/${ws.id}/files`).send({ path: 'src/main.py', content: 'print(1)' });
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ path: 'src/main.py', content: 'print(1)' });
    expect((await alice.agent.get(`/api/workspaces/${ws.id}/files?path=src/main.py`)).body.content).toBe('print(1)');
    expect((await alice.agent.get(`/api/workspaces/${ws.id}/files?path=src/none.py`)).status).toBe(404);
    expect((await alice.agent.get(`/api/workspaces/${ws.id}/files`)).status).toBe(400);

    const folder = await alice.agent.post(`/api/workspaces/${ws.id}/folders`).send({ path: 'src/pkg' });
    expect(folder.status).toBe(201);
    expect((await alice.agent.post(`/api/workspaces/${ws.id}/folders`).send({ path: 'src/pkg' })).status).toBe(409);

    const moved = await alice.agent.post(`/api/workspaces/${ws.id}/files/move`).send({ from: 'src', to: 'app' });
    expect(moved.body.path).toBe('app');
    expect((await alice.agent.get(`/api/workspaces/${ws.id}`)).body.files.map((f) => f.path)).toEqual(['app', 'app/main.py', 'app/pkg']);

    expect((await alice.agent.put(`/api/workspaces/${ws.id}/files`).send({ path: '../../etc/passwd', content: '' })).status).toBe(400);
    expect((await alice.agent.put(`/api/workspaces/${ws.id}/files`).send({ path: 'app', content: '' })).status).toBe(409);

    const removed = await alice.agent.delete(`/api/workspaces/${ws.id}/files?path=app`);
    expect(removed.body.removed).toEqual(['app', 'app/main.py', 'app/pkg']);
    expect((await alice.agent.get(`/api/workspaces/${ws.id}`)).body.files).toEqual([]);
  });

  it('runs and lints a project, with unsaved overrides', async () => {
    const { body: ws } = await alice.agent.post('/api/workspaces').send({ name: 'Run', template: 'python' });
    const run = await alice.agent.post(`/api/workspaces/${ws.id}/run`).send({ stdin: 'in' });
    expect(run.status).toBe(200);
    expect(run.body.stdout).toMatch(/^ran main.py \(3 files\) \d+:in$/);
    expect((await alice.agent.get('/api/stats')).body.executions).toBe(1);

    const override = await alice.agent.post(`/api/workspaces/${ws.id}/run`).send({ entry: 'utils/math_helpers.py', overrides: { 'utils/math_helpers.py': 'x' } });
    expect(override.body.stdout).toBe('ran utils/math_helpers.py (3 files) 1:');
    expect((await alice.agent.post(`/api/workspaces/${ws.id}/run`).send({ entry: 'ghost.py' })).status).toBe(400);
    expect((await alice.agent.post(`/api/workspaces/${ws.id}/run`).send({ overrides: [] })).status).toBe(400);

    const lint = await alice.agent.post(`/api/workspaces/${ws.id}/lint`).send({ path: 'main.py', content: 'oops' });
    expect(lint.body.diagnostics).toHaveLength(1);
    const clean = await alice.agent.post(`/api/workspaces/${ws.id}/lint`).send({ path: 'main.py' });
    expect(clean.body.diagnostics).toEqual([]);
  });

  it('surfaces import guardrail violations from the runner', async () => {
    const runner = fakeRunner({
      runProject: async () => {
        const { unprocessable } = await import('../src/errors.js');
        throw unprocessable('Imports must stay inside your workspace', { violations: [{ file: 'main.py', line: 1, specifier: '..x', reason: 'escapes the workspace' }] });
      },
    });
    const { app: guarded } = testApp({ runner });
    const me = await signupAgent(guarded);
    const { body: ws } = await me.agent.post('/api/workspaces').send({ name: 'G', template: 'python' });
    const res = await me.agent.post(`/api/workspaces/${ws.id}/run`).send({});
    expect(res.status).toBe(422);
    expect(res.body.details.violations[0].specifier).toBe('..x');
  });
});

describe('sharing API', () => {
  let app;
  let alice;
  let bob;
  let ws;

  beforeEach(async () => {
    ({ app } = testApp());
    alice = await signupAgent(app);
    bob = await signupAgent(app, { username: 'bob', email: 'bob@example.com' });
    ws = (await alice.agent.post('/api/workspaces').send({ name: 'Team', template: 'python' })).body;
  });

  it('manages members', async () => {
    const share = await alice.agent.post(`/api/workspaces/${ws.id}/shares`).send({ user: 'bob', role: 'viewer' });
    expect(share.status).toBe(201);
    expect(share.body).toMatchObject({ username: 'bob', role: 'viewer' });
    expect((await bob.agent.get('/api/workspaces')).body.workspaces[0]).toMatchObject({ id: ws.id, role: 'viewer', shared: true });
    expect((await bob.agent.get(`/api/workspaces/${ws.id}`)).body.role).toBe('viewer');
    // viewers cannot write, but can read and run
    expect((await bob.agent.put(`/api/workspaces/${ws.id}/files`).send({ path: 'x.py', content: '' })).status).toBe(403);
    expect((await bob.agent.post(`/api/workspaces/${ws.id}/run`).send({})).status).toBe(200);
    expect((await bob.agent.get(`/api/workspaces/${ws.id}/shares`)).status).toBe(403);
    expect((await bob.agent.post(`/api/workspaces/${ws.id}/shares`).send({ user: 'alice', role: 'editor' })).status).toBe(403);

    await alice.agent.post(`/api/workspaces/${ws.id}/shares`).send({ user: 'bob@example.com', role: 'editor' });
    expect((await bob.agent.put(`/api/workspaces/${ws.id}/files`).send({ path: 'x.py', content: 'print(1)' })).status).toBe(200);
    expect((await bob.agent.patch(`/api/workspaces/${ws.id}`).send({ name: 'pwned' })).status).toBe(403);
    expect((await bob.agent.delete(`/api/workspaces/${ws.id}`)).status).toBe(403);

    const list = await alice.agent.get(`/api/workspaces/${ws.id}/shares`);
    expect(list.body.members).toHaveLength(1);
    expect(list.body.owner.username).toBe('ada');
    expect((await alice.agent.post(`/api/workspaces/${ws.id}/shares`).send({ user: 'ghost', role: 'viewer' })).status).toBe(404);
    expect((await alice.agent.post(`/api/workspaces/${ws.id}/shares`).send({ user: 'bob', role: 'god' })).status).toBe(400);

    expect((await bob.agent.post(`/api/workspaces/${ws.id}/leave`)).body).toEqual({ left: ws.id });
    expect((await bob.agent.get(`/api/workspaces/${ws.id}`)).status).toBe(404);
    await alice.agent.post(`/api/workspaces/${ws.id}/shares`).send({ user: 'bob', role: 'viewer' });
    expect((await alice.agent.delete(`/api/workspaces/${ws.id}/shares/${bob.user.id}`)).body).toEqual({ removed: bob.user.id });
    expect((await alice.agent.delete(`/api/workspaces/${ws.id}/shares/${bob.user.id}`)).status).toBe(404);
    expect((await alice.agent.post(`/api/workspaces/${ws.id}/leave`)).status).toBe(400);
  });

  it('manages share links', async () => {
    const link = await alice.agent.post(`/api/workspaces/${ws.id}/share-links`).send({ role: 'editor' });
    expect(link.status).toBe(201);
    const { token } = link.body;
    expect((await request(app).get(`/api/workspaces/join/${token}`)).status).toBe(401);
    expect((await bob.agent.get(`/api/workspaces/join/${token}`)).body).toMatchObject({ workspaceName: 'Team', role: 'editor', owner: 'ada' });
    expect((await bob.agent.post(`/api/workspaces/join/${token}`)).body).toEqual({ workspaceId: ws.id, role: 'editor' });
    expect((await bob.agent.get(`/api/workspaces/${ws.id}`)).body.role).toBe('editor');
    expect((await alice.agent.delete(`/api/workspaces/${ws.id}/share-links/${token}`)).body).toEqual({ revoked: token });
    expect((await bob.agent.post(`/api/workspaces/join/${token}`)).status).toBe(404);
    expect((await bob.agent.get('/api/workspaces/join/nope')).status).toBe(404);
  });
});
