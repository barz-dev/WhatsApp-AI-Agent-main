const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { downloadContentFromMessage } = require('llamabaileys');
const LocationHelper = require('./LocationHelper');

const TMP_DIR = path.join(__dirname, '../../tmp');
const VOICE_SCRIPT = path.join(__dirname, '../../lib/voice_transcribe.py');
const MAX_DOWNLOAD_BYTES = 15 * 1024 * 1024;
const MAX_INLINE_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_TEXT_PREVIEW_BYTES = 80 * 1024;

function ensureTmpDir() {
    if (!fs.existsSync(TMP_DIR)) {
        fs.mkdirSync(TMP_DIR, { recursive: true });
    }
}

function cleanupOldTempFiles() {
    try {
        if (!fs.existsSync(TMP_DIR)) return;
        const now = Date.now();
        for (const name of fs.readdirSync(TMP_DIR)) {
            if (!name.startsWith('llama_media_')) continue;
            const full = path.join(TMP_DIR, name);
            try {
                const st = fs.statSync(full);
                if (now - st.mtimeMs > 3600000) {
                    fs.unlinkSync(full);
                }
            } catch (_) {}
        }
    } catch (_) {}
}

function unwrapMessageContent(raw) {
    if (!raw || typeof raw !== 'object') return null;
    let cur = raw.message || raw.msg || raw;
    for (let i = 0; i < 4; i++) {
        if (!cur || typeof cur !== 'object') break;
        if (cur.ephemeralMessage?.message) cur = cur.ephemeralMessage.message;
        else if (cur.viewOnceMessage?.message) cur = cur.viewOnceMessage.message;
        else if (cur.viewOnceMessageV2?.message) cur = cur.viewOnceMessageV2.message;
        else if (cur.documentWithCaptionMessage?.message) cur = cur.documentWithCaptionMessage.message;
        else break;
    }
    return cur;
}

function detectMediaNode(rawMessage) {
    const content = unwrapMessageContent(rawMessage);
    if (!content || typeof content !== 'object') return null;

    if (content.imageMessage) {
        return {
            type: 'image',
            baileysType: 'image',
            node: content.imageMessage,
            mimetype: content.imageMessage.mimetype || 'image/jpeg',
            fileName: null
        };
    }

    if (content.audioMessage) {
        return {
            type: 'audio',
            baileysType: 'audio',
            node: content.audioMessage,
            mimetype: content.audioMessage.mimetype || 'audio/ogg',
            isPtt: Boolean(content.audioMessage.ptt),
            fileName: null
        };
    }

    if (content.documentMessage) {
        const mime = content.documentMessage.mimetype || 'application/octet-stream';
        const isImageDoc = mime.startsWith('image/');
        return {
            type: isImageDoc ? 'image' : 'document',
            baileysType: 'document',
            node: content.documentMessage,
            mimetype: mime,
            fileName: content.documentMessage.fileName || 'document'
        };
    }

    if (content.videoMessage) {
        return {
            type: 'video',
            baileysType: 'video',
            node: content.videoMessage,
            mimetype: content.videoMessage.mimetype || 'video/mp4',
            fileName: null
        };
    }

    if (content.stickerMessage) {
        return {
            type: 'sticker',
            baileysType: 'sticker',
            node: content.stickerMessage,
            mimetype: content.stickerMessage.mimetype || 'image/webp',
            fileName: null
        };
    }

    if (content.contactMessage) {
        return {
            type: 'contact',
            baileysType: 'contact',
            node: content.contactMessage,
            mimetype: 'text/vcard',
            fileName: content.contactMessage.displayName || 'contact.vcf'
        };
    }

    if (content.contactsArrayMessage) {
        return {
            type: 'contact',
            baileysType: 'contact',
            node: content.contactsArrayMessage,
            mimetype: 'text/vcard',
            fileName: 'contacts.vcf'
        };
    }

    const pollNode = content.pollCreationMessage || content.pollCreationMessageV2 || content.pollCreationMessageV3;
    if (pollNode) {
        return {
            type: 'poll',
            baileysType: 'poll',
            node: pollNode,
            mimetype: 'text/plain',
            fileName: 'poll.txt'
        };
    }

    // Support direct m.msg when unwrapped by smsg
    const mtype = rawMessage?.mtype || '';
    if (mtype === 'imageMessage' && rawMessage?.msg) {
        return {
            type: 'image',
            baileysType: 'image',
            node: rawMessage.msg,
            mimetype: rawMessage.msg.mimetype || 'image/jpeg',
            fileName: null
        };
    }
    if (mtype === 'audioMessage' && rawMessage?.msg) {
        return {
            type: 'audio',
            baileysType: 'audio',
            node: rawMessage.msg,
            mimetype: rawMessage.msg.mimetype || 'audio/ogg',
            isPtt: Boolean(rawMessage.msg.ptt),
            fileName: null
        };
    }
    if (mtype === 'videoMessage' && rawMessage?.msg) {
        return {
            type: 'video',
            baileysType: 'video',
            node: rawMessage.msg,
            mimetype: rawMessage.msg.mimetype || 'video/mp4',
            fileName: null
        };
    }
    if (mtype === 'stickerMessage' && rawMessage?.msg) {
        return {
            type: 'sticker',
            baileysType: 'sticker',
            node: rawMessage.msg,
            mimetype: rawMessage.msg.mimetype || 'image/webp',
            fileName: null
        };
    }
    if (mtype === 'documentMessage' && rawMessage?.msg) {
        const mime = rawMessage.msg.mimetype || 'application/octet-stream';
        return {
            type: mime.startsWith('image/') ? 'image' : 'document',
            baileysType: 'document',
            node: rawMessage.msg,
            mimetype: mime,
            fileName: rawMessage.msg.fileName || 'document'
        };
    }

    return null;
}

