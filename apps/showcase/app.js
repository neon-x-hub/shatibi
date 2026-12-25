const REPO_OWNER = 'neon-x-hub';
const REPO_NAME = 'shatibi';
const RELEASES_API = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases?per_page=15`;

function formatBytesMB(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDateAr(isoString) {
  try {
    const dt = new Date(isoString);
    if (Number.isNaN(dt.getTime())) return '';
    return dt.toLocaleDateString('ar-DZ', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  } catch {
    return '';
  }
}

async function hydrateLatestReleases() {
  try {
    const res = await fetch(RELEASES_API, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!res.ok) return;

    const releases = await res.json();
    if (!Array.isArray(releases)) return;

    const mobileRel = releases.find(
      (r) => !r.draft && typeof r.tag_name === 'string' && r.tag_name.startsWith('mobile-v')
    );
    const webRel = releases.find(
      (r) => !r.draft && typeof r.tag_name === 'string' && r.tag_name.startsWith('web-v')
    );

    if (mobileRel) {
      const tag = mobileRel.tag_name;
      const version = tag.replace(/^mobile-v/, '');
      const assets = Array.isArray(mobileRel.assets) ? mobileRel.assets : [];

      const arm64 = assets.find((a) => a.name.includes('arm64-v8a') && a.name.endsWith('.apk'));
      const armeabi = assets.find((a) => a.name.includes('armeabi-v7a') && a.name.endsWith('.apk'));
      const universal = assets.find((a) => a.name.includes('universal') && a.name.endsWith('.apk'));
      const checksums = assets.find((a) => a.name === 'SHA256SUMS.txt');

      const heroBadge = document.getElementById('hero-release-badge');
      if (heroBadge) {
        heroBadge.textContent = `الإصدار الرسمي v${version} متاح الآن • رخصة PUNCDL 1.0`;
      }

      const mobPill = document.getElementById('mobile-version-pill');
      if (mobPill) mobPill.textContent = tag;

      const dateEl = document.getElementById('mobile-release-date');
      const formattedDate = formatDateAr(mobileRel.published_at || mobileRel.created_at);
      if (dateEl && formattedDate) {
        dateEl.textContent = `صدر في ${formattedDate}`;
      }

      const relPageLink = document.getElementById('mobile-release-page-link');
      if (relPageLink && mobileRel.html_url) {
        relPageLink.setAttribute('href', mobileRel.html_url);
      }

      if (arm64) {
        const sizeLabel = formatBytesMB(arm64.size);
        const heroApk = document.getElementById('hero-primary-apk');
        const dlArm64 = document.getElementById('dl-arm64');
        const dlArm64Meta = document.getElementById('dl-arm64-meta');
        const heroMeta = document.getElementById('hero-apk-meta');

        if (heroApk) heroApk.setAttribute('href', arm64.browser_download_url);
        if (dlArm64) dlArm64.setAttribute('href', arm64.browser_download_url);
        if (dlArm64Meta) {
          dlArm64Meta.textContent = `${arm64.name}${sizeLabel ? ` • ${sizeLabel}` : ''}`;
        }
        if (heroMeta && sizeLabel) {
          heroMeta.textContent = `حزمة arm64 الموصى بها (${sizeLabel})`;
        }
      }

      if (armeabi) {
        const sizeLabel = formatBytesMB(armeabi.size);
        const dlArmeabi = document.getElementById('dl-armeabi');
        const dlArmeabiMeta = document.getElementById('dl-armeabi-meta');
        if (dlArmeabi) dlArmeabi.setAttribute('href', armeabi.browser_download_url);
        if (dlArmeabiMeta) {
          dlArmeabiMeta.textContent = `${armeabi.name}${sizeLabel ? ` • ${sizeLabel}` : ''}`;
        }
      }

      if (universal) {
        const sizeLabel = formatBytesMB(universal.size);
        const dlUniversal = document.getElementById('dl-universal');
        const dlUniversalMeta = document.getElementById('dl-universal-meta');
        if (dlUniversal) dlUniversal.setAttribute('href', universal.browser_download_url);
        if (dlUniversalMeta) {
          dlUniversalMeta.textContent = `${universal.name}${sizeLabel ? ` • ${sizeLabel}` : ''}`;
        }
      }

      if (checksums) {
        const dlSha = document.getElementById('dl-sha256');
        if (dlSha) dlSha.setAttribute('href', checksums.browser_download_url);
      }
    }

    if (webRel) {
      const webPill = document.getElementById('web-version-pill');
      const webLink = document.getElementById('web-release-page-link');
      if (webPill) webPill.textContent = webRel.tag_name;
      if (webLink && webRel.html_url) {
        webLink.setAttribute('href', webRel.html_url);
      }
    }
  } catch {
    // Keep resilient static v0.1.1 fallback links untouched if GitHub API is unreachable.
  }
}

function setupNavigation() {
  const toggle = document.getElementById('nav-toggle');
  const nav = document.getElementById('main-nav');
  if (!toggle || !nav) return;

  toggle.addEventListener('click', () => {
    const isOpen = nav.classList.toggle('open');
    toggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  });

  nav.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => {
      nav.classList.remove('open');
      toggle.setAttribute('aria-expanded', 'false');
    });
  });
}

function setupGalleryFilter() {
  const tabs = document.querySelectorAll('.tab-btn');
  const cards = document.querySelectorAll('.shot-card');

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const filter = tab.getAttribute('data-filter') || 'all';

      tabs.forEach((t) => {
        const active = t === tab;
        t.classList.toggle('active', active);
        t.setAttribute('aria-selected', active ? 'true' : 'false');
      });

      cards.forEach((card) => {
        const platform = card.getAttribute('data-platform');
        const visible = filter === 'all' || platform === filter;
        card.hidden = !visible;
      });
    });
  });
}

function setupLightbox() {
  const lightbox = document.getElementById('lightbox');
  const imgEl = document.getElementById('lightbox-img');
  const titleEl = document.getElementById('lightbox-title');
  const closeBtn = document.getElementById('lightbox-close');
  const backdrop = document.getElementById('lightbox-backdrop');
  if (!lightbox || !imgEl || !titleEl) return;

  const close = () => {
    lightbox.hidden = true;
    imgEl.src = '';
  };

  document.querySelectorAll('.shot-trigger').forEach((btn) => {
    btn.addEventListener('click', () => {
      const src = btn.getAttribute('data-src');
      const title = btn.getAttribute('data-title') || '';
      if (!src) return;
      imgEl.src = src;
      imgEl.alt = title;
      titleEl.textContent = title;
      lightbox.hidden = false;
    });
  });

  closeBtn?.addEventListener('click', close);
  backdrop?.addEventListener('click', close);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !lightbox.hidden) close();
  });
}

setupNavigation();
setupGalleryFilter();
setupLightbox();
hydrateLatestReleases();
