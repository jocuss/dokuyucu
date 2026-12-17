/**
 * DOKUYUCU - Erisilebilir Modal Yoneticisi
 */

let activeOverlay = null;

export function closeModal() {
  if (activeOverlay) {
    activeOverlay.remove();
    activeOverlay = null;
  }
}

export function openModal({ title, contentHtml, onMount, size = 'md' }) {
  closeModal();

  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal modal-${size}" role="dialog" aria-modal="true">
      <div class="modal-header">
        <h3 class="modal-title">${title}</h3>
        <button type="button" class="btn-icon modal-close" aria-label="Kapat">&times;</button>
      </div>
      <div class="modal-body">${contentHtml}</div>
    </div>
  `;

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay || e.target.closest('.modal-close')) {
      closeModal();
    }
  });

  const escHandler = (e) => {
    if (e.key === 'Escape') {
      closeModal();
      document.removeEventListener('keydown', escHandler);
    }
  };
  document.addEventListener('keydown', escHandler);

  document.body.appendChild(overlay);
  activeOverlay = overlay;

  if (typeof onMount === 'function') {
    onMount(overlay.querySelector('.modal-body'), closeModal);
  }
}

export function confirmDialog({ title = 'Onay', message, confirmText = 'Onayla', danger = false }) {
  return new Promise((resolve) => {
    openModal({
      title,
      size: 'sm',
      contentHtml: `
        <p class="text-muted mb-4">${message}</p>
        <div class="flex justify-end gap-2">
          <button type="button" class="btn btn-secondary" data-cancel>İptal</button>
          <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-confirm>${confirmText}</button>
        </div>
      `,
      onMount: (body, close) => {
        body.querySelector('[data-cancel]').addEventListener('click', () => {
          close();
          resolve(false);
        });
        body.querySelector('[data-confirm]').addEventListener('click', () => {
          close();
          resolve(true);
        });
      }
    });
  });
}
