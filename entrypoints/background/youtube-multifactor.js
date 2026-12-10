import { creatorKey, publicationTime, validYouTubeId } from '../../utils/youtube-multifactor.js';

// Resolve only Bilibili video IDs and web/share links pasted by the user.
export async function resolveBiliSource(input, detailsByAid, fetchLink = fetch) {
    const text = String(input || '').trim();
    let token = text.match(/^(BV[A-Za-z0-9]{10}|av\d+)(?=[?#\s]|$)/i)?.[1];
    let pageText;
    if (token) {
        pageText = text.match(/[?&]p=([^&#\s]*)/)?.[1];
    } else {
        const link = text.match(/https?:\/\/[^\s<>"【】]+/i)?.[0];
        if (!link) throw new Error('请输入 B 站视频链接或 BV 号');
        let url = new URL(link);
        if (url.hostname === 'b23.tv' && !url.username && !url.password && !url.port) {
            url.protocol = 'https:';
            const response = await fetchLink(url, {
                credentials: 'omit',
                referrerPolicy: 'no-referrer',
                signal: AbortSignal.timeout(6000)
            });
            await response.body?.cancel();
            url = new URL(response.url);
        }
        if (
            url.username ||
            url.password ||
            url.port ||
            !['http:', 'https:'].includes(url.protocol) ||
            !(url.hostname === 'bilibili.com' || url.hostname.endsWith('.bilibili.com'))
        )
            throw new Error('请输入 B 站视频链接');
        token = url.pathname.match(/^\/video\/(BV[A-Za-z0-9]{10}|av\d+)(?:\/|$)/i)?.[1];
        pageText = url.searchParams.get('p');
    }
    if (!token) throw new Error('链接中没有有效的视频号');
    const page = pageText == null ? undefined : Number(pageText);
    if (page !== undefined && (!/^\d+$/.test(pageText) || !Number.isSafeInteger(page) || page < 1))
        throw new Error('分 P 编号无效');
    const bvid = /^av/i.test(token)
        ? (await detailsByAid(token.slice(2))).bvid
        : 'BV' + token.slice(2);
    if (!/^BV[A-Za-z0-9]{10}$/.test(bvid)) throw new Error('无效的 BV 号');
    return { bvid, page };
}

// Bilibili sorts this archive newest first. Find the YouTube release date
// without requesting every page of a long-running channel.
export async function creatorArchive(name, date, { simplify, findUsers, fetchPage }) {
    const wanted = creatorKey(name, simplify);
    const users = await findUsers(name);
    const owner = users.find(
        (user) => Number(user.mid) > 0 && creatorKey(user.uname, simplify) === wanted
    );
    if (!owner) return [];
    const ownedRows = (rows) =>
        rows.map((row) => (row.author ? row : { ...row, author: owner.uname }));
    const first = await fetchPage(owner.mid, 1);
    if (!date || !first.rows.length) return ownedRows(first.rows);
    const visited = new Map([[1, first.rows]]);
    const total = Math.max(1, Math.ceil(first.count / 30) || 1);
    async function rowsAt(page) {
        if (!visited.has(page)) visited.set(page, (await fetchPage(owner.mid, page)).rows);
        return visited.get(page);
    }
    let low = 1,
        high = total,
        page = 1;
    while (low <= high) {
        const rows = await rowsAt(page);
        const oldest = publicationTime(rows.at(-1)?.pubdate),
            newest = publicationTime(rows[0]?.pubdate);
        if (!oldest || !newest) break;
        if (date < oldest) low = page + 1;
        else if (date > newest) high = page - 1;
        else break;
        if (low <= high) page = Math.floor((low + high) / 2);
    }
    for (let near = Math.max(1, page - 1); near <= Math.min(total, page + 1); near++) {
        await rowsAt(near);
    }
    return ownedRows([...visited.values()].flat());
}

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
