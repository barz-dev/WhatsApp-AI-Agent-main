const test = require('node:test');
const assert = require('node:assert/strict');
const { isNewsletterForward, detectSalesPromo, extractMessageText } = require('../plugins/grup/antiforward');

test('detects newsletter metadata inside extended text message', () => {
  assert.equal(isNewsletterForward({ extendedTextMessage: { contextInfo: { forwardedNewsletterMessageInfo: { newsletterJid: '123@newsletter' } } } }), true);
});

test('detects newsletter metadata inside ephemeral wrapper', () => {
  assert.equal(isNewsletterForward({ ephemeralMessage: { message: { imageMessage: { contextInfo: { forwardedNewsletterMessageInfo: { newsletterJid: '123@newsletter' } } } } } }), true);
});

test('does not flag ordinary forwards or messages without newsletter metadata', () => {
  assert.equal(isNewsletterForward({ extendedTextMessage: { contextInfo: { isForwarded: true, forwardingScore: 1 } } }), false);
  assert.equal(isNewsletterForward({ conversation: 'hello' }), false);
});

test('does not match arbitrary nested user content', () => {
  assert.equal(isNewsletterForward({ extendedTextMessage: { text: 'forwardedNewsletterMessageInfo' } }), false);
});

test('salesGuard detects poster-style selling forward (price list + CTA)', () => {
  const text = [
    'NETHRAVEN AI - UNCENSORED',
    'Chat AI bebas, chat code, tanpa filter',
    'HARGA TOKEN 1.000.000 Token - Rp15.000, 5.000.000 Token - Rp50.000',
    'MINAT? LANGSUNG CHAT ADMIN',
    'WA: 083181213013 Tele: @RansVelt'
  ].join('\n');
  const result = detectSalesPromo(text);
  assert.equal(result.isPromo, true);
  assert.ok(result.categories.includes('price'));
  assert.ok(result.categories.includes('cta'));
});

test('salesGuard detects short selling forward', () => {
  assert.equal(detectSalesPromo('Jual panel Pterodactyl RAM 2GB cuma Rp10rb, minat chat admin ya').isPromo, true);
});

test('salesGuard allows news/sharing that only mentions a price', () => {
  assert.equal(detectSalesPromo('Harga BBM naik, harga pertalite Rp10.000 per liter mulai bulan depan').isPromo, false);
  assert.equal(detectSalesPromo('Ada diskon 50% untuk kursus coding, cek website resminya').isPromo, false);
});

test('salesGuard allows sharing/tutorial mentioning jual and harga without CTA', () => {
  assert.equal(detectSalesPromo('Tutorial cara jual token di exchange, cek harga realtime dulu sebelum transaksi').isPromo, false);
});

test('extracts caption from image forward and ignores quoted content', () => {
  const message = {
    imageMessage: {
      caption: 'Harga token Rp15.000 minat chat admin',
      contextInfo: {
        quotedMessage: { conversation: 'QUOTEDMARKER harga promo shout' },
        forwardedNewsletterMessageInfo: { newsletterJid: '123@newsletter', newsletterName: 'Saluran Tech' }
      }
    }
  };
  const text = extractMessageText(message);
  assert.ok(text.includes('Harga token Rp15.000 minat chat admin'));
  assert.ok(text.includes('Saluran Tech'));
  assert.equal(text.includes('QUOTEDMARKER'), false);
  assert.equal(detectSalesPromo(text).isPromo, true);
});
