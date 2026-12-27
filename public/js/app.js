// ARE Travels — Public Website Controller

let siteData = {
  settings: {},
  slides: [],
  services: [],
  checklists: []
};

let currentSlide = 0;
let sliderTimer = null;
let heroControlsBound = false;
let selectedCategory = 'All';
let searchQuery = '';
let currentLang = localStorage.getItem('are_lang') || 'en';
if (!window.ARE_I18N?.[currentLang]) currentLang = 'en';

function t(path, fallback = '') {
  const dict = window.ARE_I18N?.[currentLang] || window.ARE_I18N?.en || {};
  const val = path.split('.').reduce((acc, k) => (acc && acc[k] !== undefined ? acc[k] : undefined), dict);
  return val !== undefined ? val : fallback;
}

function applyTranslations() {
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const val = t(el.dataset.i18n);
    if (val) el.textContent = val;
  });

  const searchInput = document.getElementById('service-search');
  if (searchInput) searchInput.placeholder = t('sections.searchPlaceholder', searchInput.placeholder);
  const nameInput = document.getElementById('enq-name');
  if (nameInput) nameInput.placeholder = t('sections.placeholderName', nameInput.placeholder);
  const phoneInput = document.getElementById('enq-phone');
  if (phoneInput) phoneInput.placeholder = t('sections.placeholderPhone', phoneInput.placeholder);
  const msgInput = document.getElementById('enq-message');
  if (msgInput) msgInput.placeholder = t('sections.placeholderMessage', msgInput.placeholder);

  const subTag = document.getElementById('sub-tagline');
  if (subTag) subTag.textContent = t('sections.subTagline', siteData.settings.subTagline || '');

  const langLabels = { en: 'EN', hinglish: 'Hinglish', bn: 'বাংলা' };
  const currentLabelEl = document.getElementById('lang-current-label');
  if (currentLabelEl) currentLabelEl.textContent = langLabels[currentLang] || 'EN';

  document.querySelectorAll('.lang-option').forEach((btn) => {
    const active = btn.dataset.lang === currentLang;
    btn.classList.toggle('text-red-600', active);
    btn.classList.toggle('bg-red-50/70', active);
    btn.classList.toggle('text-slate-700', !active);
    const check = btn.querySelector('.lang-check');
    if (check) check.classList.toggle('hidden', !active);
  });
}

