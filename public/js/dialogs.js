(() => {
  let dialogSequence = 0;

  function openDialog({ title, message, initialValue, placeholder, confirmLabel, cancelLabel, destructive, prompt }) {
    const dialog = document.createElement('dialog');
    dialog.className = 'app-confirm-dialog';
    const titleId = `app-dialog-title-${++dialogSequence}`;
    dialog.setAttribute('aria-labelledby', titleId);
    const heading = document.createElement('h2');
    heading.id = titleId;
    heading.className = 'text-base font-bold text-slate-900';
    heading.textContent = title;

    const header = document.createElement('div');
    header.className = 'app-confirm-dialog__header';
    header.append(heading);

    const body = document.createElement('div');
    body.className = 'app-confirm-dialog__body';
    const description = document.createElement('p');
    description.textContent = message;
    body.append(description);

    let input;
    if (prompt) {
      input = document.createElement('input');
      input.type = 'text';
      input.value = initialValue || '';
      input.placeholder = placeholder || '';
      input.maxLength = 500;
      input.setAttribute('aria-label', title);
      input.required = Boolean(prompt.required);
      body.append(input);
    }

    const form = document.createElement('form');
    form.method = 'dialog';
    form.append(header, body);

    const actions = document.createElement('div');
    actions.className = 'app-confirm-dialog__actions';

    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = cancelLabel || 'Batal';
    cancel.addEventListener('click', () => dialog.close('cancel'));

    const confirm = document.createElement('button');
    confirm.type = 'submit';
    confirm.textContent = confirmLabel || 'Lanjutkan';
    if (destructive) confirm.dataset.variant = 'danger';
    actions.append(cancel, confirm);
    form.append(actions);
    dialog.append(form);
    document.body.append(dialog);

    return new Promise(resolve => {
      dialog.addEventListener('close', () => {
        const confirmed = dialog.returnValue === 'confirm';
        const result = prompt
          ? confirmed ? input.value : null
          : confirmed;
        dialog.remove();
        resolve(result);
      }, { once: true });
      form.addEventListener('submit', event => {
        event.preventDefault();
        dialog.close('confirm');
      });
      dialog.showModal();
      (input || cancel).focus();
    });
  }

  window.confirmDialog = (message, options = {}) => openDialog({
    title: options.title || 'Konfirmasi',
    message,
    confirmLabel: options.confirmLabel || 'Lanjutkan',
    cancelLabel: options.cancelLabel || 'Batal',
    destructive: Boolean(options.destructive),
  });

  window.promptDialog = (message, initialValue = '', options = {}) => openDialog({
    title: options.title || 'Masukkan keterangan',
    message,
    initialValue,
    placeholder: options.placeholder,
    confirmLabel: options.confirmLabel || 'Simpan',
    cancelLabel: options.cancelLabel || 'Batal',
    destructive: false,
    prompt: { required: Boolean(options.required) },
  });
})();
