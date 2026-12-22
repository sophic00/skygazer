function initSidenotes(): void {
  const sidenotes = Array.from(document.querySelectorAll<HTMLElement>('.sidenote'));
  if (sidenotes.length === 0) return;

  const desktopQuery = window.matchMedia('(min-width: 1280px)');
  const highlightTimers = new WeakMap<HTMLElement, number>();

  for (const sidenote of sidenotes) {
    const ref = sidenote.previousElementSibling;
    if (!(ref instanceof HTMLElement) || !ref.classList.contains('footnote-reference')) continue;
    const link = ref.querySelector('a');
    if (!link) continue;

    link.addEventListener('click', (event) => {
      if (!desktopQuery.matches) return;
      event.preventDefault();
      sidenote.classList.add('sidenote--highlight');
      const prevTimer = highlightTimers.get(sidenote);
      if (prevTimer !== undefined) window.clearTimeout(prevTimer);
      highlightTimers.set(
        sidenote,
        window.setTimeout(() => sidenote.classList.remove('sidenote--highlight'), 1500),
      );
    });

    link.addEventListener('mouseenter', () => sidenote.classList.add('sidenote--hover'));
    link.addEventListener('mouseleave', () => sidenote.classList.remove('sidenote--hover'));
    sidenote.addEventListener('mouseenter', () => ref.classList.add('footnote-reference--hover'));
    sidenote.addEventListener('mouseleave', () =>
      ref.classList.remove('footnote-reference--hover'),
    );
  }

  function adjustPositions(): void {
    // Batch reset before reading layout to prevent read/write thrashing.
    for (const sn of sidenotes) {
      sn.style.marginTop = '';
    }
    if (!desktopQuery.matches) return;

    const scrollTop = window.scrollY;
    const rects = sidenotes.map((sn) => {
      const rect = sn.getBoundingClientRect();
      return { top: rect.top + scrollTop, height: rect.height };
    });

    let lastBottom = 0;
    const gap = 12;
    const adjustments = rects.map((pos) => {
      let targetTop = pos.top;
      if (lastBottom > 0 && targetTop < lastBottom + gap) {
        targetTop = lastBottom + gap;
      }
      lastBottom = targetTop + pos.height;
      return targetTop - pos.top;
    });

    sidenotes.forEach((sn, index) => {
      const adj = adjustments[index] ?? 0;
      if (adj > 0) {
        sn.style.marginTop = `${adj}px`;
      }
    });
  }

  let rafId = 0;
  const scheduleAdjust = () => {
    if (rafId) window.cancelAnimationFrame(rafId);
    rafId = window.requestAnimationFrame(adjustPositions);
  };

  window.requestAnimationFrame(() => window.requestAnimationFrame(adjustPositions));
  window.addEventListener('load', adjustPositions, { once: true });
  window.addEventListener('resize', scheduleAdjust, { passive: true });
  desktopQuery.addEventListener('change', scheduleAdjust);
  document.fonts.ready.then(adjustPositions);
}

initSidenotes();
