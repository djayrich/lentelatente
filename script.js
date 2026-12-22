const mosaic = document.querySelector('#mosaic');
const categoryNav = document.querySelector('.categories');
const topActions = document.querySelector('.top-actions');
const galleryStatus = document.querySelector('#loading');
const projectGalleryBar = document.querySelector('#project-gallery-bar');
const projectGalleryName = document.querySelector('#project-gallery-name');
const projectGalleryCover = document.querySelector('#project-gallery-cover');
const projectGalleryCopy = document.querySelector('#project-gallery-copy');
const projectGalleryClose = document.querySelector('#project-gallery-close');
const drive = window.LENTELATENTE_DRIVE;
const isProductionHost = ['lentelatente.com', 'www.lentelatente.com'].includes(window.location.hostname);
const driveApiRoot = isProductionHost ? 'https://www.googleapis.com/drive/v3' : '/__drive/drive/v3';
const fallbackMessage = 'Algo que deveria ter acontecido não aconteceu. Passa aqui mais tarde. Obrigadinho.';
let gallerySections = [], activeSection = null, activeProject = null, transitionTimer;
let photoFocusScrollStarted = false;
window.addEventListener('scroll', () => { photoFocusScrollStarted = true; }, {passive: true});

const photoFocusObserver = 'IntersectionObserver' in window
  ? new IntersectionObserver(entries => {
    entries.forEach(entry => {
      const image = entry.target;
      if (!entry.isIntersecting) {
        image.dataset.wasInViewport = 'false';
        return;
      }
      if (photoFocusScrollStarted && image.dataset.wasInViewport !== 'true') {
        image.classList.add('is-capture-flicker');
        photoFocusObserver.unobserve(image);
      }
      image.dataset.wasInViewport = 'true';
    });
  }, {threshold: 0.15})
  : null;

function observePhotoFocus(image) {
  requestAnimationFrame(() => {
    const bounds = image.getBoundingClientRect();
    image.dataset.wasInViewport = String(bounds.bottom > 0 && bounds.top < window.innerHeight);
    photoFocusObserver?.observe(image);
  });
}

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
    const response = await fetch(`${driveApiRoot}/files?${params}`, {cache: 'no-store'});
    const result = await response.json();
    if (!response.ok) throw new Error(result.error?.message || 'Não foi possível ler a pasta pública do Google Drive.');
    files.push(...(result.files || []));
    pageToken = result.nextPageToken || '';
  } while (pageToken);
  return files;
}

function driveImageUrl(fileId) {
  const encodedId = encodeURIComponent(fileId);
  return isProductionHost
    ? `https://drive.google.com/thumbnail?id=${encodedId}&sz=w2000`
    : `/__images/${encodedId}`;
}

