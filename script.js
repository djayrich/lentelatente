const mosaic = document.querySelector('#mosaic');
const categoryNav = document.querySelector('.categories');
const galleryStatus = document.querySelector('#loading');
const drive = window.LENTELATENTE_DRIVE;
const fallbackMessage = 'Algo que deveria ter acontecido não aconteceu. Passa aqui mais tarde. Obrigadinho.';
let filter = 'Todos', transitionTimer;

document.addEventListener('dragstart', event => {
  if (event.target instanceof Element && event.target.closest('img')) event.preventDefault();
});

function updateGalleryTicker() {
  const track = galleryStatus.querySelector('.gallery-status-track');
  const firstCopy = track?.firstElementChild;
  const overflowsOnMobile = window.matchMedia('(max-width: 900px)').matches
    && firstCopy
    && firstCopy.scrollWidth > galleryStatus.clientWidth + 2;

  if (overflowsOnMobile && track.children.length === 1) {
    const duplicate = firstCopy.cloneNode(true);
    duplicate.setAttribute('aria-hidden', 'true');
    track.append(duplicate);
  } else if (!overflowsOnMobile && track?.children.length > 1) {
    track.lastElementChild.remove();
  }
  galleryStatus.classList.toggle('is-ticker', Boolean(overflowsOnMobile));
}

const galleryStatusResizeObserver = 'ResizeObserver' in window ? new ResizeObserver(updateGalleryTicker) : null;
galleryStatusResizeObserver?.observe(galleryStatus);
window.addEventListener('resize', updateGalleryTicker);

async function fetchDriveFiles(query, fields) {
  const files = [];
  let pageToken = '';
  do {
    const params = new URLSearchParams({
      key: drive.apiKey,
      q: query,
      pageSize: '1000',
      orderBy: 'name',
      fields: `nextPageToken,files(${fields})`,
    });
    if (pageToken) params.set('pageToken', pageToken);
    const response = await fetch(`https://www.googleapis.com/drive/v3/files?${params}`, {cache: 'no-store'});
    const result = await response.json();
    if (!response.ok) throw new Error(result.error?.message || 'Não foi possível ler a pasta pública do Google Drive.');
    files.push(...(result.files || []));
    pageToken = result.nextPageToken || '';
  } while (pageToken);
  return files;
}

function driveImageUrl(fileId) {
  return `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&key=${encodeURIComponent(drive.apiKey)}`;
}

function setGalleryStatus(message, visible = true) {
  galleryStatus.replaceChildren();
  galleryStatus.hidden = !visible || !message;
  galleryStatus.classList.remove('is-ticker');
  if (!visible || !message) {
    galleryStatus.removeAttribute('aria-label');
    return;
  }

  galleryStatus.setAttribute('aria-label', message);
  const track = document.createElement('span');
  track.className = 'gallery-status-track';
  const copy = document.createElement('span');
  copy.className = 'gallery-status-copy';
  copy.textContent = message;
  track.append(copy);
  galleryStatus.append(track);
  requestAnimationFrame(updateGalleryTicker);
}

function removeAllTab() {
  categoryNav.querySelector('[data-filter="Todos"]')?.remove();
  categoryNav.hidden = categoryNav.children.length === 0;
}

function addDrivePhoto(file, folder) {
  const tile = document.createElement('button');
  tile.type = 'button';
  tile.className = 'photo';
  tile.dataset.category = folder.id;
  tile.setAttribute('aria-label', `Abrir fotografia: ${file.name}`);
  const dimensions = file.imageMediaMetadata || {};
  const ratio = dimensions.width && dimensions.height ? dimensions.width / dimensions.height : 1;
  if (ratio > 1.35) {
    tile.style.gridColumnEnd = 'span 2';
    tile.style.gridRowEnd = 'span 1';
  } else if (ratio < .78) {
    tile.style.gridColumnEnd = 'span 1';
    tile.style.gridRowEnd = 'span 2';
  }
  const image = document.createElement('img');
  image.className = 'photo-image';
  image.draggable = false;
  image.src = driveImageUrl(file.id);
  image.alt = file.name;
  image.loading = 'lazy';
  image.decoding = 'async';
  tile.append(image);
  tile.addEventListener('click', () => openModal(file));
  mosaic.append(tile);
}

