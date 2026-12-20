import {enrich} from './markets.mjs';
const EMPTY_DB = {
  cards: [],
  products: [],
  cardsById: new Map(),
  cardsByName: new Map(),
  cardsBySet: new Map(),
  productsByName: new Map(),
  meta: null,
};

export const normalizeOfflineName = (name = '') =>
  String(name)
    .toLowerCase()
    .replace(/^\uFEFF/, '')
    .replace(/[“”]/g, '"')
    .replace(/[’‘]/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

export const safeFileName = (value = '') =>
  String(value)
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);

const safeArray = (value) => (Array.isArray(value) ? value : []);
const isElectron = () => Boolean(window.electronAPI?.readYgoOfflineData);

const normalizePayloadCards = (payload) => safeArray(payload?.data || payload?.cards || payload);
const normalizePayloadProducts = (payload) => safeArray(payload?.data || payload?.products || payload);

const isHttpLike = (value = '') => /^(https?:|data:|blob:|file:)/i.test(String(value));
const isWindowsAbsolutePath = (value = '') => /^[a-zA-Z]:[\\/]/.test(String(value));

const toFileUrl = (value = '') => {
  const normalized = String(value).replace(/\\/g, '/');
  if (isWindowsAbsolutePath(normalized)) return `file:///${encodeURI(normalized)}`;
  if (normalized.startsWith('/')) return `file://${encodeURI(normalized)}`;
  return normalized;
};

const toRelativePublicPath = (value = '') => String(value).replace(/^\/+/, '');

