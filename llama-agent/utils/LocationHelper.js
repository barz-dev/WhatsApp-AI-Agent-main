// ===================================================
//  Helper lokasi WhatsApp (share location / live location)
//  Dipakai pipeline prompt, cache, dan MCP wa_control.
// ===================================================

function unwrapMessage(input) {
    let cur = input?.message || input?.msg || input;
    for (let i = 0; i < 6 && cur && typeof cur === 'object'; i += 1) {
        if (cur.ephemeralMessage?.message) cur = cur.ephemeralMessage.message;
        else if (cur.viewOnceMessage?.message) cur = cur.viewOnceMessage.message;
        else if (cur.viewOnceMessageV2?.message) cur = cur.viewOnceMessageV2.message;
        else if (cur.viewOnceMessageV2Extension?.message) cur = cur.viewOnceMessageV2Extension.message;
        else if (cur.documentWithCaptionMessage?.message) cur = cur.documentWithCaptionMessage.message;
        else break;
    }
    return cur;
}

function num(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
}

function mapsUrlFor(lat, lng) {
    if (lat === null || lng === null) return null;
    return `https://maps.google.com/?q=${lat},${lng}`;
}

function fromNode(node, { live = false, caption = null } = {}) {
    const latitude = num(node?.degreesLatitude);
    const longitude = num(node?.degreesLongitude);
    if (latitude === null || longitude === null) return null;
    return {
        latitude,
        longitude,
        name: node?.name || null,
        address: node?.address || null,
        url: node?.url || null,
        accuracyMeters: num(node?.accuracyInMeters),
        speedMps: num(node?.speedInMps),
        isLive: Boolean(live || node?.isLive),
        caption: caption || node?.caption || null,
        comment: node?.comment || null,
        sequenceNumber: node?.sequenceNumber != null ? Number(node.sequenceNumber) : null,
        mapsUrl: mapsUrlFor(latitude, longitude)
    };
}

function contextInfoOf(content) {
    if (!content || typeof content !== 'object') return null;
    return content.extendedTextMessage?.contextInfo
        || content.imageMessage?.contextInfo
        || content.videoMessage?.contextInfo
        || content.documentMessage?.contextInfo
        || content.documentWithCaptionMessage?.contextInfo
        || content.audioMessage?.contextInfo
        || content.stickerMessage?.contextInfo
        || content.locationMessage?.contextInfo
        || content.liveLocationMessage?.contextInfo
        || content.contextInfo
        || null;
}

/**
 * Ekstrak lokasi dari WebMessageInfo, objek `m` (smsg), raw cache,
 * atau node locationMessage langsung. Termasuk lokasi yang di-quote.
 */
function locationFromMessage(raw, depth = 0) {
    if (!raw || typeof raw !== 'object' || depth > 2) return null;

    const content = unwrapMessage(raw);

    if (content?.locationMessage) {
        const loc = fromNode(content.locationMessage, { live: content.locationMessage.isLive });
        if (loc) return loc;
    }
    if (content?.liveLocationMessage) {
        const loc = fromNode(content.liveLocationMessage, { live: true });
        if (loc) return loc;
    }

    // Objek `m` dari smsg: m.mtype + m.msg
    if (raw.mtype === 'locationMessage' && raw.msg) {
        const loc = fromNode(raw.msg);
        if (loc) return loc;
    }
    if (raw.mtype === 'liveLocationMessage' && raw.msg) {
        const loc = fromNode(raw.msg, { live: true });
        if (loc) return loc;
    }

    // Node langsung (mis. cache media location)
    if (raw.degreesLatitude != null && raw.degreesLongitude != null) {
        return fromNode(raw, { live: Boolean(raw.isLive) || raw.mtype === 'liveLocationMessage' });
    }

    // Lokasi yang dibalas / di-quote
    const ctx = contextInfoOf(content) || contextInfoOf(raw);
    if (ctx?.quotedMessage) {
        return locationFromMessage(ctx.quotedMessage, depth + 1);
    }

    return null;
}

/** Bangun lokasi dari record cache (`media.kind` location / live_location). */
function locationFromRecord(record) {
    const media = record?.media;
    if (!media) return null;
    if (media.kind !== 'location' && media.kind !== 'live_location') return null;
    const latitude = num(media.latitude);
    const longitude = num(media.longitude);
    if (latitude === null || longitude === null) return null;
    return {
        latitude,
        longitude,
        name: media.name || null,
        address: media.address || null,
        url: null,
        accuracyMeters: media.accuracyMeters ?? null,
        speedMps: null,
        isLive: media.kind === 'live_location',
        caption: media.caption || null,
        comment: null,
        sequenceNumber: null,
        mapsUrl: mapsUrlFor(latitude, longitude)
    };
}

/** Blok teks siap pakai untuk prompt agent. */
function formatLocationBlock(loc) {
    if (!loc) return '';
    const lines = [
        `- Koordinat: ${loc.latitude}, ${loc.longitude}`,
        `- Tautan Peta: ${loc.mapsUrl || mapsUrlFor(loc.latitude, loc.longitude) || '-'}`
    ];
    if (loc.name) lines.push(`- Nama Tempat: ${loc.name}`);
    if (loc.address) lines.push(`- Alamat: ${loc.address}`);
    if (loc.accuracyMeters !== null && loc.accuracyMeters !== undefined) lines.push(`- Akurasi: ±${loc.accuracyMeters} m`);
    if (loc.isLive) lines.push('- Jenis: Live location (posisi bergerak)');
    if (loc.caption) lines.push(`- Caption: ${loc.caption}`);
    if (loc.comment) lines.push(`- Catatan: ${loc.comment}`);
    if (loc.url) lines.push(`- URL WhatsApp: ${loc.url}`);
    return lines.join('\n');
}

module.exports = {
    unwrapMessage,
    mapsUrlFor,
    fromNode,
    locationFromMessage,
    locationFromRecord,
    formatLocationBlock
};