function setLanguage(lang) {
  if (!window.ARE_I18N?.[lang]) return;
  currentLang = lang;
  localStorage.setItem('are_lang', lang);
  applyTranslations();
  renderSlider();
  renderServices();
  populateEnquiryServices();
  if (lastTrackedRecord) renderTrackResult(lastTrackedRecord);
  initScrollReveal();
  if (window.lucide) window.lucide.createIcons();
}

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toKebabCase(str = 'Globe') {
  return str.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

function waLink(message = '') {
  const num = siteData.settings?.whatsapp || '918018691810';
  return `https://wa.me/${num}?text=${encodeURIComponent(message)}`;
}

const SITE_CACHE_KEY = 'are_travels_site_cache_v1';
const SITE_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes

function readSiteCache(allowExpired = false) {
  try {
    const raw = localStorage.getItem(SITE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.data || !parsed.ts) return null;
    if (!allowExpired && Date.now() - parsed.ts > SITE_CACHE_TTL_MS) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

function writeSiteCache(data) {
  try {
    localStorage.setItem(SITE_CACHE_KEY, JSON.stringify({ ts: Date.now(), data }));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

function applySiteData(data) {
  siteData = data;
  renderAnnouncements();
  applyTranslations();
  renderSlider();
  renderServices();
  renderChecklists();
  populateEnquiryServices();
  initScrollReveal();
  if (window.lucide) window.lucide.createIcons();
}

async function initSite() {
  const cached = readSiteCache(false);
  if (cached) {
    applySiteData(cached);
    return;
  }

  try {
    const res = await fetch('/api/site', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const freshData = await res.json();
    writeSiteCache(freshData);
    applySiteData(freshData);
  } catch (err) {
    console.error('Failed to load site data:', err);
    const stale = readSiteCache(true);
    if (stale) applySiteData(stale);
  }
}

function renderAnnouncements() {
  const ann = siteData.announcements || {};
  if (ann.tickerText) {
    const t1 = document.getElementById('announcement-text-1');
    const t2 = document.getElementById('announcement-text-2');
    if (t1) t1.textContent = ann.tickerText;
    if (t2) t2.textContent = ann.tickerText;
  }

  const section = document.getElementById('announcements-section');
  const grid = document.getElementById('announcements-grid');
  if (!section || !grid) return;

  const cards = (ann.cards || []).filter((c) => c.active !== false);
  if (!cards.length) {
    section.classList.add('hidden');
    return;
  }

  section.classList.remove('hidden');
  grid.innerHTML = cards
    .map(
      (c) => `
      <div class="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-sky-950 text-white border border-amber-400/30 shadow-xl shadow-slate-900/15 flex flex-col justify-between hover:-translate-y-1 transition-all duration-300">
        <div class="absolute -right-8 -top-8 w-28 h-28 rounded-full bg-amber-400/15 blur-2xl pointer-events-none"></div>
        <div class="p-5 sm:p-6 space-y-3 relative z-10">
          <div class="flex items-center justify-between gap-2">
            <span class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-extrabold tracking-wider uppercase bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 shadow-sm">
              <span class="w-1.5 h-1.5 rounded-full bg-slate-950 animate-ping"></span>
              ${escapeHtml(c.badge || 'UPDATE')}
            </span>
            <div class="flex items-center gap-2">
              ${
                c.createdAt
                  ? `<span class="text-[11px] text-slate-400 font-medium">${new Date(c.createdAt).toLocaleDateString()}</span>`
                  : ''
              }
              <span class="w-7 h-7 rounded-lg bg-white/10 border border-white/15 flex items-center justify-center text-amber-300">
                <i data-lucide="megaphone" class="w-3.5 h-3.5"></i>
              </span>
            </div>
          </div>
          <h3 class="font-display font-extrabold text-lg sm:text-xl text-white leading-snug tracking-tight">${escapeHtml(c.title)}</h3>
          <p class="text-xs sm:text-sm text-slate-200 leading-relaxed">${escapeHtml(c.message)}</p>
        </div>
        <div class="px-5 py-3.5 bg-white/5 border-t border-white/10 flex items-center justify-between gap-3 relative z-10">
          <a href="${escapeHtml(waLink(`Hello ARE Travels, I want to know more about: ${c.title}`))}" target="_blank" rel="noopener"
            class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-bold shadow-md shadow-emerald-950/30 transition">
            <i data-lucide="message-circle" class="w-3.5 h-3.5"></i>
            Enquire on WhatsApp
          </a>
          <a href="#enquiry" class="text-xs font-bold text-amber-300 hover:text-amber-200 transition">
            Book Now &rarr;
          </a>
        </div>
      </div>`
    )
    .join('');
}

function renderSlider() {
  const container = document.getElementById('hero-slides-container');
  const dotsEl = document.getElementById('slider-dots');
  const slides = sortByOrder(siteData.slides || []);

  if (!slides.length) {
    container.innerHTML = `
      <div class="w-full h-full flex items-center justify-center bg-vip-surface text-slate-400">
        No active banner slides. Add slides from the Admin Panel.
      </div>`;
    dotsEl.innerHTML = '';
    return;
  }

  if (currentSlide >= slides.length) currentSlide = 0;

  container.innerHTML = slides
    .map((slide, i) => {
      const tr = t(`slides.${slide.id}`, null);
      const badge = tr?.badge || slide.badge;
      const title = tr?.title || slide.title;
      const subtitle = tr?.subtitle || slide.subtitle;
      const ctaText = tr?.ctaText || slide.ctaText || 'Explore Services';
      return `
      <div class="hero-slide ${i === currentSlide ? 'active' : ''}" data-index="${i}">
        <img
          src="${escapeHtml(slide.imageUrl)}"
          alt="${escapeHtml(title)}"
          class="absolute inset-0 w-full h-full object-cover object-center"
        />
        <div class="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-900/65 to-slate-900/25"></div>
        <div class="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-transparent"></div>
        <div class="relative z-10 h-full max-w-7xl mx-auto px-5 sm:px-10 lg:px-14 flex flex-col justify-center pb-6 sm:pb-0">
          <div class="hero-content max-w-2xl space-y-2.5 sm:space-y-4">
            ${
              badge
                ? `<span class="inline-flex items-center gap-2 px-3 py-0.5 sm:px-3.5 sm:py-1 rounded-full text-[10px] sm:text-xs font-bold tracking-widest uppercase bg-red-600/90 text-white shadow-md">
                    <span class="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-white animate-pulse"></span>
                    ${escapeHtml(badge)}
                  </span>`
                : ''
            }
            <h1 class="font-display text-2xl sm:text-5xl lg:text-6xl font-extrabold text-white leading-tight drop-shadow-lg">
              ${escapeHtml(title)}
            </h1>
            <p class="text-slate-100 text-xs sm:text-lg leading-relaxed max-w-xl drop-shadow line-clamp-2 sm:line-clamp-none">
              ${escapeHtml(subtitle)}
            </p>
            <div class="flex flex-wrap items-center gap-2.5 sm:gap-3 pt-1">
              <a
                href="${escapeHtml(slide.ctaLink || '#services')}"
                class="px-4 sm:px-7 py-2 sm:py-3 rounded-xl bg-gradient-to-r from-red-600 to-red-500 hover:from-red-500 hover:to-red-400 text-white font-bold text-xs sm:text-base shadow-xl shadow-red-600/25 transition"
              >
                ${escapeHtml(ctaText)}
              </a>
              <a
                href="${waLink(`Hello, I saw "${title}" on ARE Travels website and want to know more.`)}"
                target="_blank"
                rel="noopener"
                class="px-4 sm:px-6 py-2 sm:py-3 rounded-xl bg-white/95 hover:bg-white text-slate-900 font-bold text-xs sm:text-base shadow-lg transition"
              >
                ${escapeHtml(t('hero.whatsappUs', 'WhatsApp Us'))}
              </a>
            </div>
          </div>
        </div>
      </div>`;
    })
    .join('');

  dotsEl.innerHTML = slides
    .map(
      (_, i) => `
      <button
        class="slider-dot h-2.5 rounded-full transition-all ${
          i === currentSlide ? 'w-8 bg-yellow-400' : 'w-2.5 bg-slate-500/70 hover:bg-slate-300'
        }"
        data-index="${i}"
        aria-label="Go to slide ${i + 1}"
      ></button>`
    )
    .join('');

  dotsEl.querySelectorAll('.slider-dot').forEach((btn) => {
    btn.addEventListener('click', () => {
      goToSlide(Number(btn.dataset.index));
      startSliderAutoPlay();
    });
  });

  const prevBtn = document.getElementById('hero-prev-btn');
  const nextBtn = document.getElementById('hero-next-btn');
  const hasMultiple = slides.length > 1;
  prevBtn?.classList.toggle('md:hidden', !hasMultiple);
  nextBtn?.classList.toggle('md:hidden', !hasMultiple);

  if (!heroControlsBound) {
    heroControlsBound = true;
    prevBtn?.addEventListener('click', () => {
      goToSlide(currentSlide - 1);
      startSliderAutoPlay();
    });
    nextBtn?.addEventListener('click', () => {
      goToSlide(currentSlide + 1);
      startSliderAutoPlay();
    });

    const heroEl = document.getElementById('hero');
    let touchStartX = 0;
    let touchStartY = 0;
    heroEl?.addEventListener(
      'touchstart',
      (e) => {
        if (!e.touches?.length) return;
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
      },
      { passive: true }
    );
    heroEl?.addEventListener(
      'touchend',
      (e) => {
        if (!e.changedTouches?.length) return;
        const dx = e.changedTouches[0].clientX - touchStartX;
        const dy = e.changedTouches[0].clientY - touchStartY;
        if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
          goToSlide(dx < 0 ? currentSlide + 1 : currentSlide - 1);
          startSliderAutoPlay();
        }
      },
      { passive: true }
    );
  }

  startSliderAutoPlay();
}

function goToSlide(index) {
  const slides = sortByOrder(siteData.slides || []);
  if (!slides.length) return;
  currentSlide = (index + slides.length) % slides.length;

  document.querySelectorAll('.hero-slide').forEach((el, i) => {
    el.classList.toggle('active', i === currentSlide);
  });
  document.querySelectorAll('.slider-dot').forEach((el, i) => {
    el.className = `slider-dot h-2.5 rounded-full transition-all ${
      i === currentSlide ? 'w-8 bg-yellow-400' : 'w-2.5 bg-slate-500/70 hover:bg-slate-300'
    }`;
  });
}

function startSliderAutoPlay() {
  if (sliderTimer) clearInterval(sliderTimer);
  if ((siteData.slides || []).length > 1) {
    sliderTimer = setInterval(() => goToSlide(currentSlide + 1), 5500);
  }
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
  const services = sortByOrder(siteData.services || []);
  const categories = ['All', ...new Set(services.map((s) => s.category))];

  const tabsEl = document.getElementById('category-tabs');
  tabsEl.innerHTML = categories
    .map(
      (cat) => `
      <button
        class="cat-tab whitespace-nowrap px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold transition ${
          selectedCategory === cat
            ? 'bg-slate-900 text-white shadow-md'
            : 'bg-white border border-slate-200 text-slate-700 hover:border-sky-400'
        }"
        data-cat="${escapeHtml(cat)}"
      >
        ${escapeHtml(cat === 'All' ? t('sections.allCategory', 'All') : cat)}
      </button>`
    )
    .join('');

  tabsEl.querySelectorAll('.cat-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedCategory = btn.dataset.cat;
      renderServices();
      initScrollReveal();
      if (window.lucide) window.lucide.createIcons();
    });
  });

  const filtered = services.filter((s) => {
    const matchCat = selectedCategory === 'All' || s.category === selectedCategory;
    const q = searchQuery.trim().toLowerCase();
    const matchQuery =
      !q ||
      s.title.toLowerCase().includes(q) ||
      (s.subtitle || '').toLowerCase().includes(q) ||
      (s.description || '').toLowerCase().includes(q) ||
      s.category.toLowerCase().includes(q);
    return matchCat && matchQuery;
  });

  const gridEl = document.getElementById('services-grid');
  if (!filtered.length) {
    gridEl.innerHTML = `
      <div class="col-span-full text-center py-12 text-slate-500 light-card rounded-2xl">
        ${escapeHtml(t('sections.noServices', 'No matching services found. Try another keyword or category.'))}
      </div>`;
    return;
  }

  const categoryThemes = {
    'Travel & Ticketing': {
      topBorder: 'border-t-4 border-t-sky-500',
      headerBg: 'bg-gradient-to-r from-sky-100/90 via-sky-50 to-blue-100/70 border-b border-sky-200/80',
      iconBox: 'bg-white border-sky-200 text-sky-600 shadow-sm',
      catText: 'text-sky-700'
    },
    'Visa & Passport': {
      topBorder: 'border-t-4 border-t-indigo-500',
      headerBg: 'bg-gradient-to-r from-indigo-100/90 via-indigo-50 to-purple-100/70 border-b border-indigo-200/80',
      iconBox: 'bg-white border-indigo-200 text-indigo-600 shadow-sm',
      catText: 'text-indigo-700'
    },
    'Career & Docs': {
      topBorder: 'border-t-4 border-t-amber-500',
      headerBg: 'bg-gradient-to-r from-amber-100/90 via-amber-50 to-orange-100/70 border-b border-amber-200/80',
      iconBox: 'bg-white border-amber-200 text-amber-600 shadow-sm',
      catText: 'text-amber-700'
    },
    'Citizen & Utility': {
      topBorder: 'border-t-4 border-t-emerald-500',
      headerBg: 'bg-gradient-to-r from-emerald-100/90 via-emerald-50 to-teal-100/70 border-b border-emerald-200/80',
      iconBox: 'bg-white border-emerald-200 text-emerald-600 shadow-sm',
      catText: 'text-emerald-700'
    }
  };

  gridEl.innerHTML = filtered
    .map((srv) => {
      const theme = categoryThemes[srv.category] || categoryThemes['Travel & Ticketing'];
      return `
      <div class="light-card reveal-up ${theme.topBorder} rounded-2xl overflow-hidden flex flex-col justify-between">
        <div>
          <!-- Colored Marking Header Area with Icon (Left) and Badge + ARE Travels Logo (Right) -->
          <div class="px-3.5 py-2.5 sm:px-6 sm:py-3.5 flex items-center justify-between gap-2 ${theme.headerBg}">
            <div class="w-9 h-9 sm:w-11 sm:h-11 rounded-xl border flex items-center justify-center shrink-0 ${theme.iconBox}">
              <i data-lucide="${toKebabCase(srv.icon || 'Globe')}" class="w-4 h-4 sm:w-5 sm:h-5"></i>
            </div>
            <div class="flex items-center gap-1.5 sm:gap-2 min-w-0">
              ${
                srv.badge
                  ? `<span class="px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full text-[9px] sm:text-[10px] font-extrabold tracking-wider uppercase bg-white/95 text-red-600 border border-red-200 shadow-sm truncate">
                      ${escapeHtml(srv.badge)}
                    </span>`
                  : ''
              }
              <img src="/logo.jpeg" alt="ARE Travels" class="w-7 h-7 sm:w-8 sm:h-8 rounded-lg shadow-sm border border-amber-400/60 shrink-0 object-cover" />
            </div>
          </div>

          <div class="p-3.5 sm:p-6 pb-2 sm:pb-3">
            <div class="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider mb-0.5 sm:mb-1 truncate ${theme.catText}">
              ${escapeHtml(srv.category)}
            </div>
            <h3 class="font-display text-sm sm:text-xl font-bold text-slate-900 leading-snug">
              ${escapeHtml(srv.title)}
            </h3>
            ${
              srv.subtitle
                ? `<div class="text-[11px] sm:text-xs font-semibold text-red-600 mt-0.5">${escapeHtml(srv.subtitle)}</div>`
                : ''
            }
            <p class="text-slate-600 text-xs sm:text-sm mt-2 sm:mt-3 leading-relaxed line-clamp-3 sm:line-clamp-none">
              ${escapeHtml(srv.description)}
            </p>
            <button
              type="button"
              class="read-more-btn sm:hidden mt-1.5 text-[11px] font-bold text-sky-700 hover:text-sky-600 inline-flex items-center"
              data-srv-id="${escapeHtml(srv.id)}"
            >
              ${escapeHtml(t('sections.readMore', 'Read more →'))}
            </button>
          </div>
        </div>

        <div class="px-3.5 pb-3.5 pt-2.5 sm:px-6 sm:pb-6 sm:pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
          <a
            href="${waLink(`Hello ARE Travels, I want to enquire about *${srv.title}* (${srv.subtitle || srv.category}).`)}"
            target="_blank"
            rel="noopener"
            class="flex-1 py-2 px-2.5 sm:py-2.5 sm:px-4 rounded-xl bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white border border-emerald-200 text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 sm:gap-2 transition text-center whitespace-nowrap"
          >
            <svg viewBox="0 0 24 24" class="w-4 h-4 sm:w-[18px] sm:h-[18px] fill-current shrink-0" aria-hidden="true"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.82 14.01c-.25.7-1.43 1.34-1.97 1.42-.5.08-1.15.11-1.85-.11-.43-.14-.98-.32-1.69-.63-2.97-1.28-4.91-4.29-5.06-4.49-.15-.2-1.21-1.61-1.21-3.07 0-1.46.77-2.18 1.04-2.48.27-.3.59-.37.79-.37.2 0 .4 0 .57.01.18.01.43-.07.67.51.25.6.85 2.07.92 2.22.08.15.13.33.02.53-.1.2-.15.33-.3.5-.15.18-.31.4-.45.54-.15.15-.3.31-.13.61.18.3.78 1.28 1.67 2.08 1.15 1.02 2.12 1.34 2.42 1.49.3.15.48.13.65-.08.18-.2.75-.87.95-1.17.2-.3.4-.25.67-.15.27.1 1.75.83 2.05.98.3.15.5.22.57.35.08.12.08.73-.17 1.43z"/></svg>
            <span class="sm:hidden">${escapeHtml(t('sections.enquireWaShort', 'WhatsApp'))}</span>
            <span class="hidden sm:inline">${escapeHtml(t('sections.enquireWa', 'Enquire on WhatsApp'))}</span>
          </a>
        </div>
      </div>`;
    })
    .join('');

  gridEl.querySelectorAll('.read-more-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const srv = services.find((s) => s.id === btn.dataset.srvId);
      if (srv) openServiceModal(srv, categoryThemes[srv.category] || categoryThemes['Travel & Ticketing']);
    });
  });
}

