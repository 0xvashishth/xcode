import { describe, it, expect, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithProviders, mockFetch, SAMPLE_USER, SAMPLE_WORKSPACE } from '../test/utils.jsx';
import { Workspaces } from './Workspaces.jsx';

const templates = [
  { id: 'blank', label: 'Blank', entry: '', files: [] },
  { id: 'python', label: 'Python', entry: 'main.py', files: ['main.py'] },
];

describe('Workspaces page', () => {
  it('lists, creates and deletes workspaces', async () => {
    const list = [{ ...SAMPLE_WORKSPACE, id: 1, name: 'First', fileCount: 1 }, { ...SAMPLE_WORKSPACE, id: 2, name: 'Second', entry: '', fileCount: 0 }];
    const fetchMock = mockFetch({
      '/workspaces': () => ({ workspaces: list }),
      '/workspaces/templates': { templates },
      'POST /workspaces': (init) => ({ ...SAMPLE_WORKSPACE, id: 3, name: JSON.parse(init.body).name, fileCount: 3 }),
      'DELETE /workspaces/1': { id: 1 },
    });
    renderWithProviders(<Workspaces />, { user: SAMPLE_USER });
    expect(await screen.findByTestId('workspace-1')).toHaveTextContent('1 file · entry main.py');
    expect(screen.getByTestId('workspace-2')).toHaveTextContent('0 files · no entry file');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Hello, grace');

    fireEvent.change(screen.getByLabelText('New workspace'), { target: { value: 'Third' } });
    fireEvent.change(screen.getByLabelText('Template'), { target: { value: 'python' } });
    fireEvent.click(screen.getByRole('button', { name: /Create/ }));
    expect(await screen.findByTestId('workspace-3')).toHaveTextContent('Third');
    expect(JSON.parse(fetchMock.mock.calls.find((c) => c[1]?.method === 'POST')[1].body)).toEqual({ name: 'Third', template: 'python' });
    expect(await screen.findByText('Workspace "Third" created')).toBeInTheDocument();

    vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    fireEvent.click(screen.getByLabelText('Delete First'));
    expect(screen.getByTestId('workspace-1')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Delete First'));
    await waitFor(() => expect(screen.queryByTestId('workspace-1')).toBeNull());
  });

  it('shows shared workspaces with their role and lets members leave', async () => {
    const shared = { ...SAMPLE_WORKSPACE, id: 5, name: 'Team', role: 'editor', shared: true, owner: { id: 9, username: 'alice' } };
    const fetchMock = mockFetch({ '/workspaces': { workspaces: [shared] }, '/workspaces/templates': { templates }, 'POST /workspaces/5/leave': { left: 5 } });
    renderWithProviders(<Workspaces />, { user: SAMPLE_USER });
    const card = await screen.findByTestId('workspace-5');
    expect(card).toHaveTextContent('editor');
    expect(card).toHaveTextContent('shared by alice');
    expect(screen.queryByLabelText('Delete Team')).toBeNull();
    vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    fireEvent.click(screen.getByLabelText('Leave Team'));
    expect(fetchMock.mock.calls.some((c) => c[0].endsWith('/leave'))).toBe(false);
    fireEvent.click(screen.getByLabelText('Leave Team'));
    await waitFor(() => expect(screen.queryByTestId('workspace-5')).toBeNull());
    expect(await screen.findByText('You left "Team"')).toBeInTheDocument();

    mockFetch({ '/workspaces': { workspaces: [shared] }, '/workspaces/templates': { templates }, 'POST /workspaces/5/leave': { __status: 500, error: 'cannot leave' } });
    renderWithProviders(<Workspaces />, { user: SAMPLE_USER });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(await screen.findByLabelText('Leave Team'));
    expect(await screen.findByText('cannot leave')).toBeInTheDocument();
  });

  it('shows errors and retries; reports failed creation and deletion', async () => {
    let calls = 0;
    mockFetch({
      '/workspaces': () => {
        calls += 1;
        return calls === 1 ? { __status: 500, error: 'db down' } : { workspaces: [SAMPLE_WORKSPACE] };
      },
      '/workspaces/templates': { templates: [] },
      'POST /workspaces': { __status: 400, error: 'Workspace name is required' },
      'DELETE /workspaces/7': { __status: 500, error: 'cannot delete' },
    });
    renderWithProviders(<Workspaces />, { user: SAMPLE_USER });
    expect(await screen.findByRole('alert')).toHaveTextContent('db down');
    fireEvent.click(screen.getByText('Try again'));
    expect(await screen.findByTestId('workspace-7')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Blank' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('New workspace'), { target: { value: 'X' } });
    fireEvent.click(screen.getByRole('button', { name: /Create/ }));
    expect(await screen.findByText('Workspace name is required')).toBeInTheDocument();

    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(screen.getByLabelText('Delete Demo project'));
    expect(await screen.findByText('cannot delete')).toBeInTheDocument();
  });
});
