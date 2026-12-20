const test = require('node:test');
const assert = require('node:assert');

const LocationHelper = require('../llama-agent/utils/LocationHelper');
const MediaInputHelper = require('../llama-agent/utils/MediaInputHelper');
const PromptContextHelper = require('../llama-agent/utils/PromptContextHelper');
const api = require('../lib/group_control_api');
const Cache = require('../lib/message_cache');

const CHAT = '120363000000000000@g.us';
const LAT = -6.2088;
const LNG = 106.8456;

function locationNode(extra = {}) {
    return {
        degreesLatitude: LAT,
        degreesLongitude: LNG,
        name: 'Monas',
        address: 'Gambir, Jakarta Pusat',
        url: 'https://maps.google.com/?q=-6.2088,106.8456',
        accuracyInMeters: 12,
        ...extra
    };
}

test('locationFromMessage: locationMessage dasar', () => {
    const loc = LocationHelper.locationFromMessage({ message: { locationMessage: locationNode() } });
    assert.equal(loc.latitude, LAT);
    assert.equal(loc.longitude, LNG);
    assert.equal(loc.name, 'Monas');
    assert.equal(loc.address, 'Gambir, Jakarta Pusat');
    assert.equal(loc.accuracyMeters, 12);
    assert.equal(loc.isLive, false);
    assert.match(loc.mapsUrl, /maps\.google\.com/);
});

test('locationFromMessage: liveLocationMessage -> isLive true + caption', () => {
    const loc = LocationHelper.locationFromMessage({
        liveLocationMessage: { degreesLatitude: LAT, degreesLongitude: LNG, caption: 'lagi jalan', accuracyInMeters: 30 }
    });
    assert.equal(loc.isLive, true);
    assert.equal(loc.caption, 'lagi jalan');
});

test('locationFromMessage: lokasi yang di-quote ikut terbaca', () => {
    const loc = LocationHelper.locationFromMessage({
        message: {
            extendedTextMessage: {
                text: 'ini dimana?',
                contextInfo: { quotedMessage: { locationMessage: locationNode({ name: 'Kantor' }) } }
            }
        }
    });
    assert.equal(loc.name, 'Kantor');
    assert.equal(loc.latitude, LAT);
});

test('locationFromMessage: objek smsg (mtype + msg)', () => {
    const loc = LocationHelper.locationFromMessage({ mtype: 'locationMessage', msg: locationNode({ name: 'Stasiun' }) });
    assert.equal(loc.name, 'Stasiun');
});

test('locationFromRecord: record cache media location', () => {
    const loc = LocationHelper.locationFromRecord({
        media: { kind: 'location', latitude: LAT, longitude: LNG, name: 'Monas', address: 'Jakarta' }
    });
    assert.equal(loc.latitude, LAT);
    assert.equal(loc.name, 'Monas');
});

test('extractFromContext: shareloc jadi item type location', async () => {
    const items = await MediaInputHelper.extractFromContext({
        m: { key: { id: 'LOC1' }, chat: CHAT, mtype: 'locationMessage', msg: locationNode() }
    });
    assert.equal(items.length, 1);
    assert.equal(items[0].type, 'location');
    assert.equal(items[0].latitude, LAT);
});

test('hasAnyLocation: true untuk shareloc, false untuk teks biasa', () => {
    assert.equal(MediaInputHelper.hasAnyLocation({ mtype: 'locationMessage', msg: locationNode() }), true);
    assert.equal(MediaInputHelper.hasAnyLocation({ mtype: 'conversation', msg: { text: 'halo' } }), false);
});

test('buildEnrichedPrompt: shareloc masuk sebagai [Lokasi Dibagikan]', async () => {
    const prompt = await PromptContextHelper.buildEnrichedPrompt({
        m: {
            key: { id: 'LOC2' },
            chat: CHAT,
            mtype: 'locationMessage',
            msg: locationNode(),
            pushName: 'Budi'
        },
        body: '',
        botNumber: '6285141269376',
        sock: null
    }, 'OWNER');
    assert.ok(prompt);
    assert.match(prompt.fullPrompt, /\[Lokasi Dibagikan\]/);
    assert.match(prompt.fullPrompt, /-6\.2088, 106\.8456/);
    assert.match(prompt.fullPrompt, /maps\.google\.com/);
    assert.match(prompt.fullPrompt, /Monas/);
});

test('locationGet: ambil lokasi terbaru dari cache', async () => {
    Cache.put({
        id: 'LOC3',
        chat: CHAT,
        sender: '628111222333@s.whatsapp.net',
        fromMe: false,
        type: 'locationMessage',
        ts: Date.now(),
        media: { kind: 'location', latitude: LAT, longitude: LNG, name: 'Monas', address: 'Jakarta' }
    });
    const res = await api.locationGet(null, CHAT, {});
    assert.equal(res.success, true);
    assert.equal(res.latitude, LAT);
    assert.equal(res.longitude, LNG);
    assert.equal(res.mapsUrl.includes('maps.google.com'), true);
});

test('locationGet: id tertentu dan id tidak ada -> NOT_FOUND', async () => {
    Cache.put({
        id: 'LOC4',
        chat: CHAT,
        sender: '628111222333@s.whatsapp.net',
        fromMe: false,
        type: 'locationMessage',
        ts: Date.now(),
        media: { kind: 'location', latitude: LAT, longitude: LNG, name: 'Stasiun' }
    });
    const res = await api.locationGet(null, CHAT, { id: 'LOC4' });
    assert.equal(res.name, 'Stasiun');
    await assert.rejects(
        () => api.locationGet(null, '120363999999999999@g.us', {}),
        err => err.code === 'NOT_FOUND'
    );
});

test('reverseGeocodeLocation: koordinat invalid ditolak tanpa network', async () => {
    const res = await api._internal.reverseGeocodeLocation('abc', 'def');
    assert.equal(res.success, false);
});
