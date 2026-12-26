import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { sendContact, validateContact } from '../lib/formspree.js';
import { XIcon, CheckIcon } from './Icons.jsx';
import './ContactModal.css';

const EMPTY = { name: '', email: '', phone: '', message: '' };

export function ContactModal({ open, onClose }) {
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState('idle'); // idle | sending | sent | error
  const [serverError, setServerError] = useState('');

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);

  const update = (field) => (e) => {
    setForm((f) => ({ ...f, [field]: e.target.value }));
    setErrors((errs) => ({ ...errs, [field]: undefined }));
  };

  const reset = () => {
    setForm(EMPTY);
    setErrors({});
    setStatus('idle');
    setServerError('');
  };

  const close = () => {
    onClose();
    setTimeout(reset, 300);
  };

  const submit = async (e) => {
    e.preventDefault();
    const clientErrors = validateContact(form);
    if (Object.keys(clientErrors).length > 0) {
      setErrors(clientErrors);
      return;
    }
    setStatus('sending');
    setServerError('');
    try {
      await sendContact(form);
      setStatus('sent');
    } catch (error) {
      setStatus('error');
      if (error.details) setErrors(error.details);
      else setServerError(error.message);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="modal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={close}
          data-testid="modal-backdrop"
        >
          <motion.div
            className="modal card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="contact-title"
            initial={{ opacity: 0, y: 30, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 300, damping: 26 }}
            onClick={(e) => e.stopPropagation()}
          >
            <button type="button" className="modal-close btn btn-icon" aria-label="Close" onClick={close}>
              <XIcon />
            </button>

            {status === 'sent' ? (
              <div className="modal-success">
                <motion.div
                  className="modal-success-icon"
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  transition={{ type: 'spring', stiffness: 260, damping: 18 }}
                >
                  <CheckIcon width={30} height={30} />
                </motion.div>
                <h3>Message sent!</h3>
                <p className="muted">Thanks for reaching out. We&apos;ll get back to you shortly.</p>
                <button type="button" className="btn btn-primary" onClick={close}>
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={submit} noValidate>
                <h3 id="contact-title">Get in touch</h3>
                <p className="muted modal-sub">
                  Questions, feedback or feature ideas — we&apos;d love to hear from you. Messages are delivered via
                  Formspree.
                </p>

                <div className="field">
                  <label htmlFor="contact-name">Name</label>
                  <input
                    id="contact-name"
                    className={`input${errors.name ? ' invalid' : ''}`}
                    value={form.name}
                    onChange={update('name')}
                    placeholder="Ada Lovelace"
                    required
                  />
                  {errors.name && <span className="field-error">{errors.name}</span>}
                </div>
                <div className="modal-grid">
                  <div className="field">
                    <label htmlFor="contact-email">Email</label>
                    <input
                      id="contact-email"
                      type="email"
                      className={`input${errors.email ? ' invalid' : ''}`}
                      value={form.email}
                      onChange={update('email')}
                      placeholder="ada@example.com"
                      required
                    />
                    {errors.email && <span className="field-error">{errors.email}</span>}
                  </div>
                  <div className="field">
                    <label htmlFor="contact-phone">Phone (optional)</label>
                    <input
                      id="contact-phone"
                      className={`input${errors.phone ? ' invalid' : ''}`}
                      value={form.phone}
                      onChange={update('phone')}
                      placeholder="+1 555 0100"
                    />
                    {errors.phone && <span className="field-error">{errors.phone}</span>}
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="contact-message">Message</label>
                  <textarea
                    id="contact-message"
                    className={`textarea${errors.message ? ' invalid' : ''}`}
                    value={form.message}
                    onChange={update('message')}
                    placeholder="Tell us what's on your mind…"
                    required
                  />
                  {errors.message && <span className="field-error">{errors.message}</span>}
                </div>

                {serverError && (
                  <p className="field-error" role="alert">
                    {serverError}
                  </p>
                )}

                <div className="modal-actions">
                  <button type="button" className="btn btn-ghost" onClick={close}>
                    Cancel
                  </button>
                  <button type="submit" className="btn btn-primary" disabled={status === 'sending'}>
                    {status === 'sending' ? 'Sending…' : 'Send message'}
                  </button>
                </div>
              </form>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
