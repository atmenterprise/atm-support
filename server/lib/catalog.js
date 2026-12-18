import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { marked } from 'marked';

// DATA_DIR lets a deployment mount its own product list and articles without rebuilding the image.
const dataDir = process.env.DATA_DIR
  ? pathToFileURL(resolve(process.env.DATA_DIR) + '/')
  : new URL('../../data/', import.meta.url);
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function fail(message) {
  throw new Error(`Invalid catalog data: ${message}`);
}

export async function loadProducts() {
  const { products } = JSON.parse(await readFile(new URL('products.json', dataDir), 'utf8'));
  if (!Array.isArray(products)) fail('products.json needs a "products" array.');

  const ids = new Set();
  for (const product of products) {
    if (typeof product.id !== 'string' || !slugPattern.test(product.id)) fail(`product id "${product.id}" must be a lowercase slug.`);
    if (ids.has(product.id)) fail(`product id "${product.id}" is listed twice.`);
    if (typeof product.name !== 'string' || !product.name) fail(`product "${product.id}" needs a name.`);
    if (typeof product.active !== 'boolean') fail(`product "${product.id}" needs "active": true or false.`);
    if (product.versions !== undefined && !(Array.isArray(product.versions) && product.versions.every(v => typeof v === 'string'))) {
      fail(`product "${product.id}" versions must be a list of strings.`);
    }
    ids.add(product.id);
  }
  if (!products.some(product => product.active)) fail('at least one product must be active.');

  return products.map(({ id, name, description = '', icon = null, url = null, active, versions = [] }) => ({ id, name, description, icon, url, active, versions }));
}

// Articles are Markdown files with a small front matter block of `key: value` lines.
function parseArticle(slug, source) {
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(source.replace(/\r\n/g, '\n'));
  if (!match) fail(`knowledge-base/${slug}.md needs a front matter block.`);

  const meta = {};
  for (const line of match[1].split('\n')) {
    const separator = line.indexOf(':');
    if (separator < 1) continue;
    meta[line.slice(0, separator).trim()] = line.slice(separator + 1).trim().replace(/^"(.*)"$/, '$1');
  }
  if (!meta.title) fail(`knowledge-base/${slug}.md needs a title.`);

  return {
    slug,
    title: meta.title,
    summary: meta.summary ?? '',
    product: meta.product || null,
    updated: meta.updated ?? null,
    // Articles are authored in this repository, so their HTML is trusted.
    html: marked.parse(match[2]),
  };
}

export async function loadKnowledgeBase(productIds) {
  const dir = new URL('knowledge-base/', dataDir);
  const files = (await readdir(dir)).filter(name => name.endsWith('.md')).sort();
  const articles = await Promise.all(files.map(async name => {
    const slug = name.slice(0, -3);
    if (!slugPattern.test(slug)) fail(`knowledge-base/${name} must have a lowercase slug as its file name.`);
    const article = parseArticle(slug, await readFile(new URL(name, dir), 'utf8'));
    if (article.product && !productIds.has(article.product)) fail(`knowledge-base/${name} names unknown product "${article.product}".`);
    return article;
  }));
  return articles.sort((a, b) => (b.updated ?? '').localeCompare(a.updated ?? '') || a.title.localeCompare(b.title));
}
