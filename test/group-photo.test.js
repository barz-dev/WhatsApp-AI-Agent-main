const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TMP_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'group-photo-test-'));
process.env.WA_GROUP_PHOTO_DIR = path.join(TMP_DIR, 'photos');

const api = require('../lib/group_control_api');

const GROUP = '120363000000000000@g.us';
const BOT_ID = '18733632118@s.whatsapp.net';

function png(tag) {
    const head = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
    return Buffer.concat([head, Buffer.from(String(tag))]);
}

const FILE_A = path.join(TMP_DIR, 'a.png');
const FILE_B = path.join(TMP_DIR, 'b.png');
fs.writeFileSync(FILE_A, png('foto-lama'));
fs.writeFileSync(FILE_B, png('foto-baru'));

function makeSock({ admin = 'admin', current = null, participants } = {}) {
    const state = { current, update: 0, remove: 0 };
    const sock = {
        user: { id: BOT_ID },
        groupMetadata: async () => ({
            id: GROUP,
            subject: 'Grup Tes',
            participants: participants || [{ id: BOT_ID, admin }]
        }),
        profilePictureUrl: async () => state.current,
        updateProfilePicture: async (_jid, buf) => {
            state.update += 1;
            state.lastBuffer = buf;
            state.current = FILE_B;
        },
        removeProfilePicture: async () => {
            state.remove += 1;
            state.current = null;
        }
    };
    return { sock, state };
}

test('photo get: grup tanpa foto -> hasPhoto false, tanpa download', async () => {
    const { sock } = makeSock({ current: null });
    const res = await api.groupPhotoGet(sock, GROUP);
    assert.equal(res.success, true);
    assert.equal(res.hasPhoto, false);
    assert.equal(res.chat, GROUP);
    assert.equal(res.file_path, undefined);
});

test('photo get: url ada + download -> file lokal tersimpan', async () => {
    const { sock } = makeSock({ current: FILE_A });
    const res = await api.groupPhotoGet(sock, GROUP, { download: true });
    assert.equal(res.hasPhoto, true);
    assert.equal(res.mime, 'image/png');
    assert.equal(res.bytes, fs.statSync(FILE_A).size);
    assert.ok(res.file_path && fs.existsSync(res.file_path));
    assert.equal(fs.readFileSync(res.file_path).equals(fs.readFileSync(FILE_A)), true);
    fs.unlinkSync(res.file_path);
});

test('photo get: download=false tidak menulis file', async () => {
    const { sock } = makeSock({ current: FILE_A });
    const res = await api.groupPhotoGet(sock, GROUP, { download: false });
    assert.equal(res.hasPhoto, true);
    assert.equal(res.file_path, undefined);
});

test('photo set: admin -> upload buffer, verified + changed', async () => {
    const { sock, state } = makeSock({ current: FILE_A });
    const res = await api.groupPhotoSet(sock, GROUP, { filePath: FILE_B });
    assert.equal(res.success, true);
    assert.equal(state.update, 1);
    assert.equal(Buffer.isBuffer(state.lastBuffer), true);
    assert.equal(res.mime, 'image/png');
    assert.equal(res.hadPhotoBefore, true);
    assert.equal(res.changed, true);
    assert.equal(res.verified, true);
});

test('photo set: bukan admin ditolak BOT_NOT_ADMIN', async () => {
    const { sock } = makeSock({ admin: null, current: null });
    await assert.rejects(
        () => api.groupPhotoSet(sock, GROUP, { filePath: FILE_B }),
        err => err.code === 'BOT_NOT_ADMIN'
    );
});

test('photo set: file bukan gambar ditolak NOT_AN_IMAGE', async () => {
    const bad = path.join(TMP_DIR, 'not-image.png');
    fs.writeFileSync(bad, 'bukan gambar sama sekali');
    const { sock, state } = makeSock({ current: null });
    await assert.rejects(
        () => api.groupPhotoSet(sock, GROUP, { filePath: bad }),
        err => err.code === 'NOT_AN_IMAGE'
    );
    assert.equal(state.update, 0);
});

test('photo set: tanpa sumber ditolak NO_PHOTO_SOURCE', async () => {
    const { sock } = makeSock({ current: null });
    await assert.rejects(
        () => api.groupPhotoSet(sock, GROUP, {}),
        err => err.code === 'NO_PHOTO_SOURCE'
    );
});

test('photo remove: butuh confirm=true', async () => {
    const { sock, state } = makeSock({ current: FILE_A });
    await assert.rejects(
        () => api.groupPhotoRemove(sock, GROUP, false),
        err => err.code === 'NEED_CONFIRM'
    );
    assert.equal(state.remove, 0);
});

test('photo remove: confirm=true -> removeProfilePicture dipanggil', async () => {
    const { sock, state } = makeSock({ current: FILE_A });
    const res = await api.groupPhotoRemove(sock, GROUP, true);
    assert.equal(state.remove, 1);
    assert.equal(res.success, true);
    assert.equal(res.hadPhoto, true);
    assert.equal(res.removed, true);
});

test('detectPhotoType: jpeg/png/webp/gif dikenali, teks ditolak', () => {
    const { detectPhotoType } = api._internal;
    assert.equal(detectPhotoType(Buffer.from('ffd8ffe000104a464946', 'hex')).mime, 'image/jpeg');
    assert.equal(detectPhotoType(png('x')).mime, 'image/png');
    assert.equal(detectPhotoType(Buffer.from('524946460000000057454250', 'hex')).mime, 'image/webp');
    assert.equal(detectPhotoType(Buffer.from('GIF89a', 'latin1')).mime, 'image/gif');
    assert.equal(detectPhotoType(Buffer.from('hello world')), null);
});