function hasAnyMedia(m) {
    if (!m) return false;
    const quotedRaw = m.quoted
        || m.msg?.contextInfo?.quotedMessage
        || m.message?.extendedTextMessage?.contextInfo?.quotedMessage
        || m.message?.contextInfo?.quotedMessage;
    return Boolean(detectMediaNode(m) || detectMediaNode(quotedRaw));
}

function hasAnyLocation(m) {
    if (!m) return false;
    const quotedRaw = m.quoted
        || m.msg?.contextInfo?.quotedMessage
        || m.message?.extendedTextMessage?.contextInfo?.quotedMessage
        || m.message?.contextInfo?.quotedMessage;
    return Boolean(LocationHelper.locationFromMessage(m) || LocationHelper.locationFromMessage(quotedRaw));
}

function detectLocation(raw) {
    return LocationHelper.locationFromMessage(raw);
}

function guessExtension(mediaInfo) {
    if (mediaInfo.fileName && path.extname(mediaInfo.fileName)) {
        return path.extname(mediaInfo.fileName).replace(/[^a-zA-Z0-9.]/g, '').slice(0, 12);
    }
    const mime = String(mediaInfo.mimetype || '').toLowerCase();
    if (mediaInfo.type === 'video') return '.mp4';
    if (mediaInfo.type === 'sticker') return '.webp';
    if (mime.includes('png')) return '.png';
    if (mime.includes('webp')) return '.webp';
    if (mime.includes('gif')) return '.gif';
    if (mime.includes('jpeg') || mime.includes('jpg')) return '.jpg';
    if (mime.includes('pdf')) return '.pdf';
    if (mime.includes('ogg') || mime.includes('opus')) return '.ogg';
    if (mime.includes('mpeg') || mime.includes('mp3')) return '.mp3';
    if (mime.includes('mp4') || mime.includes('m4a')) return '.m4a';
    if (mime.includes('wav')) return '.wav';
    if (mime.includes('json')) return '.json';
    if (mime.includes('csv')) return '.csv';
    if (mime.includes('text/plain')) return '.txt';
    if (mediaInfo.type === 'image') return '.jpg';
    if (mediaInfo.type === 'audio') return '.ogg';
    return '.bin';
}

function isPlainTextDocument(mimetype, fileName) {
    const mime = String(mimetype || '').toLowerCase();
    const ext = path.extname(String(fileName || '')).toLowerCase();
    if (mime.startsWith('text/') || mime.includes('json') || mime.includes('xml') || mime.includes('javascript')) {
        return true;
    }
    return ['.txt', '.md', '.json', '.csv', '.js', '.ts', '.py', '.sh', '.yaml', '.yml', '.html', '.css', '.log', '.sql'].includes(ext);
}

async function downloadMediaToBuffer(mediaInfo) {
    const fileLength = Number(mediaInfo.node?.fileLength || 0);
    if (fileLength > MAX_DOWNLOAD_BYTES) {
        return { error: `Ukuran media terlalu besar (${Math.round(fileLength / 1024 / 1024)} MB > batas 15 MB).` };
    }

    const stream = await downloadContentFromMessage(mediaInfo.node, mediaInfo.baileysType);
    const chunks = [];
    let total = 0;
    for await (const chunk of stream) {
        total += chunk.length;
        if (total > MAX_DOWNLOAD_BYTES) {
            return { error: 'Ukuran media melebihi batas 15 MB.' };
        }
        chunks.push(chunk);
    }
    return { buffer: Buffer.concat(chunks) };
}

function transcribeAudioFile(filePath) {
    return new Promise((resolve) => {
        if (!fs.existsSync(VOICE_SCRIPT)) {
            return resolve({ success: false, error: 'voice_transcribe.py tidak ditemukan' });
        }
        const candidates = [
            process.env.LLAMA_PYTHON,
            '/barz/.llamalys-opencode/venv-stt/bin/python',
            '/root/venv-bot/bin/python',
            '/barz/venv-bot/bin/python',
            'python3'
        ].filter(Boolean);
        const pythonBin = candidates.find((p) => p === 'python3' || fs.existsSync(p)) || 'python3';
        const sttEnv = {
            ...process.env,
            WA_STT_MODEL_DIR: process.env.WA_STT_MODEL_DIR || '/barz/wa-agent/models/whisper',
            HF_HUB_DISABLE_XET: '1'
        };

        execFile(pythonBin, [VOICE_SCRIPT, '--input', filePath], { timeout: 180000, env: sttEnv }, (err, stdout) => {
            if (err && !stdout) {
                return resolve({ success: false, error: err.message });
            }
            try {
                const parsed = JSON.parse(String(stdout || '').trim());
                return resolve(parsed);
            } catch (_) {
                return resolve({ success: false, error: 'Gagal memparsing hasil transkripsi audio' });
            }
        });
    });
}

