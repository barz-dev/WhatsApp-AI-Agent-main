#!/usr/bin/env node
'use strict';
/**
 * duck.js — scraper DuckDuckGo: search web/gambar/video + download video/foto.
 *
 * Pakai:
 *   node duck.js search ayam
 *   node duck.js search ayam --type image
 *   node duck.js search ayam --type video
 *   node duck.js search ayam --limit 5
 *   node duck.js dl https://contoh.com/foto.jpg
 *   node duck.js dl https://situs.com/halaman-video
 *   node duck.js dl 3                  (hasil nomor 3 dari search terakhir)
 *   node duck.js dl https://.../x.mp4 output.mp4
 *   node duck.js help
 *
 * Tanpa dependensi. Node >= 18 (global fetch).
 */
const fs = require('fs');
const path = require('path');

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const CACHE_FILE = path.join(process.cwd(), '.duck-cache.json');
const DL_DIR = path.join(process.cwd(), 'downloads');

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
function decodeEntities(s) {
  return String(s || '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&#x2F;/g, '/')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}
function stripTags(s) { return decodeEntities(String(s || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim(); }
async function fetchText(url, timeoutMs = 30000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': UA, 'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8' }, signal: ctrl.signal });
    const text = await res.text();
    return { res, text };
  } finally { clearTimeout(timer); }
}

// ---------------- SEARCH ----------------
async function searchWebDDG(q, limit) {
  const { text } = await fetchText('https://lite.duckduckgo.com/lite/?q=' + encodeURIComponent(q));
  if (/select all squares|anomaly-modal|challenge/i.test(text)) throw new Error('DDG web diblokir (captcha)');
  const links = [...text.matchAll(/<a[^>]+href="([^"]+)"[^>]*class=['"]result-link['"][^>]*>(.*?)<\/a>/gs)];
  const alts = links.length ? links : [...text.matchAll(/<a[^>]+class=['"]result-link['"][^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gs)];
  const snippets = [...text.matchAll(/class=['"]result-snippet['"][^>]*>(.*?)<\/td>/gs)].map((m) => stripTags(m[1]));
  const out = [];
  for (let i = 0; i < alts.length && out.length < limit; i++) {
    let href = decodeEntities(alts[i][1]);
    try {
      const u = new URL(href, 'https://duckduckgo.com');
      const uddg = u.searchParams.get('uddg');
      if (uddg) href = uddg;
    } catch (_) {}
    out.push({ type: 'web', title: stripTags(alts[i][2]), url: href, snippet: snippets[i] || '' });
  }
  return out;
}
async function searchWebBing(q, limit) {
  const { text } = await fetchText('https://www.bing.com/search?q=' + encodeURIComponent(q));
  const blocks = [...text.matchAll(/<li class="b_algo"[^>]*>([\s\S]*?)<\/li>/g)].map((m) => m[1]);
  const out = [];
  for (const b of blocks) {
    const m = b.match(/<h2[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    if (!m) continue;
    let href = decodeEntities(m[1]);
    const um = href.match(/[?&]u=a1([A-Za-z0-9_\-]+)/);
    if (um) { try { href = Buffer.from(um[1], 'base64url').toString('utf8'); } catch (_) {} }
    const snip = b.match(/<p[^>]*>([\s\S]*?)<\/p>/);
    out.push({ type: 'web', title: stripTags(m[2]), url: href, snippet: snip ? stripTags(snip[1]) : '' });
    if (out.length >= limit) break;
  }
  return out;
}
async function ddgVqd(q, kind) {
  const page = kind === 'video' ? '&iax=videos&ia=videos' : '&iax=images&ia=images';
  const { text } = await fetchText('https://duckduckgo.com/?q=' + encodeURIComponent(q) + page);
  const m = text.match(/vqd=['"]([^'"]+)['"]/) || text.match(/vqd=([\d-]+)/);
  if (!m) throw new Error('token vqd tidak ketemu (DDG blokir?)');
  return m[1];
}
async function searchImagesDDG(q, limit) {
  const vqd = await ddgVqd(q, 'image');
  const { text } = await fetchText('https://duckduckgo.com/i.js?l=us-en&o=json&q=' + encodeURIComponent(q) + '&vqd=' + encodeURIComponent(vqd) + '&f=,,&p=1');
  const data = JSON.parse(text);
  return (data.results || []).slice(0, limit).map((r) => ({
    type: 'image', title: r.title || '', url: r.image, page: r.url || '', source: r.source || '', thumb: r.thumbnail || '',
  })).filter((r) => r.url);
}
async function searchImagesBing(q, limit) {
  const { text } = await fetchText('https://www.bing.com/images/search?q=' + encodeURIComponent(q) + '&form=HDRSC2');
  const urls = [...text.matchAll(/"murl":"((?:[^"\\]|\\.)*)"/g)].map((m) => { try { return JSON.parse('"' + m[1] + '"'); } catch (_) { return ''; } }).filter(Boolean);
  return [...new Set(urls)].slice(0, limit).map((url) => ({ type: 'image', title: '', url, page: '', source: new URL(url).hostname, thumb: '' }));
}
async function searchVideosDDG(q, limit) {
  const vqd = await ddgVqd(q, 'video');
  const { text } = await fetchText('https://duckduckgo.com/v.js?o=json&q=' + encodeURIComponent(q) + '&vqd=' + encodeURIComponent(vqd) + '&f=,,&p=1');
  const data = JSON.parse(text);
  return (data.results || []).slice(0, limit).map((r) => ({
    type: 'video', title: r.title || '', url: r.content || r.url || '', publisher: r.publisher?.name || '', duration: r.duration || '', thumb: r.images?.medium || r.images?.thumbnail || '',
  })).filter((r) => r.url);
}
async function searchVideosBing(q, limit) {
  const { text } = await fetchText('https://www.bing.com/videos/search?q=' + encodeURIComponent(q));
  const out = [];
  const cards = [...text.matchAll(/<div class="[^"]*vrhdata[^>]*data-title="([^"]*)"[^>]*>/g)];
  void cards;
  const linkRe = /<a[^>]+href="(https?:[^"]+)"[^>]*>\s*<[^>]+class="[^"]*title[^"]*"[^>]*>([\s\S]*?)</g;
  let m;
  while ((m = linkRe.exec(text)) && out.length < limit) {
    out.push({ type: 'video', title: stripTags(m[2]), url: decodeEntities(m[1]), publisher: '', duration: '', thumb: '' });
  }
  if (!out.length) throw new Error('hasil video Bing kosong');
  return out;
}

async function runSearch(query, type, limit) {
  const all = [];
  const errors = [];
  const tryPush = async (label, fn) => {
    try { const r = await fn(); all.push(...r); if (!r.length) errors.push(label + ': kosong'); }
    catch (e) { errors.push(label + ': ' + e.message); }
  };
  if (type === 'web' || type === 'all') {
    await tryPush('web(DDG)', () => searchWebDDG(query, limit));
    if (!all.some((r) => r.type === 'web')) await tryPush('web(Bing)', () => searchWebBing(query, limit));
  }
  if (type === 'image' || type === 'all') {
    await tryPush('gambar(DDG)', () => searchImagesDDG(query, limit));
    if (!all.some((r) => r.type === 'image')) await tryPush('gambar(Bing)', () => searchImagesBing(query, limit));
  }
  if (type === 'video' || type === 'all') {
    await tryPush('video(DDG)', () => searchVideosDDG(query, limit));
    if (!all.some((r) => r.type === 'video')) await tryPush('video(Bing)', () => searchVideosBing(query, limit));
  }
  return { results: all, errors };
}

// ---------------- DOWNLOAD ----------------
const EXT_BY_TYPE = {
  'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'image/avif': '.avif', 'image/svg+xml': '.svg', 'image/bmp': '.bmp',
  'video/mp4': '.mp4', 'video/webm': '.webm', 'video/quicktime': '.mov', 'video/x-matroska': '.mkv',
};
function sanitizeName(s) {
  return String(s || 'file').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 80) || 'file';
}
function filenameFromUrl(url, contentType, titleHint) {
  let base = '';
  try { base = decodeURIComponent(new URL(url).pathname.split('/').pop() || ''); } catch (_) {}
  const m = base.match(/^(.+?)(\.[a-z0-9]{2,5})$/i);
  if (m) return sanitizeName(m[1]) + m[2].toLowerCase();
  const ext = EXT_BY_TYPE[String(contentType || '').split(';')[0].trim()] || '';
  return sanitizeName(titleHint || 'duck-download') + ext;
}
async function downloadToFile(url, outPath) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 300000);
  try {
    const res = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': UA }, signal: ctrl.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status + ' dari ' + url);
    const total = Number(res.headers.get('content-length') || 0);
    const ws = fs.createWriteStream(outPath);
    let done = 0;
    let lastPct = -1;
    for await (const chunk of res.body) {
      done += chunk.length;
      ws.write(chunk);
      if (total) {
        const pct = Math.floor((done / total) * 100);
        if (pct !== lastPct && pct % 10 === 0) { process.stdout.write('\r  ' + pct + '% (' + fmtBytes(done) + '/' + fmtBytes(total) + ')'); lastPct = pct; }
      }
    }
    await new Promise((resolve, reject) => { ws.end(resolve); ws.on('error', reject); });
    if (total) process.stdout.write('\n');
    return { contentType: res.headers.get('content-type') || '', finalUrl: res.url, bytes: done };
  } finally { clearTimeout(timer); }
}
function fmtBytes(n) {
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1024 / 1024).toFixed(2) + ' MB';
}
function pickBestMediaFromHtml(html, pageUrl) {
  const meta = (prop) => {
    const escProp = prop.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const keyRe = new RegExp('(?:property|name)=["\']' + escProp + '["\']', 'i');
    let tm;
    const tagRe = /<meta[^>]*>/gi;
    while ((tm = tagRe.exec(html))) {
      if (!keyRe.test(tm[0])) continue;
      const cm = tm[0].match(/content=["']([^"']+)["']/i);
      if (cm) return decodeEntities(cm[1]);
    }
    return '';
  };
  const vidMeta = meta('og:video') || meta('og:video:url') || meta('twitter:player:stream');
  if (vidMeta) return { url: new URL(vidMeta, pageUrl).href, kind: 'video', via: 'og:video' };
  const isVideoExt = (s) => /\.(mp4|webm|mov|mkv|m4v)(\?|$)/i.test(s) || !/\.(mp3|ogg|wav|flac|aac|svg|jpg|jpeg|png|webp|gif)(\?|$)/i.test(s);
  const videoSrcs = [...html.matchAll(/<video[^>]+src=["']([^"']+)["']/gi)].map((m) => decodeEntities(m[1])).filter(isVideoExt);
  if (videoSrcs.length) return { url: new URL(videoSrcs[0], pageUrl).href, kind: 'video', via: '<video>' };
  const imgMeta = meta('og:image') || meta('twitter:image');
  if (imgMeta) return { url: new URL(imgMeta, pageUrl).href, kind: 'image', via: 'og:image' };
  const sourceSrcs = [...html.matchAll(/<source[^>]+src=["']([^"']+)["']/gi)].map((m) => decodeEntities(m[1])).filter((s) => /\.(mp4|webm|mov|mkv|m4v)(\?|$)/i.test(s));
  if (sourceSrcs.length) return { url: new URL(sourceSrcs[0], pageUrl).href, kind: 'video', via: '<source>' };
  const imgs = [...html.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)].map((m) => decodeEntities(m[1])).filter((s) => !/data:|sprite|logo|icon|footer|wikimedia|\.svg(\?|$)/i.test(s));
  if (imgs.length) return { url: new URL(imgs[0], pageUrl).href, kind: 'image', via: '<img>' };
  return null;
}
async function download(target, outArg, titleHint) {
  fs.mkdirSync(DL_DIR, { recursive: true });
  let url = target;
  // target angka -> dari cache search terakhir
  if (/^\d+$/.test(target)) {
    let cache;
    try { cache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8')); } catch (_) { throw new Error('cache search tidak ada. Jalankan dulu: node duck.js search <kata>'); }
    const item = cache.results[Number(target) - 1];
    if (!item) throw new Error('Hasil nomor ' + target + ' tidak ada di cache (ada ' + cache.results.length + ').');
    url = item.type === 'image' && item.url ? item.url : (item.url || item.page);
    titleHint = titleHint || item.title;
    console.log('Dari cache #' + target + ' [' + item.type + '] ' + (item.title || '') + '\n  ' + url);
  }
  if (!/^https?:\/\//i.test(url)) throw new Error('target harus URL http(s) atau nomor hasil search.');
  // coba tebak halaman vs file langsung dari ekstensi
  const pathName = (() => { try { return new URL(url).pathname.toLowerCase(); } catch (_) { return ''; } })();
  const looksFile = /\.(jpe?g|png|webp|gif|avif|bmp|svg|mp4|webm|mov|mkv|m3u8)(\?|$)/i.test(pathName);
  if (!looksFile) {
    console.log('Membuka halaman, mencari media utama…');
    const { res, text } = await fetchText(url);
    const ct = res.headers.get('content-type') || '';
    if (ct.includes('image/') || ct.includes('video/')) {
      const out = outArg || path.join(DL_DIR, filenameFromUrl(res.url, ct, titleHint));
      console.log('Download langsung: ' + res.url);
      const info = await downloadToFile(res.url, out);
      console.log('OK ' + out + ' (' + fmtBytes(info.bytes) + ')');
      return out;
    }
    const best = pickBestMediaFromHtml(text, res.url);
    if (!best) throw new Error('Tidak menemukan video/gambar di halaman itu.');
    console.log('Media ditemukan (' + best.via + ', ' + best.kind + '): ' + best.url);
    url = best.url;
    titleHint = titleHint || best.via;
  }
  const out = outArg || path.join(DL_DIR, filenameFromUrl(url, '', titleHint));
  console.log('Mengunduh: ' + url);
  const info = await downloadToFile(url, out);
  console.log('OK ' + out + ' (' + fmtBytes(info.bytes) + ', ' + (info.contentType || 'unknown') + ')');
  return out;
}

// ---------------- CLI ----------------
function usage() {
  console.log([
    'duck.js — search DuckDuckGo + download video/foto',
    '',
    '  node duck.js search ayam',
    '  node duck.js search ayam --type image',
    '  node duck.js search ayam --type video',
    '  node duck.js search ayam --limit 5',
    '  node duck.js dl https://contoh.com/foto.jpg',
    '  node duck.js dl https://situs.com/halaman-video',
    '  node duck.js dl 3                 (hasil nomor 3 dari search terakhir)',
    '  node duck.js dl <url> output.mp4',
    '  node duck.js help',
  ].join('\n'));
}
async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h') { usage(); return; }

  if (cmd === 'search') {
    let type = 'all';
    let limit = 10;
    const words = [];
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === '--type' && rest[i + 1]) type = rest[++i];
      else if (rest[i] === '--limit' && rest[i + 1]) limit = Math.max(1, Math.min(30, Number(rest[++i]) || 10));
      else if (rest[i].startsWith('--type=')) type = rest[i].slice(7);
      else if (rest[i].startsWith('--limit=')) limit = Math.max(1, Math.min(30, Number(rest[i].slice(8)) || 10));
      else if (!rest[i].startsWith('--')) words.push(rest[i]);
    }
    const query = words.join(' ').trim();
    if (!query) { console.error('Kasih kata kunci. Contoh: node duck.js search ayam'); process.exit(1); }
    console.log('Mencari "' + query + '" (' + type + ', maks ' + limit + '/jenis)…');
    const { results, errors } = await runSearch(query, type, limit);
    if (errors.length) console.log('[catatan] ' + errors.join(' · '));
    if (!results.length) { console.error('Tidak ada hasil. Coba kata kunci lain.'); process.exit(1); }
    fs.writeFileSync(CACHE_FILE, JSON.stringify({ query, at: new Date().toISOString(), results }, null, 1));
    results.forEach((r, i) => {
      const label = r.type === 'web' ? 'WEB' : r.type === 'image' ? 'IMG' : 'VID';
      console.log('\n' + (i + 1) + '. [' + label + '] ' + (r.title || '(tanpa judul)'));
      if (r.type === 'image') {
        console.log('   foto : ' + r.url);
        if (r.page) console.log('   halaman: ' + r.page);
      } else if (r.type === 'video') {
        console.log('   video: ' + r.url);
        if (r.publisher || r.duration) console.log('   ' + [r.publisher, r.duration].filter(Boolean).join(' · '));
      } else {
        console.log('   ' + r.url);
        if (r.snippet) console.log('   ' + r.snippet.slice(0, 180));
      }
    });
    console.log('\n' + results.length + ' hasil. Download: node duck.js dl <nomor>  (cache: ' + CACHE_FILE + ')');
    return;
  }

  if (cmd === 'dl' || cmd === 'download') {
    const target = rest[0];
    if (!target) { console.error('Kasih URL atau nomor hasil search. Contoh: node duck.js dl https://contoh.com/foto.jpg'); process.exit(1); }
    const outArg = rest[1] && !rest[1].startsWith('--') ? path.resolve(process.cwd(), rest[1]) : '';
    await download(target, outArg);
    return;
  }

  console.error('Perintah tidak dikenal: ' + cmd);
  usage();
  process.exit(1);
}

main().catch((err) => { console.error('Gagal: ' + err.message); process.exit(1); });
