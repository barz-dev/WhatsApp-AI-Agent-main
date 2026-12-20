const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.WA_SESSION_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'identity-test-'));

const Identity = require('../lib/identity');

const OWNER_PN = '6285199430173';
const OWNER_LID = '126002160222444';
const BOT_PN = '6285141269376';
const BOT_LID = '205201407516769';

fs.writeFileSync(
    path.join(process.env.WA_SESSION_DIR, `lid-mapping-${OWNER_LID}_reverse.json`),
    JSON.stringify(OWNER_PN)
);

const sock = { user: { id: `${BOT_PN}:1@s.whatsapp.net`, lid: `${BOT_LID}:1@lid` } };
const ownerList = [OWNER_PN];

test('owner PN dikenali sebagai creator', () => {
    assert.equal(Identity.isCreatorSender({ sender: `${OWNER_PN}@s.whatsapp.net`, sock, ownerList }), true);
});

test('owner LID di-resolve ke PN dan dikenali sebagai creator', () => {
    assert.equal(Identity.isCreatorSender({ sender: `${OWNER_LID}@lid`, sock, ownerList }), true);
});

test('bot sendiri (PN dan LID) dikenali sebagai creator', () => {
    assert.equal(Identity.isCreatorSender({ sender: `${BOT_PN}@s.whatsapp.net`, sock, ownerList }), true);
    assert.equal(Identity.isCreatorSender({ sender: `${BOT_LID}@lid`, sock, ownerList }), true);
});

test('pengguna biasa tidak dianggap creator', () => {
    assert.equal(Identity.isCreatorSender({ sender: '628111222333@s.whatsapp.net', sock, ownerList }), false);
    assert.equal(Identity.isCreatorSender({ sender: '999888777666@lid', sock, ownerList }), false);
});

test('LID tanpa mapping tidak dianggap creator', () => {
    assert.equal(Identity.pnForLid('555000111222'), null);
    assert.equal(Identity.isCreatorSender({ sender: '555000111222@lid', sock, ownerList }), false);
});

test('format device suffix :1 tetap terbaca', () => {
    assert.equal(Identity.digits('6285199430173:1@s.whatsapp.net'), '6285199430173');
    assert.equal(Identity.isCreatorSender({ sender: `${OWNER_PN}:1@s.whatsapp.net`, sock, ownerList }), true);
});
