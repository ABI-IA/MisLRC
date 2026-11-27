document.addEventListener('DOMContentLoaded', () => {
  const modal = document.getElementById('modal');
  const modalTitle = document.getElementById('modalTitle');
  const modalContent = document.getElementById('modalContent');
  const modalDownload = document.getElementById('modalDownload');
  const modalClose = document.getElementById('modalClose');

  let activeDownloadUrl = '';

  document.querySelectorAll('.lrc-card').forEach(card => {
    card.addEventListener('click', (e) => {
      // Si hizo clic directamente en el enlace de descarga, no abrimos el modal
      if (e.target.closest('.btn-descargar-directo')) return;

      const nombre = card.dataset.nombre || 'Letra';
      const rawContentEl = card.querySelector('.lrc-raw-content');
      const content = rawContentEl ? rawContentEl.innerHTML : '';
      activeDownloadUrl = card.dataset.descargar || '#';

      modalTitle.textContent = nombre.replace(/\.lrc$/i, '');
      modalContent.textContent = content;
      modal.classList.remove('hidden');
    });
  });

  if (modalClose) {
    modalClose.addEventListener('click', () => modal.classList.add('hidden'));
  }

  if (modal) {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.add('hidden');
    });
  }

  if (modalDownload) {
    modalDownload.addEventListener('click', () => {
      if (activeDownloadUrl && activeDownloadUrl !== '#') {
        window.location.href = activeDownloadUrl;
      }
    });
  }
});
