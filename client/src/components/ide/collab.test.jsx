import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { renderWithProviders, mockFetch, SAMPLE_USER } from '../../test/utils.jsx';
import { Presence } from './Presence.jsx';
import { ShareDialog } from './ShareDialog.jsx';
import { StatusBar } from '../playground/StatusBar.jsx';

describe('Presence', () => {
  it('shows status and avatars', () => {
    const { rerender } = render(<Presence status="connected" user={SAMPLE_USER} peers={[{ clientId: 1, name: 'bob', color: '#123', role: 'editor' }]} />);
    expect(screen.getByText('Live')).toBeInTheDocument();
    expect(screen.getByTitle('grace (you)')).toHaveTextContent('GR');
    expect(screen.getByTitle('bob · editor')).toHaveTextContent('BO');
    rerender(<Presence status="connecting" peers={[]} />);
    expect(screen.getByText('Connecting…')).toBeInTheDocument();
    expect(screen.queryByLabelText('Collaborators in this file')).toBeNull();
    const many = Array.from({ length: 8 }, (_, i) => ({ clientId: i, name: `u${i}`, color: '#000' }));
    rerender(<Presence status="connected" peers={many} />);
    expect(screen.getByText('+2')).toBeInTheDocument();
    rerender(<Presence status="off" peers={[]} />);
    expect(screen.getByText('Solo')).toBeInTheDocument();
  });

  it('StatusBar reports collaboration state', () => {
    const { rerender } = render(<StatusBar cursor={{ line: 1, column: 1 }} language={{ label: 'C' }} lintStatus="ok" collab={{ status: 'connected', peers: [{}, {}] }} />);
    expect(screen.getByTestId('status-collab')).toHaveTextContent('Live · 3 editing');
    rerender(<StatusBar cursor={{ line: 1, column: 1 }} language={{ label: 'C' }} lintStatus="ok" collab={{ status: 'error', peers: [] }} />);
    expect(screen.getByTestId('status-collab')).toHaveTextContent('Collaboration offline');
    rerender(<StatusBar cursor={{ line: 1, column: 1 }} language={{ label: 'C' }} lintStatus="ok" collab={{ status: 'connecting', peers: [] }} />);
    expect(screen.getByTestId('status-collab')).toHaveTextContent('Connecting…');
    rerender(<StatusBar cursor={{ line: 1, column: 1 }} language={{ label: 'C' }} lintStatus="ok" collab={{ status: 'off', peers: [] }} />);
    expect(screen.queryByTestId('status-collab')).toBeNull();
  });
});

describe('ShareDialog', () => {
  const shares = () => ({
    owner: { id: 1, username: 'grace' },
    members: [{ userId: 2, username: 'bob', email: 'bob@x.io', role: 'viewer', createdAt: '' }],
    links: [{ token: 'tok1', role: 'editor', createdAt: '' }],
  });

  it('lists members and links, and performs every action', async () => {
    const state = shares();
    const fetchMock = mockFetch({
      '/workspaces/7/shares': () => state,
      'POST /workspaces/7/shares': (init) => {
        const body = JSON.parse(init.body);
        const existing = state.members.find((m) => m.username === body.user);
        if (existing) existing.role = body.role;
        else state.members.push({ userId: 3, username: body.user, email: `${body.user}@x.io`, role: body.role });
        return { username: body.user, role: body.role };
      },
      'DELETE /workspaces/7/shares/2': () => {
        state.members = state.members.filter((m) => m.userId !== 2);
        return { removed: 2 };
      },
      'POST /workspaces/7/share-links': (init) => {
        state.links.push({ token: `tok${state.links.length + 1}`, role: JSON.parse(init.body).role });
        return state.links.at(-1);
      },
      'DELETE /workspaces/7/share-links/tok1': () => {
        state.links = state.links.filter((l) => l.token !== 'tok1');
        return { revoked: 'tok1' };
      },
    });
    const writeText = vi.fn(async () => {});
    vi.stubGlobal('navigator', { ...window.navigator, clipboard: { writeText } });
    const onClose = vi.fn();
    renderWithProviders(<ShareDialog open onClose={onClose} workspaceId={7} workspaceName="Team" />, { user: SAMPLE_USER });
    expect(await screen.findByText('bob')).toBeInTheDocument();
    expect(screen.getByText('grace')).toBeInTheDocument();
    expect(screen.getByText(/join\/tok1/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Username or email'), { target: { value: 'carol' } });
    fireEvent.change(screen.getByLabelText('Role for new member'), { target: { value: 'editor' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('carol')).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls.find((c) => c[1]?.method === 'POST' && c[0].endsWith('/shares'))[1].body)).toEqual({ user: 'carol', role: 'editor' });

    fireEvent.change(screen.getByLabelText('Role for bob'), { target: { value: 'editor' } });
    expect(await screen.findByText('bob can now edit')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Remove bob'));
    await waitFor(() => expect(screen.queryByText('bob')).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'New view-only link' }));
    expect(await screen.findByText(/join\/tok2/)).toBeInTheDocument();
    fireEvent.click(screen.getAllByLabelText('Copy link')[0]);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining('/join/tok1')));
    fireEvent.click(screen.getAllByLabelText('Revoke link')[0]);
    await waitFor(() => expect(screen.queryByText(/join\/tok1/)).toBeNull());

    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getByTestId('share-backdrop'));
    fireEvent.click(screen.getByLabelText('Close'));
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('shows empty states and errors', async () => {
    mockFetch({ '/workspaces/7/shares': { owner: { id: 1, username: 'grace' }, members: [], links: [] }, 'POST /workspaces/7/shares': { __status: 404, error: 'No user found for "ghost"' } });
    renderWithProviders(<ShareDialog open onClose={() => {}} workspaceId={7} workspaceName="Team" />, { user: SAMPLE_USER });
    expect(await screen.findByText(/Nobody else has access yet/)).toBeInTheDocument();
    expect(screen.getByText(/No invite links/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Username or email'), { target: { value: 'ghost' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No user found for "ghost"');
    const { container } = renderWithProviders(<ShareDialog open={false} onClose={() => {}} workspaceId={7} workspaceName="Team" />);
    expect(container.querySelector('[role=dialog]')).toBeNull();
  });

  it('reports load failures', async () => {
    mockFetch({ '/workspaces/7/shares': { __status: 403, error: 'This action requires owner access (you have editor)' } });
    renderWithProviders(<ShareDialog open onClose={() => {}} workspaceId={7} workspaceName="Team" />, { user: SAMPLE_USER });
    expect(await screen.findByRole('alert')).toHaveTextContent(/requires owner access/);
  });
});
