// ARE Travels — Admin Panel & PWA App Controller

let firebaseAuth = null;
let firebaseSdk = null;
let adminToken = '';
let adminData = null;
let currentTab = 'enquiries';
let deferredInstallPrompt = null;

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  const installBtn = document.getElementById('install-pwa-btn');
  if (installBtn) {
    installBtn.classList.remove('hidden');
    installBtn.classList.add('flex');
  }
});

async function initFirebaseAuth() {
  if (firebaseAuth) return firebaseAuth;
  const cfgRes = await fetch('/api/auth-config');
  const cfgData = await cfgRes.json();
  if (!cfgData.configured || !cfgData.firebaseConfig?.apiKey) {
    throw new Error('Admin authentication is not configured yet.');
  }
  const [appMod, authMod] = await Promise.all([
    import('https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js')
  ]);
  firebaseSdk = authMod;
  const fbApp = appMod.getApps().length
    ? appMod.getApp()
    : appMod.initializeApp(cfgData.firebaseConfig);
  firebaseAuth = authMod.getAuth(fbApp);
  return firebaseAuth;
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(msg, isError = false) {
  const el = document.getElementById('admin-toast');
  el.textContent = msg;
  el.className = `fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl text-sm font-semibold shadow-xl border ${
    isError
      ? 'bg-rose-50 border-rose-300 text-rose-800'
      : 'bg-emerald-50 border-emerald-300 text-emerald-800'
  }`;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 3200);
}

async function withButtonLoading(btn, loadingText, fn) {
  if (!btn) return fn();
  if (btn.dataset.busy === 'true') return;
  btn.dataset.busy = 'true';
  const prevDisabled = btn.disabled;
  const prevHtml = btn.innerHTML;
  btn.disabled = true;
  btn.classList.add('opacity-75', 'cursor-not-allowed');
  btn.innerHTML = `<span class="inline-flex items-center justify-center gap-1.5"><span class="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin shrink-0"></span><span>${escapeHtml(loadingText)}</span></span>`;
  try {
    return await fn();
  } finally {
    btn.dataset.busy = 'false';
    btn.disabled = prevDisabled;
    btn.classList.remove('opacity-75', 'cursor-not-allowed');
    btn.innerHTML = prevHtml;
  }
}

async function api(url, options = {}) {
  if (firebaseAuth?.currentUser) {
    adminToken = await firebaseAuth.currentUser.getIdToken();
  }
  const headers = { ...(options.headers || {}) };
  if (adminToken) headers.Authorization = `Bearer ${adminToken}`;
  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 || res.status === 403) {
    await logout(false);
    throw new Error(data.error || 'Access denied or session expired');
  }
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

function showView(isLoggedIn) {
  document.getElementById('auth-loading-view')?.classList.add('hidden');
  document.getElementById('login-view').classList.toggle('hidden', isLoggedIn);
  document.getElementById('dashboard-view').classList.toggle('hidden', !isLoggedIn);
  if (window.lucide) window.lucide.createIcons();
}

