import { useEffect, useState } from 'react';

/**
 * Cycle through a list of strings with a typewriter effect.
 * Returns the currently displayed text and the index of the active string.
 */
export function useTypewriter(strings, { typeSpeed = 40, deleteSpeed = 18, pause = 1600, loop = true } = {}) {
  const [index, setIndex] = useState(0);
  const [text, setText] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!strings || strings.length === 0) return undefined;
    const current = strings[index % strings.length];
    let timeout;

    if (!deleting && text === current) {
      if (!loop && index === strings.length - 1) return undefined;
      timeout = setTimeout(() => setDeleting(true), pause);
    } else if (deleting && text === '') {
      setDeleting(false);
      setIndex((i) => (i + 1) % strings.length);
    } else {
      timeout = setTimeout(
        () => setText(deleting ? current.slice(0, text.length - 1) : current.slice(0, text.length + 1)),
        deleting ? deleteSpeed : typeSpeed,
      );
    }
    return () => clearTimeout(timeout);
  }, [strings, index, text, deleting, typeSpeed, deleteSpeed, pause, loop]);

  return { text, index: index % (strings?.length || 1), deleting };
}