function driveImageFallbackUrl(fileId) {
  return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=view`;
}

function setGalleryStatus(message, visible = true) {
  galleryStatus.replaceChildren();
  galleryStatus.hidden = !visible || !message;
  galleryStatus.closest('.masthead')?.classList.toggle('has-gallery-status', !galleryStatus.hidden);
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

function clearCategoryTabs() {
  categoryNav.replaceChildren();
  categoryNav.hidden = true;
}

function addCategoryTab(name, id, active = false) {
  const tab = document.createElement('button');
  tab.type = 'button';
  tab.className = `category${active ? ' active' : ''}`;
  tab.dataset.filter = id;
  tab.textContent = name;
  categoryNav.append(tab);
}

function scrollTabsBelowTopActions() {
  const top = window.scrollY + categoryNav.getBoundingClientRect().top;
  const targetTop = topActions.getBoundingClientRect().bottom + 20;
  window.scrollTo({top: Math.max(0, top - targetTop), behavior: 'smooth'});
}

function sortDriveFolders(folders) {
  return [...folders].sort((a, b) => {
    const aPrefix = a.name.match(/^(\d+)\s*-\s*/);
    const bPrefix = b.name.match(/^(\d+)\s*-\s*/);
    if (aPrefix && bPrefix) return Number(aPrefix[1]) - Number(bPrefix[1]);
    if (aPrefix) return -1;
    if (bPrefix) return 1;
    return a.name.localeCompare(b.name, 'pt', {numeric: true, sensitivity: 'base'});
  });
}

function folderTabLabel(name) {
  return name.replace(/^\d+\s*-\s*/, '').trim();
}

function addDrivePhoto(file, folder) {
  const tile = document.createElement('button');
  tile.type = 'button';
  tile.className = 'photo';
  tile.dataset.category = folder.id;
  tile.setAttribute('aria-label', `Abrir fotografia: ${file.name}`);
  const image = createDriveImage(file);
  tile.append(image);
  tile.addEventListener('click', () => openModal(file));
  mosaic.append(tile);
  observePhotoFocus(image);
}

function createDriveImage(file) {
  const image = document.createElement('img');
  image.className = 'photo-image';
  image.draggable = false;
  image.src = driveImageUrl(file.id);
  image.alt = file.name;
  image.loading = 'lazy';
  image.decoding = 'async';
  if (isProductionHost) {
    image.addEventListener('error', () => {
      if (image.dataset.triedDriveFallback) return;
      image.dataset.triedDriveFallback = 'true';
      image.src = driveImageFallbackUrl(file.id);
    });
  }
  return image;
}

function addProjectCover(project, section) {
  const name = folderTabLabel(project.folder.name);
  const tile = document.createElement('button');
  tile.type = 'button';
  tile.className = 'photo project-cover';
  tile.setAttribute('aria-label', `Abrir projeto: ${name}`);
  if (project.coverPhoto) tile.append(createDriveImage(project.coverPhoto));
  else {
    const placeholder = document.createElement('div');
    placeholder.className = 'project-cover-placeholder';
    tile.append(placeholder);
  }
  const label = document.createElement('span');
  label.className = 'project-cover-label';
  label.textContent = name;
  tile.append(label);
  tile.addEventListener('click', () => openProjectGallery(section, project));
  mosaic.append(tile);
}

function updateMosaicSinglePhotoLayout() {
  const visiblePhotos = [...mosaic.querySelectorAll('.photo:not([hidden])')];
  const columns = Math.max(1, Math.min(visiblePhotos.length, 4));
  mosaic.style.setProperty('--columns', String(columns));
  const contentWidth = mosaic.clientWidth - 40;
  mosaic.style.setProperty('--tile-size', `${(contentWidth - 20 * (columns - 1)) / columns}px`);
  mosaic.classList.toggle(
    'is-single-photo',
    visiblePhotos.length === 1
      && !visiblePhotos[0].classList.contains('project-cover')
      && Boolean(visiblePhotos[0].querySelector('.photo-image')),
  );
}
window.addEventListener('resize', updateMosaicSinglePhotoLayout);

function renderSection(section) {
  activeSection = section;
  activeProject = null;
  mosaic.classList.remove('is-project-gallery');
  projectGalleryBar.hidden = true;
  mosaic.replaceChildren();
  section.photos.forEach(photo => addDrivePhoto(photo, section.folder));
  section.projects.forEach(project => addProjectCover(project, section));
  if (!section.photos.length && !section.projects.length) {
    appendFallbackMosaic(section.folder.id);
  }
  updateMosaicSinglePhotoLayout();
}

function openProjectGallery(section, project) {
  activeSection = section;
  activeProject = project;
  mosaic.classList.add('is-project-gallery');
  projectGalleryName.textContent = folderTabLabel(project.folder.name);
  projectGalleryCover.replaceChildren();
  projectGalleryCover.hidden = !project.coverPhoto;
  if (project.coverPhoto) {
    projectGalleryCover.append(createDriveImage(project.coverPhoto));
    projectGalleryCover.onclick = () => openModal(project.coverPhoto);
  }
  renderProjectCopy(project.copy);
  projectGalleryBar.hidden = false;
  if (project.coverPhoto) observePhotoFocus(projectGalleryCover.querySelector('img'));
  mosaic.replaceChildren();
  const galleryPhotos = project.photos.filter(photo => photo.id !== project.coverPhoto?.id);
  galleryPhotos.forEach(photo => addDrivePhoto(photo, section.folder));
  if (!galleryPhotos.length && !project.coverPhoto) appendFallbackMosaic(section.folder.id);
  updateMosaicSinglePhotoLayout();
  scrollTabsBelowTopActions();
}

function renderProjectCopy(text = '') {
  projectGalleryCopy.replaceChildren();
  const paragraphs = text.trim().split(/\n\s*\n/).map(paragraph => paragraph.trim()).filter(Boolean);
  paragraphs.forEach(paragraph => {
    const element = document.createElement('p');
    element.lang = document.documentElement.lang || 'pt';
    element.textContent = paragraph.replace(/\s*\n\s*/g, ' ');
    projectGalleryCopy.append(element);
  });
  projectGalleryCopy.hidden = paragraphs.length === 0;
}

async function fetchDriveText(file) {
  const params = new URLSearchParams({key: drive.apiKey, alt: 'media'});
  const response = await fetch(`${driveApiRoot}/files/${encodeURIComponent(file.id)}?${params}`, {cache: 'no-store'});
  if (!response.ok) throw new Error(`Não foi possível ler ${file.name}.`);
  return response.text();
}

async function loadSectionContent(folder) {
  const [photos, projectFolders] = await Promise.all([
    fetchDriveFiles(
      `'${folder.id}' in parents and mimeType contains 'image/' and trashed = false`,
      'id,name,mimeType,imageMediaMetadata(width,height)',
    ),
    fetchDriveFiles(
      `'${folder.id}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
      'id,name,mimeType',
    ),
  ]);
  const projects = await Promise.all(sortDriveFolders(projectFolders).map(async projectFolder => {
    const [projectPhotos, projectTextFiles] = await Promise.all([
      fetchDriveFiles(
        `'${projectFolder.id}' in parents and mimeType contains 'image/' and trashed = false`,
        'id,name,mimeType,imageMediaMetadata(width,height)',
      ),
      fetchDriveFiles(
        `'${projectFolder.id}' in parents and name contains '.txt' and trashed = false`,
        'id,name,mimeType',
      ),
    ]);
    const coverIndex = projectPhotos.findIndex(photo => /^1\s*-\s*/i.test(photo.name));
    if (coverIndex > 0) projectPhotos.unshift(projectPhotos.splice(coverIndex, 1)[0]);
    const textFile = projectTextFiles.find(file => file.name.toLowerCase().endsWith('.txt'));
    let copy = '';
    if (textFile) {
      try {
        copy = await fetchDriveText(textFile);
      } catch (error) {
        console.error('Google Drive project text:', error);
      }
    }
    return {
      folder: projectFolder,
      photos: projectPhotos,
      coverPhoto: projectPhotos.find(photo => /^1\s*-\s*/i.test(photo.name)) || null,
      copy,
    };
  }));
  return {folder, photos, projects};
}