async function logout(callServer = true) {
  if (callServer && adminToken) {
    fetch('/api/admin/logout', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` }
    }).catch(() => {});
  }
  if (firebaseAuth && firebaseSdk?.signOut) {
    await firebaseSdk.signOut(firebaseAuth).catch(() => {});
  }
  adminToken = '';
  showView(false);
}

async function loadAdminData() {
  try {
    adminData = await api('/api/admin/data');
    showView(true);
    renderCounts();
    renderEnquiries();
    renderTracking();
    renderSlides();
    renderServices();
    renderChecklists();
    renderAnnouncements();
    switchTab(currentTab);
    if (window.lucide) window.lucide.createIcons();
  } catch (err) {
    console.error(err);
    showView(false);
    throw err;
  }
}

function switchTab(tab) {
  currentTab = tab;
  document.querySelectorAll('.tab-panel').forEach((p) => p.classList.add('hidden'));
  document.getElementById(`tab-${tab}`)?.classList.remove('hidden');

  document.querySelectorAll('.admin-tab').forEach((btn) => {
    const active = btn.dataset.tab === tab;
    btn.className = `admin-tab px-4 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap transition ${
      active
        ? 'bg-slate-900 text-white shadow-sm'
        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
    }`;
  });
}

function renderCounts() {
  document.getElementById('count-enquiries').textContent = (adminData.enquiries || []).length;
  document.getElementById('count-tracking').textContent = (adminData.tracking || []).length;
  document.getElementById('count-slides').textContent = (adminData.slides || []).length;
  document.getElementById('count-services').textContent = (adminData.services || []).length;
  document.getElementById('count-checklists').textContent = (adminData.checklists || []).length;
  document.getElementById('count-announcements').textContent = (adminData.announcements?.cards || []).length;
}

function renderEnquiries() {
  const list = document.getElementById('enquiries-list');
  const enquiries = adminData.enquiries || [];
  if (!enquiries.length) {
    list.innerHTML = `<div class="col-span-full light-card rounded-2xl p-8 text-center text-slate-500 text-sm">Abhi koi enquiry nahi aayi hai.</div>`;
    return;
  }

  list.innerHTML = enquiries
    .map(
      (enq) => `
      <div class="light-card rounded-2xl p-5 space-y-3">
        <div class="flex items-start justify-between gap-3">
          <div>
            <div class="font-bold text-slate-900 text-base">${escapeHtml(enq.name)}</div>
            <div class="text-xs text-sky-700 font-semibold">${escapeHtml(enq.service)}</div>
          </div>
          <select
            class="enq-status-select px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-300 text-xs font-bold text-slate-800"
            data-id="${escapeHtml(enq.id)}"
          >
            <option value="New" ${enq.status === 'New' ? 'selected' : ''}>New</option>
            <option value="Contacted" ${enq.status === 'Contacted' ? 'selected' : ''}>Contacted</option>
            <option value="Done" ${enq.status === 'Done' ? 'selected' : ''}>Done</option>
          </select>
        </div>

        <div class="text-sm text-slate-700 bg-slate-50 rounded-xl p-3 border border-slate-200">
          ${escapeHtml(enq.message || 'No additional message')}
        </div>

        ${
          enq.docPath
            ? `<div class="flex items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 text-xs">
                <span class="font-semibold text-amber-900 truncate">📎 ${escapeHtml(enq.docName || 'Attached Document')}</span>
                <button
                  type="button"
                  class="download-doc-btn px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold shrink-0 transition"
                  data-id="${escapeHtml(enq.id)}"
                  data-name="${escapeHtml(enq.docName || 'document')}"
                >
                  Download
                </button>
              </div>`
            : ''
        }

        <div class="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
          <div class="text-slate-500">${new Date(enq.createdAt).toLocaleString()}</div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" class="create-trk-from-enq-btn px-3 py-1.5 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 font-semibold" data-id="${escapeHtml(enq.id)}" data-name="${escapeHtml(enq.name)}" data-phone="${escapeHtml(enq.phone)}" data-service="${escapeHtml(enq.service)}">Create Tracking</button>
            <a href="tel:${escapeHtml(enq.phone)}" class="px-3 py-1.5 rounded-lg bg-sky-50 border border-sky-200 text-sky-800 font-semibold">Call: ${escapeHtml(enq.phone)}</a>
            <a href="https://wa.me/91${escapeHtml(enq.phone.replace(/\D/g, '').slice(-10))}" target="_blank" class="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">WhatsApp</a>
            <button class="del-enq-btn px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold" data-id="${escapeHtml(enq.id)}">Delete</button>
          </div>
        </div>
      </div>`
    )
    .join('');

  list.querySelectorAll('.create-trk-from-enq-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById('trk-enquiry-id').value = btn.dataset.id || '';
      document.getElementById('trk-name').value = btn.dataset.name || '';
      document.getElementById('trk-phone').value = btn.dataset.phone || '';
      setTrackingServiceField(btn.dataset.service || '');
      switchTab('tracking');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      showToast('Details filled! Click "+ Generate Tracking ID".');
    });
  });

  list.querySelectorAll('.enq-status-select').forEach((sel) => {
    sel.addEventListener('change', async () => {
      try {
        await api(`/api/admin/enquiries/${sel.dataset.id}`, {
          method: 'PUT',
          body: JSON.stringify({ status: sel.value })
        });
        showToast('Enquiry status updated');
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });

  list.querySelectorAll('.download-doc-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      withButtonLoading(btn, 'Downloading...', async () => {
        try {
          if (firebaseAuth?.currentUser) {
            adminToken = await firebaseAuth.currentUser.getIdToken();
          }
          const res = await fetch(`/api/admin/enquiries/${btn.dataset.id}/document`, {
            headers: { Authorization: `Bearer ${adminToken}` }
          });
          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            throw new Error(errData.error || 'Download failed');
          }
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = btn.dataset.name || 'document';
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });
  });

  list.querySelectorAll('.del-enq-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!confirm('Delete this enquiry?')) return;
      withButtonLoading(btn, 'Deleting...', async () => {
        try {
          await api(`/api/admin/enquiries/${btn.dataset.id}`, { method: 'DELETE' });
          showToast('Enquiry deleted');
          await loadAdminData();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });
  });
}

function renderSlides() {
  const list = document.getElementById('slides-list');
  const slides = sortByOrder(adminData.slides || []);
  list.innerHTML = slides
    .map(
      (s, index) => `
      <div class="light-card rounded-2xl overflow-hidden flex flex-col">
        <div class="relative h-40 bg-slate-100">
          <img src="${escapeHtml(s.imageUrl)}" alt="${escapeHtml(s.title)}" class="w-full h-full object-cover" />
          <span class="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-slate-900/90 text-white">
            #${s.order !== null && s.order !== undefined && s.order !== '' ? escapeHtml(String(s.order)) : index + 1}
          </span>
          <span class="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase ${
            s.active !== false ? 'bg-emerald-600 text-white' : 'bg-slate-600 text-white'
          }">
            ${s.active !== false ? 'Active' : 'Hidden'}
          </span>
        </div>
        <div class="p-4 flex-1 flex flex-col justify-between gap-3">
          <div>
            <div class="text-[11px] font-bold text-red-600 uppercase">${escapeHtml(s.badge || 'Slide')}</div>
            <div class="font-bold text-slate-900 text-base mt-0.5">${escapeHtml(s.title)}</div>
            <div class="text-xs text-slate-600 mt-1 line-clamp-2">${escapeHtml(s.subtitle)}</div>
          </div>
          <div class="space-y-2 pt-2 border-t border-slate-100">
            <div class="flex items-center justify-between gap-2 bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-200">
              <label class="text-[11px] font-semibold text-slate-600">Display Order:</label>
              <div class="flex items-center gap-1.5">
                <input
                  type="number"
                  min="1"
                  step="1"
                  value="${s.order !== null && s.order !== undefined ? escapeHtml(String(s.order)) : ''}"
                  placeholder="${index + 1}"
                  class="slide-order-input w-16 px-2 py-1 rounded-md bg-white border border-slate-300 text-xs font-bold text-slate-900 text-center focus:border-sky-600 focus:outline-none"
                  data-id="${escapeHtml(s.id)}"
                />
                <button type="button" class="save-slide-order-btn px-2.5 py-1 rounded-md bg-slate-900 text-white text-[11px] font-semibold hover:bg-slate-800 transition" data-id="${escapeHtml(s.id)}">
                  Set
                </button>
              </div>
            </div>
            <div class="flex items-center gap-2">
              <button class="toggle-slide-btn flex-1 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800" data-id="${escapeHtml(s.id)}" data-active="${s.active !== false}">
                ${s.active !== false ? 'Hide' : 'Show'}
              </button>
              <button class="del-slide-btn px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold" data-id="${escapeHtml(s.id)}">
                Delete
              </button>
            </div>
          </div>
        </div>
      </div>`
    )
    .join('');

  list.querySelectorAll('.save-slide-order-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      const input = list.querySelector(`.slide-order-input[data-id="${CSS.escape(id)}"]`);
      const rawVal = input ? input.value.trim() : '';
      const order = rawVal === '' ? null : Number(rawVal);
      if (order !== null && (!Number.isFinite(order) || order < 1)) {
        showToast('Please enter a valid number (1 or higher)', true);
        return;
      }
      withButtonLoading(btn, 'Saving...', async () => {
        try {
          await api(`/api/admin/slides/${id}`, {
            method: 'PUT',
            body: JSON.stringify({ order })
          });
          showToast('Banner order updated!');
          await loadAdminData();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });
  });

  list.querySelectorAll('.toggle-slide-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextActive = btn.dataset.active !== 'true';
      withButtonLoading(btn, nextActive ? 'Showing...' : 'Hiding...', async () => {
        try {
          await api(`/api/admin/slides/${btn.dataset.id}`, {
            method: 'PUT',
            body: JSON.stringify({ active: nextActive })
          });
          showToast('Slide updated');
          await loadAdminData();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });
  });

  list.querySelectorAll('.del-slide-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!confirm('Delete this banner slide?')) return;
      withButtonLoading(btn, 'Deleting...', async () => {
        try {
          await api(`/api/admin/slides/${btn.dataset.id}`, { method: 'DELETE' });
          showToast('Slide deleted');
          await loadAdminData();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });
  });
}

function sortByOrder(list = []) {
  return list
    .map((srv, idx) => ({ srv, idx }))
    .sort((a, b) => {
      const ordA =
        a.srv.order !== '' && a.srv.order !== null && a.srv.order !== undefined && Number.isFinite(Number(a.srv.order))
          ? Number(a.srv.order)
          : 9999;
      const ordB =
        b.srv.order !== '' && b.srv.order !== null && b.srv.order !== undefined && Number.isFinite(Number(b.srv.order))
          ? Number(b.srv.order)
          : 9999;
      if (ordA !== ordB) return ordA - ordB;
      return a.idx - b.idx;
    })
    .map((item) => item.srv);
}

function renderServices() {
  const list = document.getElementById('admin-services-list');
  const services = sortByOrder(adminData.services || []);
  list.innerHTML = services
    .map(
      (srv, index) => `
      <div class="light-card rounded-2xl p-4 flex flex-col justify-between gap-3">
        <div>
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5">
              <span class="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-slate-900 text-white">#${
                srv.order !== null && srv.order !== undefined && srv.order !== '' ? escapeHtml(String(srv.order)) : index + 1
              }</span>
              <span class="text-[11px] font-bold text-sky-700 uppercase">${escapeHtml(srv.category)}</span>
            </div>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${
              srv.active !== false ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-600'
            }">${srv.active !== false ? 'Active' : 'Hidden'}</span>
          </div>
          <div class="font-bold text-slate-900 text-base mt-1">${escapeHtml(srv.title)}</div>
          <div class="text-xs font-semibold text-red-600">${escapeHtml(srv.subtitle)}</div>
          <div class="text-xs text-slate-600 mt-2">${escapeHtml(srv.description)}</div>
        </div>
        <div class="space-y-2 pt-2 border-t border-slate-100 text-xs">
          <div class="flex items-center justify-between gap-2 bg-slate-50 rounded-lg px-2.5 py-1.5 border border-slate-200">
            <label class="text-[11px] font-semibold text-slate-600">Display Order:</label>
            <div class="flex items-center gap-1.5">
              <input
                type="number"
                min="1"
                step="1"
                value="${srv.order !== null && srv.order !== undefined ? escapeHtml(String(srv.order)) : ''}"
                placeholder="${index + 1}"
                class="srv-order-input w-16 px-2 py-1 rounded-md bg-white border border-slate-300 text-xs font-bold text-slate-900 text-center focus:border-sky-600 focus:outline-none"
                data-id="${escapeHtml(srv.id)}"
              />
              <button type="button" class="save-order-btn px-2.5 py-1 rounded-md bg-slate-900 text-white text-[11px] font-semibold hover:bg-slate-800 transition" data-id="${escapeHtml(srv.id)}">
                Set
              </button>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <button class="edit-srv-btn flex-1 py-1.5 rounded-lg bg-sky-50 border border-sky-200 text-sky-800 font-semibold" data-id="${escapeHtml(srv.id)}">Edit</button>
            <button class="toggle-srv-btn px-3 py-1.5 rounded-lg bg-slate-100 text-slate-800 font-semibold" data-id="${escapeHtml(srv.id)}" data-active="${srv.active !== false}">
              ${srv.active !== false ? 'Hide' : 'Show'}
            </button>
            <button class="del-srv-btn px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold" data-id="${escapeHtml(srv.id)}">Del</button>
          </div>
        </div>
      </div>`
    )
    .join('');

  list.querySelectorAll('.save-order-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      const input = list.querySelector(`.srv-order-input[data-id="${CSS.escape(id)}"]`);
      const rawVal = input ? input.value.trim() : '';
      const order = rawVal === '' ? null : Number(rawVal);
      if (order !== null && (!Number.isFinite(order) || order < 1)) {
        showToast('Please enter a valid number (1 or higher)', true);
        return;
      }
      withButtonLoading(btn, 'Saving...', async () => {
        try {
          await api(`/api/admin/services/${id}`, {
            method: 'PUT',
            body: JSON.stringify({ order })
          });
          showToast('Service order updated!');
          await loadAdminData();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });
  });

  list.querySelectorAll('.edit-srv-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const srv = services.find((s) => s.id === btn.dataset.id);
      if (!srv) return;
      document.getElementById('srv-edit-id').value = srv.id;
      document.getElementById('srv-title').value = srv.title;
      document.getElementById('srv-subtitle').value = srv.subtitle || '';
      document.getElementById('srv-category').value = srv.category;
      document.getElementById('srv-badge').value = srv.badge || '';
      document.getElementById('srv-icon').value = srv.icon || 'Globe';
      document.getElementById('srv-order').value =
        srv.order !== null && srv.order !== undefined ? String(srv.order) : '';
      document.getElementById('srv-desc').value = srv.description || '';
      document.getElementById('service-form-heading').textContent = `Edit Service: ${srv.title}`;
      document.getElementById('srv-cancel-edit').classList.remove('hidden');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  list.querySelectorAll('.toggle-srv-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextActive = btn.dataset.active !== 'true';
      withButtonLoading(btn, nextActive ? 'Showing...' : 'Hiding...', async () => {
        try {
          await api(`/api/admin/services/${btn.dataset.id}`, {
            method: 'PUT',
            body: JSON.stringify({ active: nextActive })
          });
          showToast('Service visibility updated');
          await loadAdminData();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });
  });

  list.querySelectorAll('.del-srv-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!confirm('Delete this service?')) return;
      withButtonLoading(btn, 'Deleting...', async () => {
        try {
          await api(`/api/admin/services/${btn.dataset.id}`, { method: 'DELETE' });
          showToast('Service deleted');
          await loadAdminData();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });
  });
}

function renderChecklists() {
  const list = document.getElementById('admin-checklists-list');
  const checklists = adminData.checklists || [];
  list.innerHTML = checklists
    .map(
      (c) => `
      <div class="light-card rounded-2xl p-5 flex flex-col justify-between gap-3">
        <div>
          <h3 class="font-bold text-slate-900 text-base mb-2">${escapeHtml(c.title)}</h3>
          <ul class="space-y-1 text-xs text-slate-700 list-disc pl-4">
            ${(c.items || []).map((i) => `<li>${escapeHtml(i)}</li>`).join('')}
          </ul>
        </div>
        <button class="del-chk-btn self-end px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold" data-id="${escapeHtml(c.id)}">
          Delete Checklist
        </button>
      </div>`
    )
    .join('');

  list.querySelectorAll('.del-chk-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!confirm('Delete this checklist?')) return;
      withButtonLoading(btn, 'Deleting...', async () => {
        try {
          await api(`/api/admin/checklists/${btn.dataset.id}`, { method: 'DELETE' });
          showToast('Checklist deleted');
          await loadAdminData();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });
  });
}

function renderAnnouncements() {
  const ann = adminData.announcements || {};
  const tickerInput = document.getElementById('ann-ticker-input');
  if (tickerInput) {
    tickerInput.value = ann.tickerText || '';
  }

  const list = document.getElementById('admin-announcements-list');
  const cards = ann.cards || [];
  if (!list) return;
  if (!cards.length) {
    list.innerHTML = `<div class="col-span-full light-card rounded-2xl p-8 text-center text-slate-500 text-sm">Abhi koi announcement card nahi hai. Upar form se add karein.</div>`;
    return;
  }

  list.innerHTML = cards
    .map(
      (c) => `
      <div class="light-card rounded-2xl p-4 flex flex-col justify-between gap-3">
        <div>
          <div class="flex items-center justify-between gap-2">
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-50 text-red-700 border border-red-200 uppercase">${escapeHtml(c.badge || 'UPDATE')}</span>
            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${
              c.active !== false ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-600'
            }">${c.active !== false ? 'Active' : 'Hidden'}</span>
          </div>
          <div class="font-bold text-slate-900 text-base mt-2">${escapeHtml(c.title)}</div>
          <div class="text-xs text-slate-600 mt-1">${escapeHtml(c.message)}</div>
        </div>
        <div class="flex items-center gap-2 pt-2 border-t border-slate-100 text-xs">
          <button class="toggle-ann-btn flex-1 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold" data-id="${escapeHtml(c.id)}" data-active="${c.active !== false}">
            ${c.active !== false ? 'Hide' : 'Show'}
          </button>
          <button class="del-ann-btn px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold" data-id="${escapeHtml(c.id)}">
            Delete
          </button>
        </div>
      </div>`
    )
    .join('');

  list.querySelectorAll('.toggle-ann-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextActive = btn.dataset.active !== 'true';
      withButtonLoading(btn, nextActive ? 'Showing...' : 'Hiding...', async () => {
        try {
          await api(`/api/admin/announcements/cards/${btn.dataset.id}`, {
            method: 'PUT',
            body: JSON.stringify({ active: nextActive })
          });
          showToast('Announcement updated');
          await loadAdminData();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });
  });

  list.querySelectorAll('.del-ann-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!confirm('Delete this announcement card?')) return;
      withButtonLoading(btn, 'Deleting...', async () => {
        try {
          await api(`/api/admin/announcements/cards/${btn.dataset.id}`, { method: 'DELETE' });
          showToast('Announcement deleted');
          await loadAdminData();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });
  });
}

function getFunnySecurityPopupContent(errOrMsg = '') {
  const code = typeof errOrMsg === 'object' && errOrMsg !== null ? String(errOrMsg.code || '') : '';
  const rawMsg = typeof errOrMsg === 'object' && errOrMsg !== null ? String(errOrMsg.message || '') : String(errOrMsg || '');
  const msg = `${code} ${rawMsg}`.toLowerCase();

  if (
    (typeof navigator !== 'undefined' && navigator.onLine === false) ||
    msg.includes('network-request-failed') ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('load failed') ||
    msg.includes('timeout')
  ) {
    return {
      emoji: '📡',
      tag: '🌐 No Internet Connection',
      title: 'Internet Nahi Chal Raha!',
      message:
        'Aapka Wi-Fi ya Mobile Data disconnect lag raha hai. Kripya internet connection check karke dubara try karein.'
    };
  }
  if (
    msg.includes('admin-restricted-operation') ||
    msg.includes('operation-not-allowed') ||
    msg.includes('access denied') ||
    msg.includes('unauthorized') ||
    msg.includes('403')
  ) {
    return {
      emoji: '🔐',
      tag: '🔒 Authorized Access Only',
      title: 'Access Allowed Nahi Hai',
      message:
        'Yeh account ARE Travels Admin Panel ke liye registered nahi hai. Kripya authorized admin email se hi login karein.'
    };
  }
  if (
    msg.includes('invalid-credential') ||
    msg.includes('wrong-password') ||
    msg.includes('user-not-found') ||
    msg.includes('invalid-email')
  ) {
    return {
      emoji: '🔑',
      tag: '⚠️ Invalid Credentials',
      title: 'Arre Bhai, Galat Email ya Password!',
      message:
        'Email ya password match nahi hua! Lagta hai keyboard thoda sleepy hai — ek baar check karke phir se try karein.'
    };
  }
  if (msg.includes('too-many-requests')) {
    return {
      emoji: '😅',
      tag: '⏳ Cooldown Active',
      title: 'Thoda Saans Le Lo Bhai!',
      message:
        'Itni speed me try mat karo, server bhi chai peene chala gaya hai! 2 minute baad aaram se try karein.'
    };
  }
  if (msg.includes('popup-blocked')) {
    return {
      emoji: '🪟',
      tag: 'Browser Popup Blocked',
      title: 'Browser Ne Popup Rok Diya!',
      message: 'Aapke browser ne Google login window block kar di hai. Kripya popups allow karke dubara try karein.'
    };
  }
  if (msg.includes('popup-closed-by-user') || msg.includes('cancelled-popup-request')) {
    return {
      emoji: '🚪',
      tag: 'Google Sign-In',
      title: 'Arey, Window Band Kar Di?',
      message: 'Google login popup poora hone se pehle hi band ho gaya. Dubara click karke login karein!'
    };
  }
  if (msg.includes('user-disabled')) {
    return {
      emoji: '⛔',
      tag: 'Account Disabled',
      title: 'Account Band Hai',
      message: 'Yeh admin account abhi disable kiya gaya hai. Kripya support se sampark karein.'
    };
  }
  return {
    emoji: '🛡️',
    tag: '⚠️ Login Issue',
    title: 'Login Nahi Ho Paya',
    message: 'Kuch technical dikkat aa gayi hai. Kripya apna internet aur details check karke dubara try karein.'
  };
}

function showLoginError(errOrMsg) {
  if (document.getElementById('dashboard-view')?.classList.contains('hidden')) {
    showView(false);
  }
  const info = getFunnySecurityPopupContent(errOrMsg);
  const popup = document.getElementById('security-popup');
  if (popup) {
    document.getElementById('sec-popup-emoji').textContent = info.emoji;
    document.getElementById('sec-popup-tag').textContent = info.tag;
    document.getElementById('sec-popup-title').textContent = info.title;
    document.getElementById('sec-popup-msg').textContent = info.message;
    popup.classList.remove('hidden');
  }

  const errEl = document.getElementById('login-error');
  if (errEl) {
    errEl.textContent = `${info.emoji} ${info.title} — ${info.message}`;
    errEl.classList.remove('hidden');
  }
}

function closeSecurityPopup() {
  document.getElementById('security-popup')?.classList.add('hidden');
}

document.addEventListener('DOMContentLoaded', () => {

  const emailInput = document.getElementById('login-email');
  const passwordInput = document.getElementById('login-password');
  const rememberInput = document.getElementById('login-remember');
  const togglePasswordBtn = document.getElementById('toggle-password-btn');
  const eyeOpenIcon = document.getElementById('eye-open-icon');
  const eyeClosedIcon = document.getElementById('eye-closed-icon');

  const savedRemember = localStorage.getItem('are_admin_remember');
  if (rememberInput && savedRemember !== null) {
    rememberInput.checked = savedRemember === 'true';
  }
  const savedEmail = localStorage.getItem('are_admin_saved_email');
  if (emailInput && savedEmail && (!rememberInput || rememberInput.checked)) {
    emailInput.value = savedEmail;
  }

  togglePasswordBtn?.addEventListener('click', () => {
    if (!passwordInput) return;
    const showing = passwordInput.type === 'text';
    passwordInput.type = showing ? 'password' : 'text';
    eyeOpenIcon?.classList.toggle('hidden', !showing);
    eyeClosedIcon?.classList.toggle('hidden', showing);
    togglePasswordBtn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
  });

  document.getElementById('sec-popup-close')?.addEventListener('click', closeSecurityPopup);
  document.getElementById('security-popup')?.addEventListener('click', (e) => {
    if (e.target.id === 'security-popup') closeSecurityPopup();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeSecurityPopup();
  });

  initFirebaseAuth()
    .then((auth) => {
      firebaseSdk.onAuthStateChanged(auth, async (user) => {
        if (!user) {
          adminToken = '';
          showView(false);
          return;
        }
        try {
          adminToken = await user.getIdToken(true);
          await loadAdminData();
        } catch (err) {
          showView(false);
          showLoginError(err);
        }
      });
    })
    .catch((err) => {
      showView(false);
      showLoginError(err);
    });

  // Email + Password Login
  document.getElementById('login-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const errEl = document.getElementById('login-error');
    errEl.classList.add('hidden');
    const submitBtn = e.target.querySelector('button[type="submit"]');
    withButtonLoading(submitBtn, 'Signing in...', async () => {
      try {
        const auth = await initFirebaseAuth();
        const email = document.getElementById('login-email').value.trim();
        const password = document.getElementById('login-password').value;
        const remember = document.getElementById('login-remember')?.checked !== false;

        localStorage.setItem('are_admin_remember', String(remember));
        if (remember) {
          localStorage.setItem('are_admin_saved_email', email);
        } else {
          localStorage.removeItem('are_admin_saved_email');
        }

        if (firebaseSdk.setPersistence) {
          await firebaseSdk.setPersistence(
            auth,
            remember ? firebaseSdk.browserLocalPersistence : firebaseSdk.browserSessionPersistence
          );
        }

        const cred = await firebaseSdk.signInWithEmailAndPassword(auth, email, password);
        adminToken = await cred.user.getIdToken();
        await loadAdminData();
      } catch (err) {
        showLoginError(err);
      }
    });
  });

  // Google Sign-In
  document.getElementById('google-login-btn')?.addEventListener('click', (e) => {
    const errEl = document.getElementById('login-error');
    errEl.classList.add('hidden');
    withButtonLoading(e.currentTarget, 'Connecting Google...', async () => {
      try {
        const auth = await initFirebaseAuth();
        const remember = document.getElementById('login-remember')?.checked !== false;
        localStorage.setItem('are_admin_remember', String(remember));
        if (firebaseSdk.setPersistence) {
          await firebaseSdk.setPersistence(
            auth,
            remember ? firebaseSdk.browserLocalPersistence : firebaseSdk.browserSessionPersistence
          );
        }
        const provider = new firebaseSdk.GoogleAuthProvider();
        const cred = await firebaseSdk.signInWithPopup(auth, provider);
        adminToken = await cred.user.getIdToken();
        await loadAdminData();
      } catch (err) {
        showLoginError(err);
      }
    });
  });

  document.getElementById('logout-btn')?.addEventListener('click', (e) =>
    withButtonLoading(e.currentTarget, 'Logging out...', () => logout(true))
  );
  document.getElementById('refresh-data-btn')?.addEventListener('click', (e) =>
    withButtonLoading(e.currentTarget, 'Refreshing...', () => loadAdminData())
  );

  document.querySelectorAll('.admin-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Upload Slide Image
  document.getElementById('slide-file')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const formData = new FormData();
    formData.append('image', file);
    try {
      showToast('Uploading image...');
      const data = await api('/api/admin/upload', { method: 'POST', body: formData });
      document.getElementById('slide-image-url').value = data.imageUrl;
      showToast('Image uploaded! Click "+ Add Slide" to publish.');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Add Slide
  document.getElementById('slide-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const submitBtn = e.target.querySelector('button[type="submit"]');
    const rawSlideOrder = document.getElementById('slide-order')?.value.trim() || '';
    withButtonLoading(submitBtn, 'Adding Slide...', async () => {
      try {
        await api('/api/admin/slides', {
          method: 'POST',
          body: JSON.stringify({
            title: document.getElementById('slide-title').value.trim(),
            badge: document.getElementById('slide-badge').value.trim(),
            subtitle: document.getElementById('slide-subtitle').value.trim(),
            imageUrl: document.getElementById('slide-image-url').value.trim(),
            ctaText: document.getElementById('slide-cta').value.trim() || 'Enquire Now',
            ctaLink: '#services',
            order: rawSlideOrder === '' ? null : Number(rawSlideOrder),
            active: true
          })
        });
        e.target.reset();
        showToast('New banner slide added!');
        await loadAdminData();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });

  // Add/Edit Service
  document.getElementById('service-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const submitBtn = e.target.querySelector('button[type="submit"]');
    const editId = document.getElementById('srv-edit-id').value;
    const rawOrder = document.getElementById('srv-order')?.value.trim() || '';
    const payload = {
      title: document.getElementById('srv-title').value.trim(),
      subtitle: document.getElementById('srv-subtitle').value.trim(),
      category: document.getElementById('srv-category').value,
      badge: document.getElementById('srv-badge').value.trim(),
      icon: document.getElementById('srv-icon').value,
      order: rawOrder === '' ? null : Number(rawOrder),
      description: document.getElementById('srv-desc').value.trim()
    };
    withButtonLoading(submitBtn, editId ? 'Updating...' : 'Saving...', async () => {
      try {
        if (editId) {
          await api(`/api/admin/services/${editId}`, { method: 'PUT', body: JSON.stringify(payload) });
          showToast('Service updated!');
        } else {
          await api('/api/admin/services', { method: 'POST', body: JSON.stringify(payload) });
          showToast('New service added!');
        }
        e.target.reset();
        document.getElementById('srv-edit-id').value = '';
        document.getElementById('service-form-heading').textContent = 'Add New Service';
        document.getElementById('srv-cancel-edit').classList.add('hidden');
        await loadAdminData();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });

  document.getElementById('srv-cancel-edit')?.addEventListener('click', () => {
    document.getElementById('service-form').reset();
    document.getElementById('srv-edit-id').value = '';
    document.getElementById('service-form-heading').textContent = 'Add New Service';
    document.getElementById('srv-cancel-edit').classList.add('hidden');
  });

  // Add Checklist
  document.getElementById('checklist-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const submitBtn = e.target.querySelector('button[type="submit"]');
    const items = document
      .getElementById('chk-items')
      .value.split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    withButtonLoading(submitBtn, 'Adding...', async () => {
      try {
        await api('/api/admin/checklists', {
          method: 'POST',
          body: JSON.stringify({
            title: document.getElementById('chk-title').value.trim(),
            items
          })
        });
        e.target.reset();
        showToast('Checklist added!');
        await loadAdminData();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });

  // Save Top Ticker Announcement
  document.getElementById('ticker-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const submitBtn = e.target.querySelector('button[type="submit"]');
    const tickerText = document.getElementById('ann-ticker-input')?.value.trim() || '';
    withButtonLoading(submitBtn, 'Saving...', async () => {
      try {
        await api('/api/admin/announcements/ticker', {
          method: 'PUT',
          body: JSON.stringify({ tickerText })
        });
        showToast('Top announcement bar updated!');
        await loadAdminData();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });

  // Add Announcement Card
  document.getElementById('announcement-card-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const submitBtn = e.target.querySelector('button[type="submit"]');
    withButtonLoading(submitBtn, 'Publishing...', async () => {
      try {
        await api('/api/admin/announcements/cards', {
          method: 'POST',
          body: JSON.stringify({
            title: document.getElementById('ann-card-title').value.trim(),
            badge: document.getElementById('ann-card-badge').value.trim() || 'UPDATE',
            message: document.getElementById('ann-card-msg').value.trim(),
            active: true
          })
        });
        e.target.reset();
        showToast('Announcement card published!');
        await loadAdminData();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });

  // PWA Install Prompt
  const installBtn = document.getElementById('install-pwa-btn');
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)')?.matches || window.navigator.standalone === true;
  if (installBtn && !isStandalone) {
    installBtn.classList.remove('hidden');
    installBtn.classList.add('flex');
  }

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    installBtn?.classList.add('hidden');
    showToast('ARE Admin App installed!');
  });

  installBtn?.addEventListener('click', async () => {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      const { outcome } = await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      if (outcome === 'accepted') {
        installBtn.classList.add('hidden');
      }
    } else {
      showToast('Browser ke URL bar me Install / Open in app icon, ya 3-dots menu → "Install App / Add to Home Screen" par click karein.');
    }
  });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
});

let trkSearchQuery = '';

const TRACKING_STATUS_OPTIONS = [
  'Received',
  'Documents Verified',
  'In Process',
  'Submitted',
  'Action Needed',
  'Payment Pending',
  'Ready',
  'Completed',
  'Cancelled / Rejected'
];

function setTrackingServiceField(val = '') {
  const sel = document.getElementById('trk-service');
  const custom = document.getElementById('trk-service-custom');
  if (!sel || !custom) return;
  const hasOption = Array.from(sel.options).some((o) => o.value === val && o.value !== '__other__');
  if (hasOption) {
    sel.value = val;
    custom.value = '';
    custom.classList.add('hidden');
    custom.required = false;
  } else if (val) {
    sel.value = '__other__';
    custom.value = val;
    custom.classList.remove('hidden');
    custom.required = true;
  } else {
    sel.value = '';
    custom.value = '';
    custom.classList.add('hidden');
    custom.required = false;
  }
}

function renderTracking() {
  const sel = document.getElementById('trk-service');
  if (sel) {
    const prevVal = sel.value;
    const serviceOpts = (adminData.services || [])
      .map((s) => `<option value="${escapeHtml(s.title)}">${escapeHtml(s.title)}</option>`)
      .join('');
    sel.innerHTML = `<option value="">Select Service</option>${serviceOpts}<option value="__other__">Other (Enter Manually)</option>`;
    if (prevVal && Array.from(sel.options).some((o) => o.value === prevVal)) {
      sel.value = prevVal;
    }
  }

  const list = document.getElementById('admin-tracking-list');
  if (!list) return;
  const all = adminData.tracking || [];
  const q = trkSearchQuery.trim().toLowerCase();
  const filtered = q
    ? all.filter(
        (t) =>
          String(t.trackingId || '').toLowerCase().includes(q) ||
          String(t.customerName || '').toLowerCase().includes(q) ||
          String(t.phone || '').toLowerCase().includes(q) ||
          String(t.service || '').toLowerCase().includes(q)
      )
    : all;

  if (!filtered.length) {
    list.innerHTML = `<div class="col-span-full light-card rounded-2xl p-8 text-center text-slate-500 text-sm">Koi tracking record nahi mila.</div>`;
    return;
  }

  const origin = window.location.origin;
  list.innerHTML = filtered
    .map((t) => {
      const clean10 = String(t.phone || '').replace(/\D/g, '').slice(-10);
      const trackUrl = `${origin}/?track=${encodeURIComponent(t.trackingId)}#track`;
      const waMsg = `Hello ${t.customerName},\nYour Tracking ID for *${t.service}* is: *${t.trackingId}*\nCurrent Status: *${t.status}*${t.remark ? `\nNote: ${t.remark}` : ''}\n\nCheck live status here:\n${trackUrl}`;
      return `
      <div class="light-card rounded-2xl p-5 space-y-3" data-trk-card="${escapeHtml(t.id)}">
        <div class="flex items-start justify-between gap-2">
          <div>
            <span class="inline-block font-mono text-xs font-extrabold px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200">${escapeHtml(t.trackingId)}</span>
            <div class="font-bold text-slate-900 text-base mt-1.5">${escapeHtml(t.customerName)}</div>
            <div class="text-xs text-red-600 font-semibold">${escapeHtml(t.service)} • <span class="text-slate-600">${escapeHtml(t.phone)}</span></div>
          </div>
          <select class="trk-card-status px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-300 text-xs font-bold text-slate-800 max-w-[165px]" data-id="${escapeHtml(t.id)}">
            ${TRACKING_STATUS_OPTIONS.map((opt) => {
              const selected =
                t.status === opt || (opt === 'Completed' && t.status === 'Delivered') ? 'selected' : '';
              return `<option value="${escapeHtml(opt)}" ${selected}>${escapeHtml(opt)}</option>`;
            }).join('')}
          </select>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input type="text" class="trk-card-name px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-300 text-xs font-semibold text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none" value="${escapeHtml(t.customerName)}" placeholder="Customer Name" />
          <input type="tel" class="trk-card-phone px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-300 text-xs font-semibold text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none" value="${escapeHtml(t.phone)}" placeholder="Mobile Number" />
        </div>

        <div class="flex items-center gap-2">
          <input type="text" class="trk-card-remark flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-300 text-xs text-slate-900 focus:border-sky-600 focus:bg-white focus:outline-none" value="${escapeHtml(t.remark || '')}" placeholder="Update remark/note..." data-id="${escapeHtml(t.id)}" />
          <button type="button" class="trk-save-btn px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shrink-0" data-id="${escapeHtml(t.id)}">Save</button>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
          <span class="text-slate-400">Updated: ${t.updatedAt ? new Date(t.updatedAt).toLocaleString() : ''}</span>
          <div class="flex items-center gap-2">
            <a href="https://wa.me/91${escapeHtml(clean10)}?text=${encodeURIComponent(waMsg)}" target="_blank" rel="noopener" class="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold">Share on WhatsApp</a>
            <button type="button" class="del-trk-btn px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold" data-id="${escapeHtml(t.id)}">Delete</button>
          </div>
        </div>
      </div>`;
    })
    .join('');

  list.querySelectorAll('.trk-save-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      const card = list.querySelector(`[data-trk-card="${id}"]`);
      const customerName = card?.querySelector('.trk-card-name')?.value.trim();
      const phone = card?.querySelector('.trk-card-phone')?.value.trim();
      const status = card?.querySelector('.trk-card-status')?.value;
      const remark = card?.querySelector('.trk-card-remark')?.value.trim();
      if (!customerName || !phone) {
        showToast('Customer name and mobile number are required', true);
        return;
      }
      withButtonLoading(btn, 'Saving...', async () => {
        try {
          const res = await api(`/api/admin/tracking/${encodeURIComponent(id)}`, {
            method: 'PUT',
            body: JSON.stringify({ customerName, phone, status, remark })
          });
          if (res.tracking && Array.isArray(adminData.tracking)) {
            const idx = adminData.tracking.findIndex((item) => item.id === id);
            if (idx !== -1) adminData.tracking[idx] = res.tracking;
          }
          showToast('Tracking status updated!');
          renderTracking();
          renderCounts();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });
  });

  list.querySelectorAll('.del-trk-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this tracking record?')) return;
      withButtonLoading(btn, 'Deleting...', async () => {
        try {
          const delId = btn.dataset.id;
          await api(`/api/admin/tracking/${encodeURIComponent(delId)}`, { method: 'DELETE' });
          adminData.tracking = (adminData.tracking || []).filter((item) => item.id !== delId);
          showToast('Tracking record deleted');
          renderTracking();
          renderCounts();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });
  });
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('trk-search')?.addEventListener('input', (e) => {
    trkSearchQuery = e.target.value;
    renderTracking();
  });

  document.getElementById('trk-service')?.addEventListener('change', (e) => {
    const custom = document.getElementById('trk-service-custom');
    if (!custom) return;
    if (e.target.value === '__other__') {
      custom.classList.remove('hidden');
      custom.required = true;
      custom.focus();
    } else {
      custom.classList.add('hidden');
      custom.required = false;
      custom.value = '';
    }
  });

  document.getElementById('tracking-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const selVal = document.getElementById('trk-service').value;
    const serviceName =
      selVal === '__other__'
        ? document.getElementById('trk-service-custom').value.trim()
        : selVal.trim();
    if (!serviceName) {
      showToast('Please select or enter a service name', true);
      return;
    }

    const submitBtn = e.target.querySelector('button[type="submit"]');
    withButtonLoading(submitBtn, 'Generating...', async () => {
      try {
        const res = await api('/api/admin/tracking', {
          method: 'POST',
          body: JSON.stringify({
            customerName: document.getElementById('trk-name').value.trim(),
            phone: document.getElementById('trk-phone').value.trim(),
            service: serviceName,
            status: document.getElementById('trk-status').value,
            remark: document.getElementById('trk-remark').value.trim(),
            enquiryId: document.getElementById('trk-enquiry-id').value.trim()
          })
        });
        e.target.reset();
        setTrackingServiceField('');
        document.getElementById('trk-enquiry-id').value = '';
        if (res.tracking) {
          adminData.tracking = [res.tracking, ...(adminData.tracking || [])];
        }
        showToast(`Tracking ID ${res.tracking?.trackingId || ''} created!`);
        renderTracking();
        renderCounts();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  });
});
