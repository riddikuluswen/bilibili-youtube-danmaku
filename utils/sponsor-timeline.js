// The BiliSponsorSkip-compatible endpoint serves a bucket, not a single video.
// Keep the full BV and the selected part's CID local. Never send watch URLs.
const servers = ['https://bsb.prts.cc', 'https://bsb.mugendaimewtype.com'];
const paddingMs = 2000;
const ms = (seconds) => Math.round(seconds * 1000);

export function canCheckSponsors(duration, youtubeDuration) {
    return (
        Number.isFinite(duration) &&
        Number.isFinite(youtubeDuration) &&
        youtubeDuration > 0 &&
        ms(duration) - ms(youtubeDuration) > paddingMs
    );
}

async function communitySegments(bvid, request) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(bvid));
    const prefix = new DataView(digest).getUint16(0).toString(16).padStart(4, '0');
    for (const server of servers) {
        try {
            const response = await request(`${server}/api/skipSegments/${prefix}`, {
                credentials: 'omit',
                referrerPolicy: 'no-referrer',
                redirect: 'error',
                signal: AbortSignal.timeout(2200)
            });
            if (response.status === 404) return [];
            if (!response.ok) continue;
            const bucket = await response.json();
            if (!Array.isArray(bucket)) continue;
            const video = bucket.find((entry) => entry?.videoID === bvid);
            if (!video) return [];
            if (Array.isArray(video.segments)) return video.segments;
        } catch {
            // Only retry transport, HTTP and malformed-response failures.
        }
    }
    return null;
}

function isSponsor(segment, cid, duration) {
    return (
        segment?.category === 'sponsor' &&
        segment.actionType === 'skip' &&
        (typeof segment.cid === 'string' || Number.isSafeInteger(segment.cid)) &&
        String(segment.cid) === String(cid) &&
        !segment.hidden &&
        !segment.shadowHidden &&
        (segment.votes === undefined || (Number.isFinite(segment.votes) && segment.votes > -2)) &&
        (segment.videoDuration === undefined ||
            segment.videoDuration === 0 ||
            (Number.isFinite(segment.videoDuration) &&
                Math.abs(segment.videoDuration - duration) <= 3))
    );
}

// Accept only a chapter whose whole label identifies an ad. A disclosure or a
// lone timestamp cannot locate the end. Descriptions are shared across parts.
function chapterRanges(description) {
    const timestamp = '(?:\\d{1,2}:)?\\d{1,3}:[0-5]\\d';
    const line = new RegExp(
        `^\\s*[【\\[]?(${timestamp})(?:\\s*[-–—~至]\\s*(${timestamp}))?[】\\]]?\\s*[-–—:：]?\\s*(.*?)\\s*$`
    );
    const sponsor =
        /^(?:广告|口播广告|广告口播|广告植入|广告时间|赞助环节|商业推广|sponsor(?: segment)?|ad break)$/i;
    const seconds = (value) => value.split(':').reduce((a, b) => a * 60 + Number(b), 0);
    const chapters = description
        .split(/\r?\n/)
        .map((text) => text.match(line))
        .filter(Boolean);
    return chapters.flatMap(([, start, end, label], i) => {
        const stop = end || chapters[i + 1]?.[1];
        return sponsor.test(label) && stop ? [[seconds(start), seconds(stop)]] : [];
    });
}

// All boundaries are integral milliseconds in the original Bilibili clock.
// Union the padded half-open intervals before computing any offsets.
function buildCuts(ranges, duration, youtubeDuration) {
    const cuts = [];
    const valid = ranges
        .filter(
            (pair) =>
                Array.isArray(pair) &&
                pair.length === 2 &&
                pair.every(Number.isFinite) &&
                pair[0] >= 0 &&
                ms(pair[1]) > ms(pair[0]) &&
                pair[1] <= duration + 1
        )
        .sort((a, b) => a[0] - b[0]);
    for (const [start, end] of valid) {
        const startMs = ms(start);
        const endMs = Math.min(ms(end) + paddingMs, ms(duration));
        if (startMs >= endMs) continue;
        const last = cuts.at(-1);
        if (last && startMs <= last.endMs) last.endMs = Math.max(last.endMs, endMs);
        else cuts.push({ startMs, endMs });
    }
    const removed = cuts.reduce((sum, cut) => sum + cut.endMs - cut.startMs, 0);
    const gap = ms(duration) - ms(youtubeDuration);
    // Both versions may contain the same promotion. Only use a correction
    // that brings their lengths closer, and never erase the entire video.
    return removed < ms(duration) && Math.abs(gap - removed) < gap ? cuts : [];
}

export async function findSponsorCuts(
    { bvid, cid, duration, youtubeDuration, description = '' },
    request = fetch
) {
    if (
        !canCheckSponsors(duration, youtubeDuration) ||
        !/^BV[0-9A-Za-z]{10}$/.test(bvid) ||
        !/^[1-9]\d*$/.test(String(cid))
    )
        return [];

    const segments = await communitySegments(bvid, request).catch(() => null);
    const ranges = (segments || [])
        .filter((segment) => isSponsor(segment, cid, duration))
        .map((segment) => segment.segment);
    const cuts = buildCuts(ranges, duration, youtubeDuration);
    if (cuts.length) return cuts;
    const chapters = buildCuts(chapterRanges(description), duration, youtubeDuration);
    // Distinguish a temporary outage from a successful lookup with no markers.
    return chapters.length || segments !== null ? chapters : null;
}

// Both lists are sorted. Work from original timestamps exactly once, so seeking
// backward, replaying or changing playback rate cannot reapply the correction.
export function syncDanmaku(comments, cuts) {
    if (!cuts?.length) return comments;
    const synced = [];
    let index = 0;
    let removed = 0;
    for (const comment of comments) {
        const time = ms(comment.time);
        while (index < cuts.length && time >= cuts[index].endMs) {
            const { startMs, endMs } = cuts[index++];
            removed += endMs - startMs;
        }
        if (index < cuts.length && time >= cuts[index].startMs) continue;
        synced.push(removed ? { ...comment, time: (time - removed) / 1000 } : comment);
    }
    return synced;
}
