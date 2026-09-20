import {useLayoutEffect, useState} from 'react';
import {translationLayout} from '../translation/sheet';

function measure() {
  const viewport = window.visualViewport;
  return {
    layout: translationLayout(window.innerWidth, window.innerHeight),
    // WebKit can briefly report a visual viewport taller than its hit-test viewport.
    height: Math.min(viewport?.height ?? window.innerHeight, document.documentElement.clientHeight || window.innerHeight),
    top: viewport?.offsetTop ?? 0,
  };
}

export function useMeetingViewport() {
  const [viewport, setViewport] = useState(measure);
  useLayoutEffect(() => {
    const update = () => {
      const next = measure();
      setViewport(old => old.height === next.height && old.top === next.top && old.layout === next.layout ? old : next);
      // Portalled dialogs must follow the same visible area when a keyboard opens.
      document.documentElement.style.setProperty('--meeting-visible-height', `${next.height}px`);
      document.documentElement.style.setProperty('--meeting-visible-top', `${next.top}px`);
    };
    update();
    window.addEventListener('resize', update);
    window.visualViewport?.addEventListener('resize', update);
    window.visualViewport?.addEventListener('scroll', update);
    return () => {
      window.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('scroll', update);
      document.documentElement.style.removeProperty('--meeting-visible-height');
      document.documentElement.style.removeProperty('--meeting-visible-top');
    };
  }, []);
  return viewport;
}
