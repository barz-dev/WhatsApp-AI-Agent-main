const test = require('node:test');
const assert = require('node:assert');
const SecretEdit = require('../llama-agent/streaming/SecretEdit');
const { decryptMessageEdit } = require('llamabaileys/lib/Utils/process-message.js');

test('secret edit encrypts and decrypts with the original message secret', () => {
    const secret = SecretEdit.randomSecret();
    const targetKey = { remoteJid: '120363000000000000@g.us', fromMe: true, id: 'TESTMSGID' };
    const self = '18733632118@s.whatsapp.net';
    const content = SecretEdit.buildEditContent({
        targetKey,
        secret,
        text: 'Halo edit terenkripsi',
        editorJid: self
    });
    const sec = content.secretEncryptedMessage;
    assert.equal(sec.secretEncType, 2);
    assert.equal(sec.encIv.length, 12);
    assert.ok(sec.encPayload.length > 0);

    const decoded = decryptMessageEdit(
        { encPayload: sec.encPayload, encIv: sec.encIv },
        {
            originalSenderJid: self,
            originalMsgId: targetKey.id,
            editEncKey: secret,
            editorJid: self
        }
    );
    assert.equal(decoded.protocolMessage.type, 14);
    assert.equal(decoded.protocolMessage.key.id, targetKey.id);
    assert.equal(decoded.protocolMessage.editedMessage.extendedTextMessage.text, 'Halo edit terenkripsi');
});

test('secret edit rejects missing secret/target', () => {
    assert.throws(() => SecretEdit.buildEditContent({
        targetKey: { id: 'x' },
        secret: null,
        text: 'x',
        editorJid: '18733632118@s.whatsapp.net'
    }));
});
