import { validYouTubeId } from '../../utils/youtube-multifactor.js';

function playerResponse(html) {
    const marker = /\bytInitialPlayerResponse\s*=\s*(?=\{)/.exec(html);
    if (!marker) return null;
    const start = marker.index + marker[0].length;
    let depth = 0;
    let quoted = false;
    let escaped = false;
    for (let index = start; index < Math.min(html.length, start + 512_000); index++) {
        const char = html[index];
        if (quoted) {
            if (escaped) escaped = false;
            else if (char === '\\') escaped = true;
            else if (char === '"') quoted = false;
        } else if (char === '"') {
            quoted = true;
        } else if (char === '{') {
            depth++;
        } else if (char === '}' && --depth === 0) {
            try {
                return JSON.parse(html.slice(start, index + 1));
            } catch {
                return null;
            }
        }
    }
    return null;
}

export function readWatchMetadata(html, videoId) {
    const player = playerResponse(html);
    const details = player?.videoDetails;
    if (details?.videoId && details.videoId !== videoId) return {};
    const meta = player?.microformat?.playerMicroformatRenderer;
    const dateTag = html.match(
        /<meta\s+itemprop="(?:datePublished|uploadDate)"\s+content="([^"]+)"/i
    );
    return {
        title: details?.title || '',
        author: details?.author || meta?.ownerChannelName || '',
        duration: details?.lengthSeconds || meta?.lengthSeconds || 0,
        published: meta?.publishDate || meta?.uploadDate || dateTag?.[1] || ''
    };
}

export async function fetchWatchMetadata(videoId) {
    if (!validYouTubeId(videoId)) return {};
    try {
        const response = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
            credentials: 'omit',
            signal: AbortSignal.timeout?.(5500)
        });
        return response.ok ? readWatchMetadata(await response.text(), videoId) : {};
    } catch {
        return {};
    }
}

function bilibiliCoverUrl(pic) {
    try {
        const url = new URL(pic.startsWith('//') ? `https:${pic}` : pic);
        if (
            !url.hostname.endsWith('.hdslb.com') ||
            url.username ||
            url.password ||
            !['https:', 'http:'].includes(url.protocol)
        )
            return null;
        url.protocol = 'https:';
        return url.href;
    } catch {
        return null;
    }
}

async function fingerprint(url) {
    if (!url || typeof OffscreenCanvas !== 'function') return null;
    try {
        const response = await fetch(url, {
            credentials: 'omit',
            redirect: 'error',
            signal: AbortSignal.timeout?.(3500)
        });
        if (!response.ok) return null;
        const img = await response.blob();
        if (!img.size || img.size > 2_000_000) return null;
        const bitmap = await createImageBitmap(img);
        try {
            const canvas = new OffscreenCanvas(9, 9);
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (!ctx) return null;
            const width = Math.min(bitmap.width, (bitmap.height * 16) / 9);
            const height = Math.min(bitmap.height, (bitmap.width * 9) / 16);
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(
                bitmap,
                (bitmap.width - width) / 2,
                (bitmap.height - height) / 2,
                width,
                height,
                0,
                0,
                9,
                9
            );
            const rgba = ctx.getImageData(0, 0, 9, 9).data;
            const pixels = Array.from({ length: 81 }, (_, index) => {
                const offset = index * 4;
                return (rgba[offset] * 77 + rgba[offset + 1] * 150 + rgba[offset + 2] * 29) >> 8;
            });
            if (Math.max(...pixels) - Math.min(...pixels) < 30) return null;
            const bits = [];
            for (let row = 0; row < 8; row++) {
                for (let col = 0; col < 8; col++) {
                    const i = row * 9 + col;
                    bits.push(pixels[i] > pixels[i + 1], pixels[i] > pixels[i + 9]);
                }
            }
            return bits;
        } finally {
            bitmap.close();
        }
    } catch {
        return null;
    }
}

export async function compareWatchCovers(videoId, candidates) {
    if (!validYouTubeId(videoId) || !candidates.length) return new Map();
    const urls = candidates.map((candidate) => bilibiliCoverUrl(candidate.pic || ''));
    if (!urls.some(Boolean)) return new Map();
    const [youtube, ...bilibili] = await Promise.all([
        fingerprint(`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`),
        ...urls.map(fingerprint)
    ]);
    if (!youtube) return new Map();
    const result = new Map();
    bilibili.forEach((bits, index) => {
        if (!bits) return;
        const differences = bits.reduce(
            (count, bit, offset) => count + Number(bit !== youtube[offset]),
            0
        );
        result.set(candidates[index].bvid, 1 - differences / youtube.length);
    });
    return result;
}