function openServiceModal(srv, theme) {
  const modal = document.getElementById('service-modal');
  const card = document.getElementById('service-modal-card');
  if (!modal || !card) return;

  card.className = `bg-white w-full max-w-md rounded-2xl border border-slate-200 ${theme.topBorder} shadow-2xl p-6 space-y-4 relative`;
  const iconBox = document.getElementById('modal-icon-box');
  iconBox.className = `w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${theme.iconBox}`;
  iconBox.innerHTML = `<i data-lucide="${toKebabCase(srv.icon || 'Globe')}" class="w-5 h-5"></i>`;

  const catEl = document.getElementById('modal-category');
  catEl.className = `text-[11px] font-bold uppercase tracking-wider ${theme.catText}`;
  catEl.textContent = srv.category;

  document.getElementById('modal-title').textContent = srv.title;
  const subEl = document.getElementById('modal-subtitle');
  subEl.textContent = srv.subtitle || '';
  subEl.classList.toggle('hidden', !srv.subtitle);
  document.getElementById('modal-description').textContent = srv.description || '';
  document.getElementById('modal-wa-btn').href = waLink(
    `Hello ARE Travels, I want to enquire about *${srv.title}* (${srv.subtitle || srv.category}).`
  );

  modal.classList.remove('hidden');
  if (window.lucide) window.lucide.createIcons();
}

