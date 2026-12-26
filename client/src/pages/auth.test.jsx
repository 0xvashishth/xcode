import { describe, it, expect } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Routes, Route } from 'react-router-dom';
import { renderWithProviders, mockFetch, SAMPLE_USER, SAMPLE_QUIZZES, SAMPLE_LANGUAGES } from '../test/utils.jsx';
import { AuthPage } from './AuthPage.jsx';
import App, { RequireAuth, RedirectIfAuthed } from '../App.jsx';

const Probe = ({ label }) => <div>{label}</div>;

describe('AuthPage', () => {
  it('logs in and redirects to the requested page', async () => {
    const fetchMock = mockFetch({ 'POST /auth/login': { user: SAMPLE_USER, token: 't' } });
    renderWithProviders(
      <Routes>
        <Route path="/login" element={<AuthPage mode="login" />} />
        <Route path="/workspaces/3" element={<Probe label="workspace three" />} />
      </Routes>,
      { route: '/login?next=%2Fworkspaces%2F3' },
    );
    const user = userEvent.setup();
    expect(screen.queryByLabelText('Username')).toBeNull();
    await user.type(screen.getByLabelText('Email'), 'grace@example.com');
    await user.type(screen.getByLabelText('Password'), 'hopper1234');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('workspace three')).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ email: 'grace@example.com', password: 'hopper1234' });
    expect(screen.queryByLabelText('Username')).toBeNull();
  });

  it('signs up with validation errors from the server', async () => {
    mockFetch({ 'POST /auth/signup': { __status: 400, error: 'Validation failed', details: { username: 'Username must be 3-24 characters: letters, digits and underscores' } } });
    renderWithProviders(
      <Routes>
        <Route path="/signup" element={<AuthPage mode="signup" />} />
        <Route path="/workspaces" element={<Probe label="workspaces home" />} />
      </Routes>,
      { route: '/signup' },
    );
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'x' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'g@x.io' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText(/Username must be/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'grace' } });
    expect(screen.queryByText(/Username must be/)).toBeNull();

    mockFetch({ 'POST /auth/signup': { user: SAMPLE_USER, token: 't' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('workspaces home')).toBeInTheDocument();
  });

  it('shows generic errors and links between modes', async () => {
    mockFetch({ 'POST /auth/login': { __status: 401, error: 'Incorrect email or password' } });
    renderWithProviders(<AuthPage mode="login" />, { route: '/login?next=%2Fx' });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'g@x.io' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect email or password');
    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute('href', '/signup?next=%2Fx');
  });
});

describe('route guards', () => {
  it('RequireAuth redirects anonymous users to login with next', async () => {
    renderWithProviders(
      <Routes>
        <Route path="/secret" element={<RequireAuth><Probe label="secret page" /></RequireAuth>} />
        <Route path="/login" element={<Probe label="login page" />} />
      </Routes>,
      { route: '/secret' },
    );
    expect(await screen.findByText('login page')).toBeInTheDocument();
  });

  it('RequireAuth renders for signed-in users and waits while loading', async () => {
    mockFetch({ '/auth/me': { user: SAMPLE_USER } });
    renderWithProviders(
      <Routes>
        <Route path="/secret" element={<RequireAuth><Probe label="secret page" /></RequireAuth>} />
      </Routes>,
      { route: '/secret', user: 'fetch' },
    );
    expect(screen.getByText(/Checking your session/)).toBeInTheDocument();
    expect(await screen.findByText('secret page')).toBeInTheDocument();
  });

  it('RedirectIfAuthed sends signed-in users to their workspaces', async () => {
    renderWithProviders(
      <Routes>
        <Route path="/login" element={<RedirectIfAuthed><Probe label="login page" /></RedirectIfAuthed>} />
        <Route path="/workspaces" element={<Probe label="workspaces page" />} />
      </Routes>,
      { route: '/login', user: SAMPLE_USER },
    );
    expect(await screen.findByText('workspaces page')).toBeInTheDocument();
  });

  it('App wires the auth routes and shows the user menu', async () => {
    mockFetch({
      '/auth/me': { user: SAMPLE_USER },
      '/quizzes': { quizzes: SAMPLE_QUIZZES },
      '/stats': {},
      '/languages': { languages: SAMPLE_LANGUAGES },
      '/workspaces': { workspaces: [] },
      '/workspaces/templates': { templates: [] },
      'POST /auth/logout': { ok: true },
    });
    renderWithProviders(<App />, { route: '/login', user: 'fetch' });
    // signed-in users are bounced from /login to /workspaces
    expect(await screen.findByText(/No workspaces yet/)).toBeInTheDocument();
    const nav = screen.getByLabelText('Primary');
    expect(within(nav).getByRole('link', { name: 'Workspaces' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /grace/ }));
    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: /Settings/ })).toHaveAttribute('href', '/settings');
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /grace/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Log out/ }));
    await waitFor(() => expect(screen.queryByRole('button', { name: /grace/ })).toBeNull());
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
  });

  it('App mobile menu offers login and logout', async () => {
    mockFetch({ '/quizzes': { quizzes: [] }, '/stats': {}, '/languages': { languages: [] }, 'POST /auth/logout': { ok: true } });
    const { unmount } = renderWithProviders(<App />, { route: '/' });
    fireEvent.click(screen.getByLabelText('Open menu'));
    expect(await screen.findByRole('link', { name: 'Log in / Sign up' })).toBeInTheDocument();
    unmount();
    mockFetch({ '/auth/me': { user: SAMPLE_USER }, '/quizzes': { quizzes: [] }, '/stats': {}, '/languages': { languages: [] }, 'POST /auth/logout': { ok: true } });
    renderWithProviders(<App />, { route: '/' });
    await screen.findByRole('button', { name: /grace/ });
    fireEvent.click(screen.getByLabelText('Open menu'));
    fireEvent.click(await screen.findByRole('button', { name: /Log out \(grace\)/ }));
    await waitFor(() => expect(screen.queryByRole('button', { name: /Log out \(grace\)/ })).toBeNull());
  });
});
