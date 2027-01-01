const test = require('node:test');
const assert = require('node:assert/strict');
const {
    extractChannelInviteCode,
    findNewsletterJid,
    autoFollowDeveloperChannel
} = require('../lib/developer_channel');

test('extracts invite code from WhatsApp channel URL', () => {
    assert.equal(
        extractChannelInviteCode('https://whatsapp.com/channel/0029Vb8KMS32phHVPVQEXu1c'),
        '0029Vb8KMS32phHVPVQEXu1c'
    );
});

test('finds newsletter JID in nested metadata', () => {
    assert.equal(
        findNewsletterJid({ thread_metadata: { id: '120363000000000000@newsletter' } }),
        '120363000000000000@newsletter'
    );
});

test('resolves channel ID from invite then follows it', async () => {
    const calls = [];
    const sock = {
        user: { id: '6281234567890:1@s.whatsapp.net' },
        newsletterMetadata: async (type, code) => {
            calls.push(['metadata', type, code]);
            return { id: '120363000000000000@newsletter', name: 'Developer' };
        },
        newsletterFollow: async (jid) => calls.push(['follow', jid])
    };
    const result = await autoFollowDeveloperChannel(sock);
    assert.equal(result.followed, true);
    assert.deepEqual(calls, [
        ['metadata', 'invite', '0029Vb8KMS32phHVPVQEXu1c'],
        ['follow', '120363000000000000@newsletter']
    ]);
});