function closeServiceModal() {
  document.getElementById('service-modal')?.classList.add('hidden');
}

function renderChecklists() {
  const grid = document.getElementById('checklists-grid');
  const checklists = siteData.checklists || [];
  grid.innerHTML = checklists
    .map(
      (chk) => `
      <div class="light-card reveal-up rounded-2xl p-6">
        <div class="flex items-center gap-3 mb-4">
          <div class="w-10 h-10 rounded-xl bg-sky-50 border border-sky-200 text-sky-700 flex items-center justify-center">
            <i data-lucide="clipboard-check" class="w-5 h-5"></i>
          </div>
          <h3 class="font-display text-lg sm:text-xl font-bold text-slate-900">${escapeHtml(chk.title)}</h3>
        </div>
        <ul class="space-y-2.5">
          ${(chk.items || [])
            .map(
              (item) => `
              <li class="flex items-start gap-2.5 text-sm text-slate-700">
                <i data-lucide="check-circle-2" class="w-4 h-4 text-emerald-600 shrink-0 mt-0.5"></i>
                <span>${escapeHtml(item)}</span>
              </li>`
            )
            .join('')}
        </ul>
      </div>`
    )
    .join('');
}

function populateEnquiryServices() {
  const select = document.getElementById('enq-service');
  const generalLabel = t('sections.generalEnquiry', 'General Enquiry');
  const options = [generalLabel, ...sortByOrder(siteData.services || []).map((s) => s.title)];
  select.innerHTML = options
    .map((opt) => `<option value="${escapeHtml(opt)}">${escapeHtml(opt)}</option>`)
    .join('');
}

