import { describe, it, expect } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { Routes, Route } from 'react-router-dom';
import { renderWithProviders, mockFetch, SAMPLE_USER } from '../test/utils.jsx';
import { Join } from './Join.jsx';

const render = () =>
  renderWithProviders(
    <Routes>
      <Route path="/join/:token" element={<Join />} />
      <Route path="/workspaces/:id" element={<div>workspace page</div>} />
    </Routes>,
    { route: '/join/tok123', user: SAMPLE_USER },
  );

describe('Join page', () => {
  it('previews and accepts an invite', async () => {
    const fetchMock = mockFetch({
      '/workspaces/join/tok123': { workspaceId: 9, workspaceName: 'Team', owner: 'alice', role: 'editor' },
      'POST /workspaces/join/tok123': { workspaceId: 9, role: 'editor' },
    });
    render();
    expect(screen.getByText(/Checking invite/)).toBeInTheDocument();
    expect(await screen.findByText('Join “Team”')).toBeInTheDocument();
    expect(screen.getByText(/with edit access/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Join as editor' }));
    expect(await screen.findByText('workspace page')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some((c) => c[1]?.method === 'POST')).toBe(true);
  });

  it('shows view-only invites and errors', async () => {
    mockFetch({
      '/workspaces/join/tok123': { workspaceId: 9, workspaceName: 'Team', owner: 'alice', role: 'viewer' },
      'POST /workspaces/join/tok123': { __status: 404, error: 'This share link is invalid or has been revoked' },
    });
    render();
    expect(await screen.findByText(/view-only access/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Join as viewer' }));
    expect(await screen.findByText('Invite not available')).toBeInTheDocument();
    expect(screen.getByText(/invalid or has been revoked/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Back to workspaces/ })).toHaveAttribute('href', '/workspaces');
  });
});