async function processMediaItem(mediaInfo, sourceLabel) {
    if (!mediaInfo || !mediaInfo.node) return null;

    try {
        ensureTmpDir();

        // Tipe tanpa unduhan media: kontak & poll
        if (mediaInfo.type === 'contact' || mediaInfo.type === 'poll') {
            const item = {
                source: sourceLabel,
                type: mediaInfo.type,
                mimetype: mediaInfo.mimetype,
                fileName: mediaInfo.fileName
            };
            if (mediaInfo.type === 'contact') {
                const arr = mediaInfo.node?.contacts || [mediaInfo.node];
                item.textPreview = arr
                    .map(c => `${c?.displayName || ''}\n${c?.vcard || ''}`.trim())
                    .join('\n---\n').slice(0, 4000);
            } else {
                const opts = (mediaInfo.node?.options || []).map(o => o?.optionName).filter(Boolean);
                item.textPreview = `Poll: ${mediaInfo.node?.name || ''}${opts.length ? '\n- ' + opts.join('\n- ') : ''}`;
            }
            return item;
        }

        const dl = await downloadMediaToBuffer(mediaInfo);
        if (dl.error) {
            return {
                source: sourceLabel,
                type: mediaInfo.type,
                mimetype: mediaInfo.mimetype,
                fileName: mediaInfo.fileName,
                error: dl.error
            };
        }

        const ext = guessExtension(mediaInfo);
        const safeName = `llama_media_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`;
        const localPath = path.join(TMP_DIR, safeName);
        fs.writeFileSync(localPath, dl.buffer);

        const item = {
            source: sourceLabel,
            type: mediaInfo.type,
            mimetype: mediaInfo.mimetype,
            fileName: mediaInfo.fileName || safeName,
            localPath,
            sizeBytes: dl.buffer.length
        };

        if ((mediaInfo.type === 'image' || mediaInfo.type === 'sticker') && dl.buffer.length <= MAX_INLINE_IMAGE_BYTES) {
            const cleanMime = String(mediaInfo.mimetype || 'image/jpeg').split(';')[0].trim();
            item.dataUrl = `data:${cleanMime};base64,${dl.buffer.toString('base64')}`;
        } else if (mediaInfo.type === 'audio') {
            const stt = await transcribeAudioFile(localPath);
            if (stt?.success && stt.text) {
                item.transcript = stt.text;
                item.durationSeconds = stt.duration_seconds;
            } else if (stt?.error) {
                item.transcriptError = stt.error;
            }
        } else if (mediaInfo.type === 'document' && isPlainTextDocument(mediaInfo.mimetype, mediaInfo.fileName) && dl.buffer.length <= MAX_TEXT_PREVIEW_BYTES) {
            item.textPreview = dl.buffer.toString('utf8');
        }

        return item;
    } catch (err) {
        return {
            source: sourceLabel,
            type: mediaInfo.type,
            mimetype: mediaInfo.mimetype,
            fileName: mediaInfo.fileName,
            error: err.message
        };
    }
}

async function extractFromContext(context) {
    cleanupOldTempFiles();
    const { m, extraMediaMessages } = context;
    if (!m) return [];

    const items = [];
    const seenIds = new Set();
    const candidates = [m, ...(Array.isArray(extraMediaMessages) ? extraMediaMessages : [])];

    for (const msg of candidates) {
        if (!msg) continue;
        const msgId = msg.key?.id || msg.id;
        if (msgId && seenIds.has(msgId)) continue;
        if (msgId) seenIds.add(msgId);

        const directMedia = detectMediaNode(msg);
        if (directMedia) {
            const processed = await processMediaItem(directMedia, 'pesan');
            if (processed) items.push(processed);
        }

        const directLocation = detectLocation(msg);
        if (directLocation) {
            items.push({ source: 'pesan', type: 'location', ...directLocation });
        }
    }

    const quotedRaw = m.quoted || m.msg?.contextInfo?.quotedMessage || m.message?.extendedTextMessage?.contextInfo?.quotedMessage;
    const quotedMedia = detectMediaNode(quotedRaw);
    if (quotedMedia) {
        const processed = await processMediaItem(quotedMedia, 'reply');
        if (processed) items.push(processed);
    }

    const quotedLocation = detectLocation(quotedRaw);
    if (quotedLocation) {
        items.push({ source: 'reply', type: 'location', ...quotedLocation });
    }

    return items;
}

module.exports = {
    detectMediaNode,
    detectLocation,
    hasAnyMedia,
    hasAnyLocation,
    extractFromContext
};