function initScrollReveal() {
  const els = document.querySelectorAll('.reveal-up');
  if (!('IntersectionObserver' in window)) {
    els.forEach((el) => el.classList.add('revealed'));
    return;
  }
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('revealed');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.08 }
  );
  els.forEach((el) => observer.observe(el));
}

let trackCaptchaAnswer = 0;
let lastTrackedRecord = null;

function generateTrackCaptcha() {
  const a = 2 + Math.floor(Math.random() * 8);
  const b = 1 + Math.floor(Math.random() * 9);
  trackCaptchaAnswer = a + b;
  const txtEl = document.getElementById('track-captcha-text');
  if (txtEl) txtEl.textContent = `${a} + ${b} = ?`;
  const inpEl = document.getElementById('track-captcha-input');
  if (inpEl) inpEl.value = '';
}

function renderTrackResult(rec) {
  lastTrackedRecord = rec;
  const resBox = document.getElementById('track-result');
  if (!resBox) return;

  const badgeColors = {
    Received: 'bg-sky-100 text-sky-800 border border-sky-200',
    'Documents Verified': 'bg-cyan-100 text-cyan-800 border border-cyan-200',
    'In Process': 'bg-indigo-100 text-indigo-800 border border-indigo-200',
    Submitted: 'bg-violet-100 text-violet-800 border border-violet-200',
    'Submitted to Portal / Embassy': 'bg-violet-100 text-violet-800 border border-violet-200',
    'Action Needed': 'bg-amber-100 text-amber-800 border border-amber-300',
    'Payment Pending': 'bg-amber-100 text-amber-800 border border-amber-300',
    Ready: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
    Completed: 'bg-emerald-600 text-white border border-emerald-600',
    'Cancelled / Rejected': 'bg-rose-100 text-rose-800 border border-rose-300',
    Delivered: 'bg-emerald-600 text-white border border-emerald-600'
  };

  document.getElementById('track-res-id').textContent = rec.trackingId;
  const badgeEl = document.getElementById('track-res-status-badge');
  badgeEl.className = `px-2.5 py-0.5 rounded-full text-xs font-bold uppercase ${
    badgeColors[rec.status] || badgeColors.Received
  }`;
  badgeEl.textContent = t(`track.stages.${rec.status}`, rec.status);

  document.getElementById('track-res-name').textContent = rec.customerName || '';
  document.getElementById('track-res-service').textContent = rec.service || '';
  document.getElementById('track-res-updated').textContent = rec.updatedAt
    ? new Date(rec.updatedAt).toLocaleString()
    : '';

  const actionAlert = document.getElementById('track-action-alert');
  const actionTitle = actionAlert?.querySelector('[data-i18n="track.actionAlertTitle"]');
  if (rec.status === 'Action Needed' || rec.status === 'Payment Pending') {
    actionAlert.className = 'rounded-xl p-4 bg-amber-50 border border-amber-300 text-amber-900 text-sm flex items-start gap-2.5';
    if (actionTitle) actionTitle.textContent = t(`track.stages.${rec.status}`, rec.status);
    document.getElementById('track-action-text').textContent =
      rec.remark || 'Please contact our office or WhatsApp us to proceed.';
    actionAlert.classList.remove('hidden');
  } else if (rec.status === 'Cancelled / Rejected') {
    actionAlert.className = 'rounded-xl p-4 bg-rose-50 border border-rose-300 text-rose-900 text-sm flex items-start gap-2.5';
    if (actionTitle) actionTitle.textContent = t('track.stages.Cancelled / Rejected', 'Cancelled / Rejected');
    document.getElementById('track-action-text').textContent =
      rec.remark || 'This application was cancelled or rejected. Contact our office for details.';
    actionAlert.classList.remove('hidden');
  } else {
    actionAlert.classList.add('hidden');
  }

  const orderedStages = [
    { key: 'Received', icon: 'file-check-2' },
    { key: 'In Process', icon: 'cog' },
    { key: 'Ready', icon: 'badge-check' },
    { key: 'Completed', icon: 'check-check' }
  ];
  const stageIdxMap = {
    Received: 0,
    'Documents Verified': 0,
    'In Process': 1,
    Submitted: 1,
    'Submitted to Portal / Embassy': 1,
    'Action Needed': 1,
    'Payment Pending': 1,
    Ready: 2,
    Completed: 3,
    'Cancelled / Rejected': 0,
    Delivered: 3
  };
  const currentIdx = stageIdxMap[rec.status] ?? 0;
  const fillPercent = (currentIdx / (orderedStages.length - 1)) * 100;

  const stepsContainer = document.getElementById('track-steps-bar');
  stepsContainer.className = 'relative py-3 px-1 sm:px-4';
  stepsContainer.innerHTML = `
    <div class="relative flex items-start justify-between">
      <!-- Base Track Line -->
      <div class="absolute top-5 left-[12%] right-[12%] h-1 bg-slate-200 rounded-full z-0">
        <div
          class="h-full bg-gradient-to-r from-emerald-500 via-sky-500 to-indigo-600 rounded-full transition-all duration-700"
          style="width: ${fillPercent}%"
        ></div>
      </div>

      ${orderedStages
        .map((stg, idx) => {
          const isCompleted = idx < currentIdx || (idx === currentIdx && currentIdx === orderedStages.length - 1);
          const isCurrent = idx === currentIdx && currentIdx < orderedStages.length - 1;
          const nodeClass = isCompleted
            ? 'bg-emerald-500 text-white border-emerald-500 shadow-md shadow-emerald-500/25'
            : isCurrent
              ? 'bg-indigo-600 text-white border-indigo-600 ring-4 ring-indigo-100 shadow-md shadow-indigo-500/30'
              : 'bg-white text-slate-400 border-slate-300';
          const textClass = isCompleted
            ? 'text-emerald-700 font-bold'
            : isCurrent
              ? 'text-indigo-700 font-extrabold'
              : 'text-slate-400 font-medium';
          const iconName = isCompleted && idx < currentIdx ? 'check' : stg.icon;
          return `
          <div class="relative z-10 flex flex-col items-center text-center w-1/4 px-1">
            <div class="w-10 h-10 sm:w-11 sm:h-11 rounded-full border-2 flex items-center justify-center transition-all duration-500 ${nodeClass}">
              <i data-lucide="${iconName}" class="w-4 h-4 sm:w-5 sm:h-5"></i>
            </div>
            <div class="mt-2 text-[11px] sm:text-xs leading-tight ${textClass}">
              ${escapeHtml(t(`track.stages.${stg.key}`, stg.key))}
            </div>
          </div>`;
        })
        .join('')}
    </div>`;

  const remarkBox = document.getElementById('track-remark-box');
  if (rec.remark) {
    document.getElementById('track-res-remark').textContent = rec.remark;
    remarkBox.classList.remove('hidden');
  } else {
    remarkBox.classList.add('hidden');
  }

  const historyList = document.getElementById('track-history-list');
  const hist = Array.isArray(rec.history) ? rec.history : [];
  historyList.innerHTML = hist
    .map(
      (h) => `
      <div class="flex items-start justify-between gap-3 text-xs bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
        <div>
          <span class="font-bold text-slate-900">${escapeHtml(t(`track.stages.${h.status}`, h.status))}</span>
          ${h.remark ? `<span class="text-slate-600"> — ${escapeHtml(h.remark)}</span>` : ''}
        </div>
        <span class="text-slate-400 shrink-0">${h.at ? new Date(h.at).toLocaleString() : ''}</span>
      </div>`
    )
    .join('');

  resBox.classList.remove('hidden');
  if (window.lucide) window.lucide.createIcons();
}

