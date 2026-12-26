import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders, SAMPLE_QUIZZES, SAMPLE_LANGUAGES } from '../test/utils.jsx';
import { Navbar } from './Navbar.jsx';
import { Footer } from './Footer.jsx';
import { Logo } from './Logo.jsx';
import { Loader, ErrorState } from './Loader.jsx';
import { QuizCard } from './QuizCard.jsx';
import { ContactModal } from './ContactModal.jsx';
import * as Icons from './Icons.jsx';
import { Hero } from './landing/Hero.jsx';
import { CodeWindow } from './landing/CodeWindow.jsx';
import { Features, FEATURES } from './landing/Features.jsx';
import { LanguageMarquee } from './landing/LanguageMarquee.jsx';
import { Stats } from './landing/Stats.jsx';
import { QuizShowcase } from './landing/QuizShowcase.jsx';
import { CTA } from './landing/CTA.jsx';
import { Reveal } from './landing/Reveal.jsx';

describe('Logo & Icons', () => {
  it('renders the wordmark optionally', () => {
    const { rerender } = render(<Logo />);
    expect(screen.getByText('code')).toBeInTheDocument();
    rerender(<Logo wordmark={false} />);
    expect(screen.queryByText('code')).toBeNull();
  });

  it('renders every icon as an svg', () => {
    for (const Icon of Object.values(Icons)) {
      const { container, unmount } = render(<Icon width={10} />);
      expect(container.querySelector('svg')).toHaveAttribute('width', '10');
      unmount();
    }
  });
});

describe('Loader & ErrorState', () => {
  it('renders labels and retry', () => {
    render(<Loader label="Please wait" />);
    expect(screen.getByRole('status')).toHaveTextContent('Please wait');
    const onRetry = vi.fn();
    render(<ErrorState title="Oops" message="bad" onRetry={onRetry} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Oops');
    fireEvent.click(screen.getByText('Try again'));
    expect(onRetry).toHaveBeenCalled();
  });

  it('hides retry when no handler is given', () => {
    render(<ErrorState />);
    expect(screen.queryByText('Try again')).toBeNull();
    expect(screen.getByText('Something went wrong')).toBeInTheDocument();
  });
});

describe('Navbar', () => {
  it('renders links, highlights the active route and opens contact', () => {
    const onContact = vi.fn();
    renderWithProviders(<Navbar onContact={onContact} />, { route: '/quizzes' });
    expect(screen.getByRole('link', { name: 'Quizzes' })).toHaveClass('active');
    expect(screen.getByRole('link', { name: 'Home' })).not.toHaveClass('active');
    fireEvent.click(screen.getAllByText('Contact')[0]);
    expect(onContact).toHaveBeenCalledTimes(1);
  });

  it('toggles the mobile menu and closes it when contact is chosen', async () => {
    const onContact = vi.fn();
    renderWithProviders(<Navbar onContact={onContact} />);
    const toggle = screen.getByLabelText('Open menu');
    fireEvent.click(toggle);
    expect(screen.getByLabelText('Close menu')).toHaveAttribute('aria-expanded', 'true');
    const mobile = screen.getByLabelText('Mobile');
    fireEvent.click(mobile.querySelector('button'));
    expect(onContact).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByLabelText('Mobile')).toBeNull());
  });

  it('shows login/signup links for anonymous users and a menu for signed-in users', async () => {
    const { unmount } = renderWithProviders(<Navbar onContact={() => {}} />);
    expect(screen.getByRole('link', { name: 'Sign up' })).toHaveAttribute('href', '/signup');
    expect(screen.queryByRole('link', { name: 'Workspaces' })).toBeNull();
    unmount();
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, text: async () => '{"ok":true}' })));
    renderWithProviders(<Navbar onContact={() => {}} />, { user: { id: 1, username: 'grace', email: 'g@x.io' } });
    expect(screen.getByRole('link', { name: 'Workspaces' })).toHaveAttribute('href', '/workspaces');
    fireEvent.click(screen.getByRole('button', { name: /grace/ }));
    expect(screen.getByRole('menuitem', { name: /My workspaces/ })).toHaveAttribute('href', '/workspaces');
    fireEvent.click(screen.getByRole('menuitem', { name: /Log out/ }));
    await waitFor(() => expect(screen.queryByRole('button', { name: /grace/ })).toBeNull());
  });

  it('reacts to scrolling', () => {
    renderWithProviders(<Navbar onContact={() => {}} />);
    const header = document.querySelector('.navbar');
    expect(header).not.toHaveClass('scrolled');
    window.scrollY = 100;
    fireEvent.scroll(window);
    expect(header).toHaveClass('scrolled');
    window.scrollY = 0;
  });
});

describe('Footer', () => {
  it('renders the year and contact button', () => {
    const onContact = vi.fn();
    renderWithProviders(<Footer onContact={onContact} />);
    expect(screen.getByText(new RegExp(String(new Date().getFullYear())))).toBeInTheDocument();
    fireEvent.click(screen.getByText('Contact'));
    expect(onContact).toHaveBeenCalled();
  });
});

describe('QuizCard', () => {
  it('links to the quiz and shows stats', () => {
    renderWithProviders(<QuizCard quiz={SAMPLE_QUIZZES[1]} />);
    const link = screen.getByTestId('quiz-card-c');
    expect(link).toHaveAttribute('href', '/quizzes/c');
    expect(link).toHaveTextContent('1 question');
    expect(link).toHaveTextContent('3 attempts · avg 66%');
  });

  it('invites first attempts and falls back to title glyph', () => {
    renderWithProviders(<QuizCard quiz={{ ...SAMPLE_QUIZZES[0], icon: 'unknown' }} />);
    expect(screen.getByText('Be the first to try it')).toBeInTheDocument();
    expect(screen.getByText('Py')).toBeInTheDocument();
  });
});

