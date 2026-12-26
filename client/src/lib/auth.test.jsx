import { describe, it, expect, vi } from 'vitest';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { AuthProvider, useAuth } from './auth.jsx';
import { jsonResponse, SAMPLE_USER } from '../test/utils.jsx';

const wrapper = ({ children }) => <AuthProvider>{children}</AuthProvider>;

describe('AuthProvider', () => {
  it('resolves the current user on mount', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => jsonResponse({ user: SAMPLE_USER })));
    const { result } = renderHook(() => useAuth(), { wrapper });
    expect(result.current.loading).toBe(true);
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user).toEqual(SAMPLE_USER);
    expect(fetch).toHaveBeenCalledWith('/api/auth/me', expect.objectContaining({ credentials: 'include' }));
  });

  it('treats failures as anonymous', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('down'); }));
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.user).toBeNull();
  });

  it('logs in, signs up and logs out', async () => {
    const fetchMock = vi.fn(async (url) => {
      if (url.endsWith('/auth/login') || url.endsWith('/auth/signup')) return jsonResponse({ user: SAMPLE_USER, token: 't' });
      if (url.endsWith('/auth/logout')) return jsonResponse({ ok: true });
      return jsonResponse({ user: null });
    });
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useAuth(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await result.current.login({ email: 'g@x.io', password: 'password123' });
    });
    expect(result.current.user).toEqual(SAMPLE_USER);
    await act(async () => {
      await result.current.logout();
    });
    expect(result.current.user).toBeNull();
    await act(async () => {
      await result.current.signup({ username: 'grace', email: 'g@x.io', password: 'password123' });
    });
    expect(result.current.user).toEqual(SAMPLE_USER);
    act(() => result.current.setUser(null));
    expect(result.current.user).toBeNull();
  });

  it('clears the user even when logout fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('down'); }));
    const { result } = renderHook(() => useAuth(), { wrapper: ({ children }) => <AuthProvider initialUser={SAMPLE_USER}>{children}</AuthProvider> });
    expect(result.current.loading).toBe(false);
    await act(async () => {
      await expect(result.current.logout()).rejects.toBeTruthy();
    });
    expect(result.current.user).toBeNull();
  });

  it('throws outside of a provider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    function Demo() {
      useAuth();
      return null;
    }
    expect(() => render(<Demo />)).toThrow(/AuthProvider/);
    spy.mockRestore();
    expect(screen.queryByText('x')).toBeNull();
  });
});