// Event Listeners
document.addEventListener('DOMContentLoaded', () => {
  initSite();
  generateTrackCaptcha();

  const urlParams = new URLSearchParams(window.location.search);
  const prefillTrackId = urlParams.get('track');
  if (prefillTrackId) {
    const idInput = document.getElementById('track-id');
    if (idInput) idInput.value = prefillTrackId.trim().toUpperCase();
  }

  document.getElementById('track-captcha-refresh')?.addEventListener('click', generateTrackCaptcha);

  document.getElementById('track-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('track-error');
    const resBox = document.getElementById('track-result');
    const submitBtn = document.getElementById('track-submit-btn');
    errEl.classList.add('hidden');
    resBox.classList.add('hidden');

    const userAns = Number(document.getElementById('track-captcha-input').value.trim());
    if (!Number.isFinite(userAns) || userAns !== trackCaptchaAnswer) {
      errEl.textContent = t('track.captchaError', 'Incorrect captcha answer. Please try again.');
      errEl.classList.remove('hidden');
      generateTrackCaptcha();
      return;
    }

    const trackingId = document.getElementById('track-id').value.trim().toUpperCase();
    const phone = document.getElementById('track-phone').value.trim();

    const prevHtml = submitBtn.innerHTML;
    submitBtn.disabled = true;
    submitBtn.classList.add('opacity-75', 'cursor-not-allowed');
    submitBtn.textContent = 'Checking...';

    try {
      const res = await fetch('/api/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trackingId, phone })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Not found');
      renderTrackResult(data.tracking);
      generateTrackCaptcha();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
      generateTrackCaptcha();
    } finally {
      submitBtn.disabled = false;
      submitBtn.classList.remove('opacity-75', 'cursor-not-allowed');
      submitBtn.innerHTML = prevHtml;
      if (window.lucide) window.lucide.createIcons();
    }
  });

  // Subtle header shadow on scroll
  const headerEl = document.querySelector('header');
  window.addEventListener('scroll', () => {
    if (!headerEl) return;
    headerEl.classList.toggle('shadow-md', window.scrollY > 12);
  });

  const langBtn = document.getElementById('lang-dropdown-btn');
  const langMenu = document.getElementById('lang-dropdown-menu');
  const langWrapper = document.getElementById('lang-dropdown-wrapper');

  langBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    const isHidden = langMenu.classList.toggle('hidden');
    langBtn.setAttribute('aria-expanded', String(!isHidden));
  });

  document.addEventListener('click', (e) => {
    if (langWrapper && !langWrapper.contains(e.target)) {
      langMenu?.classList.add('hidden');
      langBtn?.setAttribute('aria-expanded', 'false');
    }
  });

  document.querySelectorAll('.lang-option').forEach((btn) => {
    btn.addEventListener('click', () => {
      setLanguage(btn.dataset.lang);
      langMenu?.classList.add('hidden');
      langBtn?.setAttribute('aria-expanded', 'false');
    });
  });

  // Mobile Menu
  const menuBtn = document.getElementById('mobile-menu-btn');
  const mobileMenu = document.getElementById('mobile-menu');
  menuBtn?.addEventListener('click', () => mobileMenu.classList.toggle('hidden'));
  document.querySelectorAll('.mobile-nav-link').forEach((link) => {
    link.addEventListener('click', () => mobileMenu.classList.add('hidden'));
  });

  // Slider Swipe (mobile)
  const heroEl = document.getElementById('hero');
  let touchStartX = 0;
  heroEl?.addEventListener('touchstart', (e) => {
    touchStartX = e.changedTouches[0].screenX;
  });
  heroEl?.addEventListener('touchend', (e) => {
    const diff = e.changedTouches[0].screenX - touchStartX;
    if (Math.abs(diff) > 40) {
      goToSlide(diff > 0 ? currentSlide - 1 : currentSlide + 1);
      startSliderAutoPlay();
    }
  });

  // Service Detail Modal close handlers
  document.getElementById('service-modal-close')?.addEventListener('click', closeServiceModal);
  document.getElementById('service-modal')?.addEventListener('click', (e) => {
    if (e.target.id === 'service-modal') closeServiceModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeServiceModal();
  });

  // Search
  document.getElementById('service-search')?.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    renderServices();
    initScrollReveal();
    if (window.lucide) window.lucide.createIcons();
  });

  // Enquiry Form Submit
  const form = document.getElementById('enquiry-form');
  const statusEl = document.getElementById('enq-status');
  const phoneInput = document.getElementById('enq-phone');
  const docInput = document.getElementById('enq-document');
  const docClearBtn = document.getElementById('enq-doc-clear');
  const docInfoEl = document.getElementById('enq-doc-info');

  phoneInput?.addEventListener('input', () => {
    phoneInput.value = phoneInput.value.replace(/\D/g, '').slice(0, 10);
  });

  docInput?.addEventListener('change', () => {
    const file = docInput.files?.[0];
    if (!file) {
      docClearBtn?.classList.add('hidden');
      docInfoEl?.classList.add('hidden');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      docInput.value = '';
      docClearBtn?.classList.add('hidden');
      docInfoEl?.classList.add('hidden');
      statusEl.className = 'text-sm rounded-xl px-4 py-3 bg-rose-50 border border-rose-200 text-rose-800 font-medium';
      statusEl.textContent = 'File size must be 5 MB or smaller.';
      statusEl.classList.remove('hidden');
      return;
    }
    statusEl?.classList.add('hidden');
    docClearBtn?.classList.remove('hidden');
    if (docInfoEl) {
      docInfoEl.textContent = `Attached: ${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`;
      docInfoEl.classList.remove('hidden');
    }
  });

  docClearBtn?.addEventListener('click', () => {
    if (docInput) docInput.value = '';
    docClearBtn.classList.add('hidden');
    docInfoEl?.classList.add('hidden');
  });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submitBtn = form.querySelector('button[type="submit"]');
    if (submitBtn?.dataset.busy === 'true') return;
    const prevHtml = submitBtn ? submitBtn.innerHTML : '';
    if (submitBtn) {
      submitBtn.dataset.busy = 'true';
      submitBtn.disabled = true;
      submitBtn.classList.add('opacity-75', 'cursor-not-allowed');
      submitBtn.innerHTML = `<span class="inline-flex items-center justify-center gap-2"><span class="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span><span>Sending...</span></span>`;
    }

    const name = document.getElementById('enq-name').value.trim();
    const phone = document.getElementById('enq-phone').value.replace(/\D/g, '').slice(0, 10);
    const service = document.getElementById('enq-service').value;
    const message = document.getElementById('enq-message').value.trim();
    const file = docInput?.files?.[0];

    if (!/^\d{10}$/.test(phone)) {
      statusEl.className = 'text-sm rounded-xl px-4 py-3 bg-rose-50 border border-rose-200 text-rose-800 font-medium';
      statusEl.textContent = 'Please enter a valid 10-digit mobile number.';
      statusEl.classList.remove('hidden');
      if (submitBtn) {
        submitBtn.dataset.busy = 'false';
        submitBtn.disabled = false;
        submitBtn.classList.remove('opacity-75', 'cursor-not-allowed');
        submitBtn.innerHTML = prevHtml;
      }
      return;
    }

    try {
      let res;
      if (file) {
        const fd = new FormData();
        fd.append('name', name);
        fd.append('phone', phone);
        fd.append('service', service);
        fd.append('message', message);
        fd.append('document', file);
        res = await fetch('/api/enquiries', { method: 'POST', body: fd });
      } else {
        res = await fetch('/api/enquiries', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name, phone, service, message })
        });
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Submission failed');

      statusEl.className = 'text-sm rounded-xl px-4 py-3 bg-emerald-50 border border-emerald-200 text-emerald-800 font-medium';
      statusEl.textContent = t('sections.submitSuccess', 'Thank you! Your enquiry has been submitted.');
      statusEl.classList.remove('hidden');
      form.reset();
      docClearBtn?.classList.add('hidden');
      docInfoEl?.classList.add('hidden');
    } catch (err) {
      statusEl.className = 'text-sm rounded-xl px-4 py-3 bg-rose-50 border border-rose-200 text-rose-800 font-medium';
      statusEl.textContent = err.message;
      statusEl.classList.remove('hidden');
    } finally {
      if (submitBtn) {
        submitBtn.dataset.busy = 'false';
        submitBtn.disabled = false;
        submitBtn.classList.remove('opacity-75', 'cursor-not-allowed');
        submitBtn.innerHTML = prevHtml;
      }
    }
  });

  // Direct WhatsApp from Enquiry Form
  document.getElementById('enq-wa-direct')?.addEventListener('click', () => {
    const name = document.getElementById('enq-name').value.trim() || 'Customer';
    const phone = document.getElementById('enq-phone').value.trim();
    const service = document.getElementById('enq-service').value;
    const msg = document.getElementById('enq-message').value.trim();
    const text = `Hello ARE Travels,\nName: ${name}\nPhone: ${phone}\nService: ${service}\nDetails: ${msg}`;
    window.open(waLink(text), '_blank', 'noopener');
  });

  // Register PWA Service Worker
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
});