describe('ContactModal', () => {
  it('renders nothing when closed', () => {
    renderWithProviders(<ContactModal open={false} onClose={() => {}} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('submits the form to Formspree and shows success', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) }));
    vi.stubGlobal('fetch', fetchMock);
    const onClose = vi.fn();
    renderWithProviders(<ContactModal open onClose={onClose} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Name'), 'Ada');
    await user.type(screen.getByLabelText('Email'), 'ada@example.com');
    await user.type(screen.getByLabelText('Phone (optional)'), '123');
    await user.type(screen.getByLabelText('Message'), 'Hello');
    await user.click(screen.getByText('Send message'));
    await screen.findByText('Message sent!');
    expect(fetchMock.mock.calls[0][0]).toMatch(/formspree\.io/);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ name: 'Ada', email: 'ada@example.com', number: '123', concern: 'Hello' });
    await user.click(screen.getByText('Done'));
    expect(onClose).toHaveBeenCalled();
  });

  it('validates locally, shows Formspree field errors and generic errors', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    renderWithProviders(<ContactModal open onClose={() => {}} />);
    fireEvent.click(screen.getByText('Send message'));
    expect(await screen.findByText('Name is required')).toBeInTheDocument();
    expect(screen.getByText('Email is required')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ada' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@b.co' } });
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Hi' } });
    expect(screen.queryByText('Name is required')).toBeNull();

    fetchMock.mockImplementation(async () => ({ ok: false, status: 422, json: async () => ({ errors: [{ field: 'email', message: 'should be an email' }] }) }));
    fireEvent.click(screen.getByText('Send message'));
    expect(await screen.findByText('should be an email')).toBeInTheDocument();

    fetchMock.mockImplementation(async () => { throw new TypeError('offline'); });
    fireEvent.click(screen.getByText('Send message'));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Could not reach/);
  });

  it('closes on escape, backdrop click and cancel', async () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    renderWithProviders(<ContactModal open onClose={onClose} />);
    expect(document.body.style.overflow).toBe('hidden');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('modal-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('dialog'));
    expect(onClose).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByText('Cancel'));
    fireEvent.click(screen.getByLabelText('Close'));
    expect(onClose).toHaveBeenCalledTimes(4);
    act(() => vi.advanceTimersByTime(400));
    vi.useRealTimers();
  });
});

describe('Landing sections', () => {
  it('Hero renders headline and CTAs', () => {
    renderWithProviders(<Hero />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/Write\. Run\./);
    expect(screen.getByRole('link', { name: /Open the playground/ })).toHaveAttribute('href', '/playground');
    expect(screen.getByRole('link', { name: /Take a quiz/ })).toHaveAttribute('href', '/quizzes');
    expect(screen.getByTestId('code-window')).toBeInTheDocument();
  });

  it('CodeWindow types out a snippet and shows output when complete', () => {
    vi.useFakeTimers();
    render(<CodeWindow />);
    expect(screen.getByText('waiting for input…')).toBeInTheDocument();
    for (let i = 0; i < 30; i += 1) act(() => vi.advanceTimersByTime(45));
    expect(screen.getByText('Hello from xcode!')).toBeInTheDocument();
    expect(screen.getByText(/exit 0/)).toBeInTheDocument();
    vi.useRealTimers();
  });

  it('Features lists every feature', () => {
    render(<Features />);
    for (const feature of FEATURES) expect(screen.getByText(feature.title)).toBeInTheDocument();
  });

  it('LanguageMarquee marks offline runtimes', () => {
    render(<LanguageMarquee runtimes={SAMPLE_LANGUAGES} />);
    expect(screen.getAllByText('offline')).toHaveLength(4);
    expect(screen.getAllByText('Python')).toHaveLength(2);
    const { container } = render(<LanguageMarquee />);
    expect(container.querySelectorAll('.badge-amber')).toHaveLength(0);
  });

  it('Stats shows counts from the API with fallbacks', () => {
    render(<Stats stats={{ questions: 87, executions: 12, attempts: 3 }} runtimes={SAMPLE_LANGUAGES} />);
    expect(screen.getByText('Languages online')).toBeInTheDocument();
    expect(screen.getByText('Programs executed')).toBeInTheDocument();
    render(<Stats stats={null} />);
    expect(screen.getAllByText('Quiz questions')).toHaveLength(2);
  });

  it('QuizShowcase renders skeletons then cards', () => {
    const { container, rerender } = renderWithProviders(<QuizShowcase quizzes={[]} loading />);
    expect(container.querySelectorAll('.quiz-skeleton')).toHaveLength(6);
    rerender(<QuizShowcase quizzes={SAMPLE_QUIZZES} loading={false} />);
    expect(screen.getByTestId('quiz-card-python')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Browse all quizzes/ })).toHaveAttribute('href', '/quizzes');
  });

  it('CTA and Reveal render', () => {
    renderWithProviders(
      <>
        <CTA />
        <Reveal as="section" data-testid="reveal">child</Reveal>
        <Reveal>fallback</Reveal>
      </>,
    );
    expect(screen.getByRole('link', { name: /Launch playground/ })).toHaveAttribute('href', '/playground');
    expect(screen.getByTestId('reveal').tagName).toBe('SECTION');
    expect(screen.getByText('fallback').tagName).toBe('DIV');
  });
});