const normalizeImageSrc = (value = '', fallback = '') => {
  const raw = String(value || '').trim();
  const backup = String(fallback || '').trim();

  if (raw) {
    if (isHttpLike(raw)) return raw;

    // Il protocollo custom ygo-data:// funziona solo se registrato nel main Electron.
    // Nell'exe non registrato lascia le img vuote: lo convertiamo su public/data.
    if (raw.startsWith('ygo-data://')) {
      if (isElectron()) return raw;
      const relative = raw.replace(/^ygo-data:\/\//, '').replace(/^\/+/, '');
      return toRelativePublicPath(`data/${relative}`.replace(/^data\/data\//, 'data/'));
    }

    if (isWindowsAbsolutePath(raw) || raw.startsWith('/Users/') || raw.startsWith('/home/') || raw.startsWith('/var/') || raw.startsWith('/tmp/')) {
      return toFileUrl(raw);
    }

    if (/^\/?data\//.test(raw) && isElectron()) return raw.replace(/^\/?data\//, 'ygo-data://');
    if (raw.startsWith('/data/')) return toRelativePublicPath(raw);
    return raw;
  }

  return isElectron() ? backup.replace(/^\/?data\//, 'ygo-data://') : toRelativePublicPath(backup);
};


const getBrowserCardImage = (card) => {
  const local = card?.local_image || card?.card_images?.[0]?.local_image;
  const imageId = card?.card_images?.[0]?.id || card?.id;
  return normalizeImageSrc(local, imageId ? `data/cards/${imageId}.jpg` : '');
};

const getBrowserProductImage = (product) => {
  const local = product?.local_image || product?.image || product?.set_image || product?.image_url;
  const fileName = product?.local_image_file || `${safeFileName(product?.set_name || product?.set_code || '')}.jpg`;
  return normalizeImageSrc(local, fileName ? `data/products/${encodeURIComponent(fileName)}` : '');
};

const decorateBrowserCard = (card) => ({
  ...card,
  local_image: getBrowserCardImage(card),
  card_images: Array.isArray(card.card_images)
    ? card.card_images.map((img, index) => ({
        ...img,
        local_image: index === 0 ? getBrowserCardImage(card) : img.local_image,
      }))
    : card.card_images,
});

const decorateBrowserProduct = (product) => ({
  ...product,
  local_image: getBrowserProductImage(product),
  image: getBrowserProductImage(product),
});

const buildDb = (cardsPayload = {}, productsPayload = {}, { browserDecorate = false } = {}) => {
  const rawCards = normalizePayloadCards(cardsPayload);
  const rawProducts = normalizePayloadProducts(productsPayload);
  const cards = browserDecorate ? rawCards.map(decorateBrowserCard) : rawCards;
  const products = browserDecorate ? rawProducts.map(decorateBrowserProduct) : rawProducts;

  const cardsById = new Map();
  const cardsByName = new Map();
  const cardsBySet = new Map();
  const productsByName = new Map();

  cards.forEach((card) => {
    cardsById.set(String(card.id), card);
    cardsByName.set(normalizeOfflineName(card.name), card);

    safeArray(card.card_sets).forEach((set) => {
      const setKey = normalizeOfflineName(set.set_name);
      if (!cardsBySet.has(setKey)) cardsBySet.set(setKey, []);
      cardsBySet.get(setKey).push({
        ...card,
        pulledRarity: set.set_rarity,
        pulledSetCode: set.set_code,
      });
    });
  });

  products.forEach((product) => {
    productsByName.set(normalizeOfflineName(product.set_name), product);
  });

  enrich({products,cardsBySet,productsByName,cardsById},productsPayload.editions);
  return {
    cards,
    products,
    cardsById,
    cardsByName,
    cardsBySet,
    productsByName,
    meta: {
      ...(cardsPayload.meta || productsPayload.meta || {}),
      cardsUpdatedAt: cardsPayload.updatedAt || cardsPayload.meta?.updatedAt || cardsPayload.meta?.cardsUpdatedAt || null,
      productsUpdatedAt: productsPayload.updatedAt || productsPayload.meta?.updatedAt || productsPayload.meta?.productsUpdatedAt || null,
      cardCount: cards.length,
      productCount: products.length,
    },
  };
};

export const loadOfflineYgoData = async () => {
  try {
    if (isElectron()) {
      const electronPayload = await window.electronAPI.readYgoOfflineData();
      return buildDb(
        {
          data: electronPayload?.cards || [],
          meta: electronPayload?.meta || {},
          updatedAt: electronPayload?.meta?.cardsUpdatedAt || null,
        },
        {
          editions:electronPayload.editions,data: electronPayload?.products || [],
          meta: electronPayload?.meta || {},
          updatedAt: electronPayload?.meta?.productsUpdatedAt || null,
        },
      );
    }

    const [cardsRes, productsRes] = await Promise.all([
      fetch('/data/cards.json', { cache: 'no-store' }),
      fetch('/data/products.json', { cache: 'no-store' }),
    ]);

    if (!cardsRes.ok || !productsRes.ok) return EMPTY_DB;

    const [cardsPayload, productsPayload] = await Promise.all([
      cardsRes.json(),
      productsRes.json(),
    ]);

    const supplementary=await fetch('/data/supplemental-cards.json').then(r=>r.ok?r.json():{}).catch(()=>({}));
    return buildDb({data:[...normalizePayloadCards(cardsPayload),...(supplementary.data||[])]}, productsPayload, { browserDecorate: true });
  } catch (error) {
    console.warn('Database offline non trovato. Nessuna chiamata API verrà eseguita all’avvio.', error);
    return EMPTY_DB;
  }
};

export const getLocalCardImage = (card) => {
  if(card?.artId)return normalizeImageSrc('', 'data/cards/'+card.artId+'.jpg');
  const local = card?.local_image || card?.card_images?.[0]?.local_image || card?.image;
  const imageId = card?.card_images?.[0]?.id || card?.id;
  return normalizeImageSrc(local, imageId ? `data/cards/${imageId}.jpg` : '');
};

export const getLocalProductImage = (product) => {
  if(product?.cover)return 'ygo-data://covers/'+product.cover+'.webp';
  if(product?.format==='OCG'||product?.format==='MD')return undefined;
  if(product?.catalogOnly&&!product?.set_image)return undefined;
  const candidates=[product?.local_image,product?.image,product?.set_image,product?.image_url];
  // Older migrated catalogs retained remote set_image URLs despite bundled covers.
  // Desktop cache and seed assets use the stable set code, not a translated name.
  const local=isElectron()?candidates.find(value=>value&&!/^https?:/i.test(value)):candidates.find(Boolean);
  const fileName=isElectron()&&product?.set_code?`${safeFileName(product.set_code)}.jpg`:product?.local_image_file||`${safeFileName(product?.set_name||product?.set_code||'')}.jpg`;
  return normalizeImageSrc(local,`data/products/${encodeURIComponent(fileName)}`);
};

export const convertCardForApp = (card, extra = {}) => ({
  uid: `${card.id}-${Math.random()}`,
  id: card.id,
  name: card.name,
  effect: card.desc,
  image: getLocalCardImage(card),
  count: 1,
  race: card.race,
  attribute: card.attribute,
  type: card.type,
  atk: card.atk,
  def: card.def,
  level: card.level,
  linkval: card.linkval, linkmarkers: card.linkmarkers, scale: card.scale, pend_desc: card.pend_desc, monster_desc: card.monster_desc,
  rarity: extra.rarity || card.pulledRarity || 'Common',
});

export const findCardsByNames = (db, names = []) =>
  names.map((name) => db?.cardsByName?.get(normalizeOfflineName(name))).filter(Boolean);

export const findCardsByIds = (db, ids = []) =>
  ids.map((id) => db?.cardsById?.get(String(id))).filter(Boolean);

export const getCardsForSetOffline = (db, setName) =>
  db?.cardsBySet?.get(normalizeOfflineName(setName)) || [];

export const readPackSettingFile = async (filename) => {
  if (window.electronAPI?.readPackSettingFile) {
    return window.electronAPI.readPackSettingFile(filename);
  }

  const res = await fetch(`/packs_settings/${filename}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Impossibile leggere /packs_settings/${filename} (${res.status})`);
  return res.text();
};

export const runOfflineUpdate = async (onProgress = () => {}, options = {}) => {
  if (window.electronAPI?.updateYgoOfflineData) {
    return window.electronAPI.updateYgoOfflineData(options);
  }

  throw new Error('Run Veylpack for Windows to update the offline library.');
};
