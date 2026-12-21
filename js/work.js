(() => {
  const dialog = document.getElementById('work-lightbox');
  if (!dialog) return;
  // Keep the viewer image detached until opened: the template loader counts
  // every image in the document, including empty images in closed dialogs.
  const image = document.createElement('img');
  image.id = 'work-lightbox-image';
  const caption = document.getElementById('work-lightbox-caption');
  const counter = document.getElementById('work-lightbox-counter');
  let gallery = [];
  let current = 0;
  let opener;

  function show(index) {
    if (!image.isConnected) {
      dialog.querySelector('.feedback-lightbox-stage').insertBefore(image, dialog.querySelector('[data-lightbox-next]'));
    }
    current = (index + gallery.length) % gallery.length;
    const link = gallery[current];
    image.src = link.href;
    image.alt = link.dataset.caption;
    caption.textContent = link.dataset.caption;
    counter.textContent = `${current + 1} / ${gallery.length}`;
  }

  function revealProject(id, scroll) {
    const project = document.getElementById(id);
    if (!project || !project.matches('.feedback-work-project')) return;
    project.open = true;
    if (scroll) {
      project.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
      project.querySelector('summary').focus({ preventScroll: true });
    }
  }

  // Capture before the template's page-transition and smooth-scroll handlers.
  document.addEventListener('click', event => {
    const projectLink = event.target.closest('[data-open-project]');
    if (projectLink && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      event.stopImmediatePropagation();
      const id = projectLink.dataset.openProject;
      history.replaceState(null, '', `#${id}`);
      revealProject(id, true);
      return;
    }
    const link = event.target.closest('[data-gallery-image]');
    if (!link || !dialog.showModal || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    opener = link;
    gallery = [...link.closest('.feedback-work-project').querySelectorAll('[data-gallery-image]')];
    show(gallery.indexOf(link));
    dialog.showModal();
    document.documentElement.classList.add('feedback-gallery-open');
    dialog.querySelector('[data-lightbox-close]').focus();
  }, true);

  dialog.querySelector('[data-lightbox-close]').addEventListener('click', () => dialog.close());
  dialog.querySelector('[data-lightbox-prev]').addEventListener('click', () => show(current - 1));
  dialog.querySelector('[data-lightbox-next]').addEventListener('click', () => show(current + 1));
  dialog.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      show(current + (event.key === 'ArrowRight' ? 1 : -1));
    }
  });
  dialog.addEventListener('close', () => {
    document.documentElement.classList.remove('feedback-gallery-open');
    image.removeAttribute('src');
    opener?.focus({ preventScroll: true });
  });
  window.addEventListener('hashchange', () => revealProject(location.hash.slice(1), false));
  document.querySelectorAll('.feedback-work-project').forEach(project => {
    project.addEventListener('toggle', () => {
      requestAnimationFrame(() => window.ScrollTrigger?.refresh());
    });
  });
  revealProject(location.hash.slice(1), false);
})();