function renderFallbackGallery(categoryIds = []) {
  const shades = ['#d4d4d4', '#a6a6a6', '#ececec', '#777', '#bdbdbd', '#999', '#e3e3e3', '#858585', '#c8c8c8', '#f0f0f0', '#aaa', '#707070'];
  mosaic.replaceChildren();
  const categories = categoryIds.length ? categoryIds : [null];
  categories.forEach((categoryId, categoryIndex) => {
    Array.from({length: 20}, (_, index) => {
      const tile = document.createElement('div');
      tile.className = 'photo fallback-photo';
      if (categoryId) tile.dataset.category = categoryId;
      tile.hidden = categoryId !== null && categoryIndex !== 0;
      const square = document.createElement('div');
      square.className = 'fallback-square';
      square.style.backgroundColor = shades[index % shades.length];
      tile.append(square);
      mosaic.append(tile);
    });
  });
}

async function loadDriveGallery() {
  if (!drive?.apiKey || !drive.rootFolderId) {
    removeAllTab();
    renderFallbackGallery();
    setGalleryStatus(fallbackMessage);
    return;
  }
  setGalleryStatus('A carregar fotografias…');
  try {
    const folders = await fetchDriveFiles(
      `'${drive.rootFolderId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
      'id,name,mimeType',
    );
    const collections = await Promise.all(folders.map(async folder => ({
      folder,
      photos: await fetchDriveFiles(
        `'${folder.id}' in parents and mimeType contains 'image/' and trashed = false`,
        'id,name,mimeType,imageMediaMetadata(width,height)',
      ),
    })));
    categoryNav.querySelectorAll('.category:not([data-filter="Todos"])').forEach(button => button.remove());
    mosaic.replaceChildren();
    for (const {folder, photos} of collections) {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'category';
      tab.dataset.filter = folder.id;
      tab.textContent = folder.name;
      categoryNav.append(tab);
      photos.forEach(photo => addDrivePhoto(photo, folder));
    }
    categoryNav.hidden = categoryNav.children.length === 0;
    filter = 'Todos';
    const allTab = categoryNav.querySelector('[data-filter="Todos"]');
    categoryNav.querySelectorAll('.category').forEach(tab => tab.classList.toggle('active', tab === allTab));
    if (!folders.length || !mosaic.children.length) {
      removeAllTab();
      const categoryIds = collections.map(({folder}) => folder.id);
      renderFallbackGallery(categoryIds);
      filter = categoryIds[0] || 'Todos';
      categoryNav.querySelectorAll('.category').forEach(tab => tab.classList.toggle('active', tab.dataset.filter === filter));
      if (!folders.length) setGalleryStatus('Adiciona pastas de secção à pasta principal do Drive.');
      else setGalleryStatus('', false);
    } else {
      setGalleryStatus('', false);
    }
  } catch (error) {
    console.error('Google Drive gallery:', error);
    removeAllTab();
    renderFallbackGallery();
    setGalleryStatus(fallbackMessage);
  }
}

categoryNav.addEventListener('click', event => {
  const button = event.target.closest('.category');
  if (!button || button.classList.contains('active')) return;
  const nextFilter = button.dataset.filter;
  categoryNav.querySelector('.category.active')?.classList.remove('active');
  button.classList.add('active');
  clearTimeout(transitionTimer);
  mosaic.classList.add('is-blurring');
  transitionTimer = setTimeout(() => {
    filter = nextFilter;
    mosaic.querySelectorAll('.photo').forEach(tile => { tile.hidden = filter !== 'Todos' && tile.dataset.category !== filter; });
    mosaic.classList.remove('is-blurring');
  }, 360);
});
loadDriveGallery();

const masthead = document.querySelector('.masthead');
const signature = document.querySelector('.signature');
const siteTitle = masthead.querySelector('h1');
const backToTop = document.querySelector('#back-to-top');
let titleScrollAnimation, signatureScrollAnimation;
if (window.scrollY > 80) {
  masthead.classList.add('is-scrolled');
  backToTop.classList.add('visible');
}
let scrollFrame = false;
window.addEventListener('scroll', () => {
  if (scrollFrame) return;
  scrollFrame = true;
  requestAnimationFrame(() => {
    const shouldCompact = window.scrollY > 80;
    const isCompact = masthead.classList.contains('is-scrolled');
    if (shouldCompact && !isCompact) {
      signatureScrollAnimation?.cancel();
      titleScrollAnimation?.cancel();
      const titleStart = siteTitle.getBoundingClientRect();
      masthead.classList.add('is-scrolled');
      backToTop.classList.add('visible');
      const titleEnd = siteTitle.getBoundingClientRect();
      titleScrollAnimation = siteTitle.animate([
        { translate: `0px ${titleStart.top - titleEnd.top}px` },
        { translate: '0px 0px' },
      ], { duration: 1100, easing: 'cubic-bezier(.16, 1, .3, 1)' });
    } else if (!shouldCompact && isCompact) {
      signatureScrollAnimation?.cancel();
      titleScrollAnimation?.cancel();
      const start = signature.getBoundingClientRect();
      const titleStart = siteTitle.getBoundingClientRect();
      masthead.classList.remove('is-scrolled');
      backToTop.classList.remove('visible');
      const end = signature.getBoundingClientRect();
      const titleEnd = siteTitle.getBoundingClientRect();
      signatureScrollAnimation = signature.animate([
        { translate: `0px ${start.top - end.top}px` },
        { translate: '0px 0px' },
      ], { duration: 1200, easing: 'cubic-bezier(.16, 1, .3, 1)' });
      titleScrollAnimation = siteTitle.animate([
        { translate: `0px ${titleStart.top - titleEnd.top}px` },
        { translate: '0px 0px' },
      ], { duration: 1200, easing: 'cubic-bezier(.16, 1, .3, 1)' });
    }
    scrollFrame = false;
  });
}, {passive: true});
backToTop.addEventListener('click', () => window.scrollTo({top: 0, behavior: 'smooth'}));

const modal = document.querySelector('#photo-modal');
const modalImage = document.querySelector('#modal-image');
function openModal(photo) {
  modalImage.src = driveImageUrl(photo.id);
  modalImage.alt = photo.name;
  modal.showModal();
}
document.querySelector('.modal-close').addEventListener('click', () => modal.close());
modal.addEventListener('click', event => { if (event.target === modal) modal.close(); });

const lensToggle = document.querySelector('#lens-toggle');
const cursorLens = document.querySelector('#cursor-lens');
const cursorLensContent = document.querySelector('#cursor-lens-content');
let lensEnabled = false;
let lensTile = null;
let lensImage = null;
const lensRadius = 75;
const lensZoom = 1.8;
function hideLens() {
  cursorLens.classList.remove('visible');
  lensTile = null;
  lensImage = null;
  cursorLensContent.replaceChildren();
}
function moveLens(event) {
  if (!lensEnabled || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  const tile = event.target.closest('.photo');
  if (!tile) { hideLens(); return; }
  if (tile !== lensTile) {
    lensTile = tile;
    lensImage = tile.querySelector('.photo-image').cloneNode(true);
    cursorLensContent.replaceChildren(lensImage);
  }
  const bounds = tile.getBoundingClientRect();
  lensImage.style.width = `${bounds.width}px`;
  lensImage.style.height = `${bounds.height}px`;
  lensImage.style.left = `${lensRadius - (event.clientX - bounds.left) * lensZoom}px`;
  lensImage.style.top = `${lensRadius - (event.clientY - bounds.top) * lensZoom}px`;
  lensImage.style.transform = `scale(${lensZoom})`;
  cursorLens.style.left = `${event.clientX}px`;
  cursorLens.style.top = `${event.clientY}px`;
  cursorLens.classList.add('visible');
}
lensToggle.addEventListener('click', () => {
  lensEnabled = !lensEnabled;
  document.body.classList.toggle('lens-active', lensEnabled);
  lensToggle.setAttribute('aria-pressed', String(lensEnabled));
  lensToggle.setAttribute('aria-label', lensEnabled ? 'Desativar lupa' : 'Ativar lupa');
  lensToggle.title = lensEnabled ? 'Desativar lupa' : 'Ativar lupa';
  if (!lensEnabled) hideLens();
});
mosaic.addEventListener('pointerover', moveLens);
mosaic.addEventListener('pointermove', moveLens);
mosaic.addEventListener('pointerleave', hideLens);


const themeToggle = document.querySelector('#theme-toggle');
const root = document.documentElement;
const themeMeta = document.querySelector('meta[name="theme-color"]');
function setTheme(theme) {
  const mode = ['light', 'dark', 'dynamic'].includes(theme) ? theme : 'light';
  root.dataset.colorMode = mode;
  root.dataset.theme = mode === 'dark' ? 'dark' : 'light';
  const labels = {light: 'Ativar tema escuro', dark: 'Ativar modo dinâmico', dynamic: 'Ativar tema claro'};
  themeToggle.setAttribute('aria-label', labels[mode]);
  themeToggle.title = labels[mode];
  const dark = mode === 'dark';
  themeMeta.setAttribute('content', dark ? '#202020' : '#fffdf9');
  localStorage.setItem('lentelatente-theme', mode);
  window.setDynamicColorMode?.(mode === 'dynamic');
}
const savedTheme = localStorage.getItem('lentelatente-theme');
setTheme(['light', 'dark', 'dynamic'].includes(savedTheme) ? savedTheme : 'light');
themeToggle.addEventListener('click', () => {
  const mode = root.dataset.colorMode || 'light';
  setTheme(mode === 'light' ? 'dark' : mode === 'dark' ? 'dynamic' : 'light');
});
