/**
 * OK Computer: global interaction fixes
 * --------------------------------------------------
 * This module wires DOM events that were previously missing from
 * the OK Computer personal page. Each helper accepts an optional
 * root element so it can be composed with shadow DOM, micro-frontends
 * or server-side rendered hydration flows.
 */

/**
 * Attach a click handler to the education "add" button. The button is
 * expected to exist once the form is rendered. When it does not, the
 * function silently returns so late hydration can call it again.
 *
 * @param {ParentNode} [root=document]
 * @param {(event: MouseEvent) => void} [onAdd]
 */
export function bindEducationAdd(root = document, onAdd) {
  const button = root.querySelector('[data-education-add]');
  if (!button) return;

  if (button.dataset.bound === 'true') return;

  const handler = (event) => {
    event.preventDefault();
    if (typeof onAdd === 'function') {
      onAdd(event);
    }

    const target = event.currentTarget;
    target.dispatchEvent(new CustomEvent('education:add', { bubbles: true }));
  };

  button.addEventListener('click', handler);
  button.dataset.bound = 'true';
}

/**
 * Make award rows expandable and allow inline creation via the dedicated
 * "add" controls. Both operations emit custom events so that existing
 * stores can pick them up without the caller having to manage DOM state.
 *
 * @param {ParentNode} [root=document]
 */
export function bindAwardRows(root = document) {
  const rows = Array.from(root.querySelectorAll('[data-award-row]'));
  if (!rows.length) return;

  rows.forEach((row) => {
    if (row.dataset.bound === 'true') return;

    const toggle = () => {
      const expanded = row.classList.toggle('is-expanded');
      row.dispatchEvent(
        new CustomEvent('award:toggle', {
          bubbles: true,
          detail: { expanded, id: row.dataset.awardRow }
        })
      );
    };

    row.addEventListener('click', (event) => {
      if (event.target.closest('[data-award-action]')) return;
      toggle();
    });

    const addButton = row.querySelector('[data-award-action="add"]');
    if (addButton) {
      addButton.addEventListener('click', (event) => {
        event.stopPropagation();
        row.dispatchEvent(
          new CustomEvent('award:add', {
            bubbles: true,
            detail: { id: row.dataset.awardRow }
          })
        );
      });
    }

    row.dataset.bound = 'true';
  });
}

/**
 * Attach upload click handlers. The actual upload mechanism is resolved via
 * the provided factory so the implementation can switch between Aliyun Drive
 * and MinIO without touching the DOM logic.
 *
 * @param {ParentNode} [root=document]
 * @param {(trigger: HTMLElement) => { open: () => void }} [uploaderFactory]
 */
export function bindAttachmentUploads(root = document, uploaderFactory) {
  const triggers = Array.from(root.querySelectorAll('[data-upload-trigger]'));
  if (!triggers.length) return;

  triggers.forEach((trigger) => {
    if (trigger.dataset.bound === 'true') return;

    let uploader;
    trigger.addEventListener('click', async (event) => {
      event.preventDefault();
      if (!uploader && typeof uploaderFactory === 'function') {
        uploader = await uploaderFactory(trigger);
      }

      if (uploader && typeof uploader.open === 'function') {
        await uploader.open();
      }

      trigger.dispatchEvent(
        new CustomEvent('upload:trigger', {
          bubbles: true,
          detail: { trigger }
        })
      );
    });

    trigger.dataset.bound = 'true';
  });
}

/**
 * Ensure that the PubMed input emits a blur event that pushes data into the
 * store. The handler can be provided from the caller or configured via the
 * `data-pubmed-sync` attribute.
 *
 * @param {ParentNode} [root=document]
 * @param {(value: string, input: HTMLInputElement) => void} [onBlur]
 */
export function bindPubMedBlur(root = document, onBlur) {
  const input = root.querySelector('input[data-pubmed-id]');
  if (!input || input.dataset.bound === 'true') return;

  const handler = () => {
    const value = input.value.trim();
    if (typeof onBlur === 'function') {
      onBlur(value, input);
    }

    input.dispatchEvent(
      new CustomEvent('pubmed:update', {
        bubbles: true,
        detail: { value }
      })
    );
  };

  input.addEventListener('blur', handler);
  input.dataset.bound = 'true';
}

/**
 * Wire a store subscription to keep the cart badge in sync. The function
 * expects a Pinia-like store that exposes `$subscribe`. The badge element
 * is updated with the total item count and toggles a modifier class when
 * the cart is empty.
 *
 * @param {{ $subscribe: (fn: Function) => void, items?: Array<{ quantity?: number }> }} store
 * @param {HTMLElement} badgeElement
 */
export function bindCartBadge(store, badgeElement) {
  if (!store || typeof store.$subscribe !== 'function' || !badgeElement) {
    return;
  }

  const render = () => {
    const items = Array.isArray(store.items) ? store.items : [];
    const total = items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
    badgeElement.textContent = String(total);
    badgeElement.classList.toggle('is-empty', total === 0);
  };

  store.$subscribe(render);
  render();
}

/**
 * Render a PDF preview by awaiting the asynchronous factory before writing
 * the resulting blob URL into the preview element. This prevents the
 * premature white screen that occurred when the consumer attempted to use
 * the link before the PDF buffer existed.
 *
 * @param {HTMLElement} previewElement
 * @param {() => Promise<Uint8Array|Blob>} pdfFactory
 */
export async function renderPdfPreview(previewElement, pdfFactory) {
  if (!previewElement || typeof pdfFactory !== 'function') return;

  previewElement.classList.add('is-loading');
  try {
    const pdfSource = await pdfFactory();
    const blob = pdfSource instanceof Blob ? pdfSource : new Blob([pdfSource], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    previewElement.setAttribute('src', url);
    previewElement.dispatchEvent(
      new CustomEvent('pdf:ready', { bubbles: true, detail: { url } })
    );
  } finally {
    previewElement.classList.remove('is-loading');
  }
}

/**
 * Convenience initializer for single-page bootstrap flows.
 *
 * @param {object} options
 */
export function initInteractions(options = {}) {
  const {
    root = document,
    onEducationAdd,
    onPubMedBlur,
    uploaderFactory,
    cartStore,
    cartBadge
  } = options;

  bindEducationAdd(root, onEducationAdd);
  bindAwardRows(root);
  bindAttachmentUploads(root, uploaderFactory);
  bindPubMedBlur(root, onPubMedBlur);
  if (cartStore && cartBadge) {
    bindCartBadge(cartStore, cartBadge);
  }
}

export default {
  bindEducationAdd,
  bindAwardRows,
  bindAttachmentUploads,
  bindPubMedBlur,
  bindCartBadge,
  renderPdfPreview,
  initInteractions
};
