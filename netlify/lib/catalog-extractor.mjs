import { load } from 'cheerio';

export const STORE = 'https://lojadoaafloraatelier.lojavirtualnuvem.com.br';
const TTL = 5 * 60 * 1000;
const MAX_STALE_AGE = 60 * 60 * 1000;
const normalize = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const collections = new Set(['agua', 'ar', 'terra', 'fogo', 'fe', 'casa']);

function storeUrl(value) {
  const url = new URL(value, STORE);
  if (url.origin !== STORE || url.username || url.password) throw new Error('URL externa no catálogo');
  // A listagem acrescenta parâmetros de navegação ao mesmo produto canônico.
  url.search = '';
  url.hash = '';
  return url.href;
}

export function parseSitemap(xml) {
  const $ = load(xml, { xmlMode: true });
  if (!$('urlset').length) throw new Error('Sitemap inválido');
  return [...new Set($('url > loc').toArray().map((el) => storeUrl($(el).text().trim())))]
    .filter((url) => /^\/produtos\/[^/]+\/$/.test(new URL(url).pathname));
}

export function parseListing(html) {
  const $ = load(html);
  if (!$('main').length) throw new Error('Listagem pública inválida');
  return [...new Set($('.js-product-table a[href], [data-component="product-list-item"] a[href]').toArray()
    .map((el) => storeUrl($(el).attr('href')))
    .filter((url) => /^\/produtos\/[^/]+\/$/.test(new URL(url).pathname)))];
}

export function parseProduct(html, url) {
  const $ = load(html);
  const structured = $('script[type="application/ld+json"]').toArray()
    .map((el) => { try { return JSON.parse($(el).text()); } catch { return null; } });
  const page = structured.find((data) => data?.mainEntity?.['@type'] === 'Product')
    ?? structured.find((data) => data?.['@type'] === 'WebPage' && data.breadcrumb);
  const product = page?.mainEntity?.['@type'] === 'Product' ? page.mainEntity
    : structured.find((data) => data?.['@type'] === 'Product');
  if (!page || !product) throw new Error(`Dados estruturados ausentes: ${url}`);
  const name = $('.js-product-name').first().text().trim();
  const descriptionNode = $('.js-product-description').first().clone();
  descriptionNode.find('script, style').remove();
  descriptionNode.find('p, br, li, div').append(' ');
  const description = descriptionNode.text().replace(/\s+/g, ' ').trim()
    || (typeof product.description === 'string' ? product.description.replace(/\s+/g, ' ').trim() : '');
  const rawPrice = product.offers?.price;
  const price = Number(rawPrice);
  const categoryNames = (page.breadcrumb?.itemListElement ?? []).slice(1, -1).map((item) => item.name);
  const matches = [...new Set(categoryNames.map(normalize).filter((id) => collections.has(id)))];
  const images = [...new Set($('.js-product-images a[data-fancybox="product-gallery"]').toArray().map((el) => {
    const image = new URL($(el).attr('href'), STORE);
    if (image.protocol !== 'https:' || !image.hostname.endsWith('.mitiendanube.com')) throw new Error('Imagem inválida');
    return image.href;
  }))];
  const canonical = storeUrl($('link[rel="canonical"]').attr('href') || '');
  if (!name || !description || rawPrice == null || rawPrice === '' || !Number.isFinite(price) || price < 0 || !images.length || canonical !== url) {
    throw new Error(`Produto incompleto: ${url}`);
  }
  const availability = product.offers?.availability;
  const availableStates = new Map([
    ['https://schema.org/InStock', true], ['http://schema.org/InStock', true],
    ['https://schema.org/OutOfStock', false], ['http://schema.org/OutOfStock', false],
  ]);
  if (!availableStates.has(availability)) throw new Error(`Disponibilidade desconhecida: ${url}`);
  return {
    name, price, images, description, category: categoryNames.join(' / '), product_url: canonical,
    collection: matches.length === 1 ? matches[0] : '',
    // Identidade e disponibilidade são somente metadados da integração.
    id: canonical, available: availableStates.get(availability),
  };
}

async function download(url, signal) {
  let response;
  try {
    response = await fetch(url, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
      redirect: 'error', headers: { 'User-Agent': 'AfloraPublicCatalog/1.0' },
    });
  } catch (error) {
    error.path = new URL(url).pathname;
    throw error;
  }
  if (!response.ok) {
    const error = new Error(`Nuvemshop HTTP ${response.status}`);
    error.status = response.status;
    error.path = new URL(url).pathname;
    throw error;
  }
  return response.text();
}

export async function readCatalog(read = download) {
  const signal = AbortSignal.timeout(24000);
  const discovered = new Set(parseSitemap(await read(`${STORE}/sitemap.xml`, signal)));
  const listed = new Set();
  // A listagem publica novos produtos antes da regeneração diária do sitemap.
  for (let page = 1; ; page++) {
    const listingUrl = `${STORE}/produtos/${page === 1 ? '' : `?page=${page}`}`;
    const pageUrls = parseListing(await read(listingUrl, signal));
    if (!pageUrls.length) break;
    if (pageUrls.every((url) => listed.has(url))) throw new Error('Paginação da listagem repetida');
    for (const url of pageUrls) { listed.add(url); discovered.add(url); }
  }
  const urls = [...discovered];
  const products = new Array(urls.length);
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(5, urls.length) }, async () => {
    while (cursor < urls.length) {
      const index = cursor++;
      try {
        products[index] = parseProduct(await read(urls[index], signal), urls[index]);
      } catch (error) {
        // Sitemap e listagem podem manter URLs de produtos removidos.
        if ([404, 410].includes(error.status)) {
          console.warn('catalog_removed_product_url', { status: error.status, path: new URL(urls[index]).pathname });
          continue;
        }
        error.path ??= new URL(urls[index]).pathname;
        throw error;
      }
    }
  }));
  const currentProducts = products.filter(Boolean);
  if (urls.length && !currentProducts.length) throw new Error('Nenhum produto descoberto pôde ser carregado');
  const unknown = currentProducts.filter((p) => !p.collection).map((p) => ({ url: p.product_url, category: p.category }));
  if (unknown.length) console.warn('Categorias para revisão:', JSON.stringify(unknown));
  return { source: 'nuvemshop', fetchedAt: new Date().toISOString(), complete: true, productCount: currentProducts.length, products: currentProducts, unknownCategories: unknown };
}
