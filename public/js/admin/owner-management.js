(() => {
  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    })[character]);
  }

  function formatDate(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '-' : date.toLocaleString('id-ID');
  }

  async function requestOwner(path, options = {}) {
    const response = await fetch(`/api/admin/owner/${path}`, {
      credentials: 'same-origin',
      ...options
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || 'Permintaan manajemen admin gagal.');
    return result;
  }

  async function renderOwnerManagement() {
    const requestsBody = document.getElementById('owner-requests-tbody');
    const adminsBody = document.getElementById('owner-admins-tbody');
    if (!requestsBody || !adminsBody) return;
    requestsBody.innerHTML = '<tr><td colspan="5" class="px-4 py-6 text-center text-slate-500">Memuat permintaan…</td></tr>';
    adminsBody.innerHTML = '<tr><td colspan="5" class="px-4 py-6 text-center text-slate-500">Memuat admin…</td></tr>';

    try {
      const [{ requests }, { admins }] = await Promise.all([
        requestOwner('requests'),
        requestOwner('admins')
      ]);
      requestsBody.innerHTML = requests.length ? requests.map(item => `
        <tr>
          <td class="px-4 py-3 font-semibold text-slate-900">${escapeHtml(item.fullName)}</td>
          <td class="px-4 py-3">${escapeHtml(item.username)}</td>
          <td class="px-4 py-3">${escapeHtml(item.email)}</td>
          <td class="px-4 py-3">${escapeHtml(formatDate(item.createdAt))}</td>
          <td class="px-4 py-3"><div class="flex gap-2">
            <button type="button" data-owner-decision="approve" data-request-id="${item.id}" class="rounded-lg bg-emerald-600 px-3 py-2 font-bold text-white hover:bg-emerald-700">Setujui</button>
            <button type="button" data-owner-decision="reject" data-request-id="${item.id}" class="rounded-lg bg-red-600 px-3 py-2 font-bold text-white hover:bg-red-700">Tolak</button>
          </div></td>
        </tr>`).join('') : '';
      document.getElementById('owner-requests-empty').hidden = requests.length > 0;
      adminsBody.innerHTML = admins.map(admin => `
        <tr>
          <td class="px-4 py-3 font-semibold text-slate-900">${escapeHtml(admin.fullName)}</td>
          <td class="px-4 py-3">${escapeHtml(admin.username)}</td>
          <td class="px-4 py-3">${escapeHtml(admin.email)}</td>
          <td class="px-4 py-3">${escapeHtml(formatDate(admin.createdAt))}</td>
          <td class="px-4 py-3"><button type="button" data-delete-admin="${admin.id}" class="rounded-lg border border-red-200 px-3 py-2 font-bold text-red-700 hover:bg-red-50">Hapus admin</button></td>
        </tr>`).join('');
      document.getElementById('owner-admin-count').textContent = `${admins.length} admin`;
      document.getElementById('admin-tab-owner-badge').textContent = String(requests.length);
      wireActions(requestsBody, adminsBody);
    } catch (error) {
      requestsBody.innerHTML = `<tr><td colspan="5" class="px-4 py-6 text-center text-red-700">${escapeHtml(error.message)}</td></tr>`;
      adminsBody.innerHTML = '';
      showToast(`Gagal memuat manajemen admin: ${error.message}`, 'error');
    }
  }

  function wireActions(requestsBody, adminsBody) {
    if (requestsBody.dataset.actionsWired) return;
    requestsBody.dataset.actionsWired = 'true';
    requestsBody.addEventListener('click', async event => {
      const button = event.target.closest('[data-owner-decision]');
      if (!button) return;
      const action = button.dataset.ownerDecision;
      const decisionName = action === 'approve' ? 'menyetujui' : 'menolak';
      if (!await window.confirmDialog(`Anda akan ${decisionName} permintaan pendaftaran admin ini.`, {
        title: `Konfirmasi ${decisionName} permintaan`,
        confirmLabel: action === 'approve' ? 'Setujui permintaan' : 'Tolak permintaan',
        destructive: action !== 'approve',
      })) return;
      button.disabled = true;
      try {
        const result = await requestOwner(`requests/${encodeURIComponent(button.dataset.requestId)}/decision`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ decision: action })
        });
        showToast(`${result.message}${result.emailSent ? ' Email pemohon terkirim.' : ' Email pemohon gagal dikirim.'}`, result.emailSent ? 'success' : 'error');
        await renderOwnerManagement();
      } catch (error) {
        button.disabled = false;
        showToast(`Gagal memproses permintaan: ${error.message}`, 'error');
      }
    });
    adminsBody.addEventListener('click', async event => {
      const button = event.target.closest('[data-delete-admin]');
      if (!button) return;
      if (!await window.confirmDialog('Akses admin akan dihapus dan sesi yang sedang aktif akan dihentikan.', {
        title: 'Hapus akses admin?',
        confirmLabel: 'Hapus admin',
        destructive: true,
      })) return;
      button.disabled = true;
      try {
        const result = await requestOwner(`admins/${encodeURIComponent(button.dataset.deleteAdmin)}`, {
          method: 'DELETE'
        });
        showToast(`${result.message}${result.emailSent ? ' Email pemberitahuan terkirim.' : ' Email pemberitahuan gagal dikirim.'}`, result.emailSent ? 'success' : 'error');
        await renderOwnerManagement();
      } catch (error) {
        button.disabled = false;
        showToast(`Gagal menghapus admin: ${error.message}`, 'error');
      }
    });
  }

  window.renderOwnerManagement = renderOwnerManagement;
})();
