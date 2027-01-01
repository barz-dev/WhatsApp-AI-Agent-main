const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'carousel-test-'));
process.env.WA_GROUP_PHOTO_DIR = path.join(TMP, 'photos');

const api = require('../lib/group_control_api');

const GROUP = '120363000000000000@g.us';
const BOT = '18733632118@s.whatsapp.net';

function png(tag) {
    return Buffer.concat([
        Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'),
        Buffer.from(String(tag))
    ]);
}

const IMG1 = path.join(TMP, '1.png');
const IMG2 = path.join(TMP, '2.png');
fs.writeFileSync(IMG1, png('satu'));
fs.writeFileSync(IMG2, png('dua'));

function makeSock({ failCarousel = false } = {}) {
    const calls = [];
    let carouselAttempts = 0;
    const sock = {
        user: { id: BOT },
        sendMessage: async (jid, payload) => {
            calls.push({ jid, payload });
            if (Array.isArray(payload.cards)) {
                carouselAttempts += 1;
                if (failCarousel) throw new Error('carousel not supported');
                return { key: { id: 'CAROUSEL1', remoteJid: jid } };
            }
            return { key: { id: `IMG${calls.length}`, remoteJid: jid } };
        }
    };
    return { sock, calls, attempts: () => carouselAttempts };
}

test('kirim carousel 2 gambar dengan caption', async () => {
    const { sock, calls } = makeSock();
    const res = await api.sendCarousel(sock, GROUP, {
        text: 'Pilihan gambar',
        footer: 'MiMo Agent',
        cards: [
            { filePath: IMG1, caption: 'Gambar satu' },
            { filePath: IMG2, caption: 'Gambar dua', footer: 'Promo' }
        ]
    });
    assert.equal(res.success, true);
    assert.equal(res.mode, 'carousel');
    assert.equal(res.cards, 2);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].payload.text, 'Pilihan gambar');
    assert.equal(calls[0].payload.footer, 'MiMo Agent');
    assert.equal(calls[0].payload.cards.length, 2);
    assert.ok(Buffer.isBuffer(calls[0].payload.cards[0].image));
    assert.equal(calls[0].payload.cards[0].caption, 'Gambar satu');
    assert.equal(calls[0].payload.cards[1].footer, 'Promo');
});

test('tanpa cards -> NO_CARDS', async () => {
    const { sock } = makeSock();
    await assert.rejects(
        () => api.sendCarousel(sock, GROUP, { text: 'x' }),
        err => err.code === 'NO_CARDS'
    );
});

test('lebih dari 10 kartu -> TOO_MANY_CARDS', async () => {
    const { sock } = makeSock();
    const cards = Array.from({ length: 11 }, () => ({ filePath: IMG1 }));
    await assert.rejects(
        () => api.sendCarousel(sock, GROUP, { cards }),
        err => err.code === 'TOO_MANY_CARDS'
    );
});

test('kartu tanpa sumber gambar -> NO_PHOTO_SOURCE', async () => {
    const { sock } = makeSock();
    await assert.rejects(
        () => api.sendCarousel(sock, GROUP, { cards: [{ caption: 'kosong' }] }),
        err => err.code === 'NO_PHOTO_SOURCE'
    );
});

test('file bukan gambar -> NOT_AN_IMAGE', async () => {
    const bad = path.join(TMP, 'teks.png');
    fs.writeFileSync(bad, 'bukan gambar');
    const { sock } = makeSock();
    await assert.rejects(
        () => api.sendCarousel(sock, GROUP, { cards: [{ filePath: bad }] }),
        err => err.code === 'NOT_AN_IMAGE'
    );
});

test('carousel ditolak -> fallback kirim gambar terpisah', async () => {
    const { sock, calls } = makeSock({ failCarousel: true });
    const res = await api.sendCarousel(sock, GROUP, {
        text: 'fallback',
        cards: [
            { filePath: IMG1, caption: 'satu' },
            { filePath: IMG2, caption: 'dua' }
        ]
    });
    assert.equal(res.success, true);
    assert.equal(res.mode, 'fallback');
    assert.equal(res.cards, 2);
    assert.equal(res.sent.length, 2);
    assert.equal(calls.length, 3); // 1 carousel + 2 gambar
    assert.ok(Buffer.isBuffer(calls[1].payload.image));
    assert.equal(calls[1].payload.caption, 'satu');
    assert.equal(calls[2].payload.caption, 'dua');
});