const fallbackShades = ['#d4d4d4', '#a6a6a6', '#ececec', '#777', '#bdbdbd', '#999', '#e3e3e3', '#858585', '#c8c8c8', '#f0f0f0', '#aaa', '#707070'];
function appendFallbackMosaic(categoryId, hidden = false) {
  Array.from({length: 20}, (_, index) => {
    const tile = document.createElement('div');
    tile.className = 'photo fallback-photo';
    if (categoryId) tile.dataset.category = categoryId;
    tile.hidden = hidden;
    const square = document.createElement('div');
    square.className = 'fallback-square';
    square.style.backgroundColor = fallbackShades[index % fallbackShades.length];
    tile.append(square);
    mosaic.append(tile);
  });
}

function renderFallbackGallery(categoryIds = []) {
  mosaic.replaceChildren();
  const categories = categoryIds.length ? categoryIds : [null];
  categories.forEach((categoryId, categoryIndex) => {
    appendFallbackMosaic(categoryId, categoryId !== null && categoryIndex !== 0);
  });
}

async function loadDriveGallery() {
  if (!drive?.apiKey || !drive.rootFolderId) {
    clearCategoryTabs();
    renderFallbackGallery();
    setGalleryStatus(fallbackMessage);
    return;
  }
  setGalleryStatus('A carregar fotografias…');
  try {
    const [folders, rootPhotos] = await Promise.all([
      fetchDriveFiles(
        `'${drive.rootFolderId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
        'id,name,mimeType',
      ),
      fetchDriveFiles(
        `'${drive.rootFolderId}' in parents and mimeType contains 'image/' and trashed = false`,
        'id,name,mimeType,imageMediaMetadata(width,height)',
      ),
    ]);
    const collections = [
      {folder: {id: drive.rootFolderId, name: 'Olá'}, photos: rootPhotos, projects: []},
      ...await Promise.all(sortDriveFolders(folders).map(loadSectionContent)),
    ];
    gallerySections = collections;
    categoryNav.replaceChildren();
    collections.forEach(({folder, photos}, index) => {
      addCategoryTab(index === 0 ? folder.name : folderTabLabel(folder.name), folder.id, index === 0);
    });
    categoryNav.hidden = false;
    renderSection(gallerySections[0]);
    const noPhotosAnywhere = !collections.some(({photos, projects}) => (
      photos.length || projects.some(project => project.photos.length)
    ));
    if (noPhotosAnywhere) {
      setGalleryStatus('Adiciona fotografias à pasta do Drive.');
    } else {
      setGalleryStatus('', false);
    }
  } catch (error) {
    console.error('Google Drive gallery:', error);
    categoryNav.replaceChildren();
    if (drive?.rootFolderId) {
      addCategoryTab('Olá', drive.rootFolderId, true);
      categoryNav.hidden = false;
      gallerySections = [{folder: {id: drive.rootFolderId, name: 'Olá'}, photos: [], projects: []}];
      activeSection = gallerySections[0];
      renderFallbackGallery([drive.rootFolderId]);
    } else {
      clearCategoryTabs();
      renderFallbackGallery();
    }
    setGalleryStatus(fallbackMessage);
  }
}

categoryNav.addEventListener('click', event => {
  const button = event.target.closest('.category');
  if (!button) return;
  const nextSection = gallerySections.find(section => section.folder.id === button.dataset.filter);
  if (!nextSection || (button.classList.contains('active') && !activeProject)) return;
  categoryNav.querySelector('.category.active')?.classList.remove('active');
  button.classList.add('active');
  scrollTabsBelowTopActions();
  clearTimeout(transitionTimer);
  mosaic.classList.add('is-blurring');
  transitionTimer = setTimeout(() => {
    renderSection(nextSection);
    mosaic.classList.remove('is-blurring');
  }, 360);
});
projectGalleryClose?.addEventListener('click', () => {
  if (activeSection) renderSection(activeSection);
  window.scrollTo({top: 0, behavior: 'smooth'});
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
const modalClose = document.querySelector('.modal-close');
function positionModalClose() {
  if (!modalImage.naturalWidth || !modalImage.naturalHeight) return;
  const bounds = modalImage.getBoundingClientRect();
  const scale = Math.min(bounds.width / modalImage.naturalWidth, bounds.height / modalImage.naturalHeight);
  const renderedHeight = modalImage.naturalHeight * scale;
  const imageBottom = bounds.top + (bounds.height - renderedHeight) / 2 + renderedHeight;
  modalClose.style.top = `${(imageBottom + window.innerHeight) / 2 - modalClose.offsetHeight / 2}px`;
}
function openModal(photo) {
  modalClose.style.top = '50vh';
  modalImage.src = driveImageUrl(photo.id);
  modalImage.alt = photo.name;
  modal.showModal();
  requestAnimationFrame(positionModalClose);
}
modalImage.addEventListener('load', positionModalClose);
window.addEventListener('resize', positionModalClose);
modalClose.addEventListener('click', () => modal.close());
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
function setTheme(theme, persist = true) {
  const mode = ['light', 'dark', 'dynamic'].includes(theme) ? theme : 'light';
  root.dataset.colorMode = mode;
  root.dataset.theme = mode === 'dark' ? 'dark' : 'light';
  const labels = {light: 'Ativar tema escuro', dark: 'Ativar modo dinâmico', dynamic: 'Ativar tema claro'};
  themeToggle.setAttribute('aria-label', labels[mode]);
  themeToggle.title = labels[mode];
  const dark = mode === 'dark';
  themeMeta.setAttribute('content', dark ? '#202020' : '#fffdf9');
  if (persist) localStorage.setItem('lentelatente-theme', mode);
  window.setDynamicColorMode?.(mode === 'dynamic');
}
const savedTheme = localStorage.getItem('lentelatente-theme');
const themeWasSelected = localStorage.getItem('lentelatente-theme-selected') === 'true'
  || savedTheme === 'dark' || savedTheme === 'dynamic';
const systemColorScheme = window.matchMedia('(prefers-color-scheme: dark)');
let followsSystemTheme = !themeWasSelected;
setTheme(themeWasSelected ? savedTheme : systemColorScheme.matches ? 'dark' : 'light', false);
systemColorScheme.addEventListener('change', event => {
  if (followsSystemTheme) setTheme(event.matches ? 'dark' : 'light', false);
});
themeToggle.addEventListener('click', () => {
  followsSystemTheme = false;
  localStorage.setItem('lentelatente-theme-selected', 'true');
  const mode = root.dataset.colorMode || 'light';
  setTheme(mode === 'light' ? 'dark' : mode === 'dark' ? 'dynamic' : 'light');
});
