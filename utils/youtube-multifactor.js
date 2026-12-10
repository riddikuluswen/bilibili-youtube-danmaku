const DAY = 86_400_000;
export const CREATOR_WINDOW_DAYS = 30;
export const DEFAULT_TITLE_THRESHOLD = 86;
export const YOUTUBE_MULTIFACTOR_AUTO = 'youtube-multifactor-auto';
export const YOUTUBE_MULTIFACTOR_SEARCH = 'youtube-multifactor-search';
export const RESTORED_YOUTUBE_SOURCE = 'youtube-manual-restore';
export const manualSourceKey = (videoId) => 'youtube-manual-source:' + videoId;

export function savedUserChoice(videoId, data) {
    if (!validYouTubeId(videoId) || !/^BV[A-Za-z0-9]{10}$/.test(data?.bvid)) return null;
    const explicit =
        [
            'youtube-title-manual',
            'youtube-creator-manual',
            YOUTUBE_MULTIFACTOR_SEARCH,
            'manual-select'
        ].includes(data.matchSource) ||
        (data.matchSource === 'manual' && data.matchRatio === 1);
    if (!explicit) return null;
    const page = Number(data.page || data.bilibili_url?.match(/[?&]p=(\d+)/)?.[1]) || 1;
    return { bvid: data.bvid, page };
}

export function buildYouTubeMatchInfo(video, source = 'manual-select') {
    if (!video) return { source };
    const { bvid, title, author, pic, duration, page, referenceDuration, highlightRatio } = video;
    if (source === YOUTUBE_MULTIFACTOR_AUTO && video.remembered) source = RESTORED_YOUTUBE_SOURCE;
    return { source, bvid, title, author, pic, duration, page, referenceDuration, highlightRatio };
}

const COMMON_WORDS = new Set([
    '我们',
    '你们',
    '他们',
    '这些',
    '那些',
    '一个',
    '一下',
    '今天',
    '可能',
    '自己',
    '什么',
    '怎么',
    '视频',
    '系列',
    '官方',
    '完整',
    '一起',
    '大家',
    '拍下',
    '拍下了',
    '一年',
    '这次',
    '解析',
    '全新',
    '分享',
    '不到',
    '一口气',
    '看完',
    'the',
    'this',
    'video',
    'what',
    'why',
    'how',
    'part',
    'episode'
]);

const TITLE_ALIASES = [
    ['评测', '上手评测', '上手体验', '测评', '实测', '试用体验'],
    ['样片', '演示片', '示例影片', '实拍样片'],
    ['拆解', '拆机', '拆开看看'],
    ['入门教程', '零基础教程', '新手教程'],
    ['年度回顾', '年度复盘', '年度盘点'],
    ['幕后制作', '制作幕后', '拍摄花絮'],
    ['新品发布', '新品发布会']
];

const DISPLAY_TAG =
    /[【\[（(]\s*(?:4k(?:限免)?|8k|hdr(?:10\+?)?|2160p|1080p|60\s*fps|官方字幕|中字|双语字幕)\s*[】\]）)]/giu;
const segmenter =
    typeof Intl.Segmenter === 'function'
        ? new Intl.Segmenter('zh-Hans', { granularity: 'word' })
        : null;

export function validYouTubeId(value) {
    return typeof value === 'string' && /^[A-Za-z0-9_-]{11}$/.test(value);
}

function normalized(text, simplify) {
    return simplify(String(text || '').normalize('NFKC'))
        .normalize('NFD')
        .replace(/\p{M}/gu, '')
        .normalize('NFC')
        .toLowerCase();
}

export function titleQuery(title, simplify) {
    return normalized(title, simplify).replace(DISPLAY_TAG, ' ').replace(/\s+/g, ' ').trim();
}

export function creatorQuery(author, simplify) {
    const name = normalized(author, simplify)
        .replace(/[ .·_–-]*(官方频道|官方|official channel|official)$/iu, '')
        .trim();
    // Creators sometimes add a romanized brand to one platform's Chinese display name.
    return name.match(/^[a-z0-9 _.-]*([\p{Script=Han}]{3,})[a-z0-9 _.-]*$/u)?.[1] || name;
}

export function creatorKey(author, simplify) {
    return creatorQuery(author, simplify).replace(/[^\p{L}\p{N}]/gu, '');
}

function comparisonText(text) {
    return text.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 160);
}

function titleAnchor(title) {
    const stripped = title.replace(/[【\[（(][^】\]）)]*[】\]）)]/gu, ' ');
    let anchor = '';
    let previousHan = null;
    const words =
        segmenter?.segment(stripped) ||
        [...stripped.matchAll(/[\p{Script=Han}]|[a-z0-9]+/giu)].map((match) => ({
            segment: match[0],
            index: match.index,
            isWordLike: true
        }));
    for (const { segment, isWordLike, index } of words) {
        const singleHan =
            /^[\p{Script=Han}]$/u.test(segment) &&
            !/[我你他它在的了用吗是和或也被只这那]/u.test(segment);
        // ICU sometimes splits an informative compound, e.g. “样片”, into single characters.
        if (singleHan && previousHan?.nextIndex === index && anchor.length <= 2) {
            const pair = previousHan.segment + segment;
            if (!COMMON_WORDS.has(pair)) anchor = pair;
        }
        previousHan = singleHan ? { segment, nextIndex: index + segment.length } : null;
        if (!isWordLike || COMMON_WORDS.has(segment) || !/\p{L}/u.test(segment)) continue;
        const minimum = /\p{Script=Han}/u.test(segment) ? 2 : 4;
        if (segment.length >= minimum && segment.length >= anchor.length) anchor = segment;
    }
    return anchor;
}

function lcsSimilarity(a, b) {
    if (!a.length || !b.length) return 0;
    if (a === b) return 1;
    const row = new Uint16Array(b.length + 1);
    for (const char of a.split('')) {
        let diagonal = 0;
        for (let j = 1; j <= b.length; j++) {
            const previous = row[j];
            row[j] = char === b[j - 1] ? diagonal + 1 : Math.max(row[j], row[j - 1]);
            diagonal = previous;
        }
    }
    return (2 * row[b.length]) / (a.length + b.length);
}

function phraseSimilarity(a, b) {
    function fold(text) {
        for (const [canonical, ...aliases] of TITLE_ALIASES) {
            for (const alias of aliases) text = text.replaceAll(alias, canonical);
        }
        return comparisonText(text);
    }
    const first = fold(a);
    const second = fold(b);
    if (
        a.length < 5 ||
        b.length < 5 ||
        (first === comparisonText(a) && second === comparisonText(b))
    )
        return 0;
    const pairs = (text) =>
        new Set(
            Array.from({ length: Math.max(0, text.length - 1) }, (_, i) => text.slice(i, i + 2))
        );
    const left = pairs(first),
        right = pairs(second);
    let shared = 0;
    for (const pair of left) if (right.has(pair)) shared++;
    return left.size + right.size ? (2 * shared) / (left.size + right.size) : 0;
}

function numberedParts(title) {
    const numbers = [];
    for (const match of title.matchAll(
        /第\s*(\d+)\s*[集话期章]|(?:ep(?:isode)?|part|vol|s\d+e)[ .#_-]*(\d+)/giu
    )) {
        numbers.push(String(Number(match[1] || match[2])));
    }
    return numbers.join('|');
}

export function durationSeconds(value) {
    if (typeof value === 'string' && /^\d+(?::\d{1,2}){1,2}$/.test(value)) {
        return value.split(':').reduce((total, part) => total * 60 + Number(part), 0);
    }
    const duration = Number(value);
    return Number.isFinite(duration) && duration > 0 ? duration : 0;
}

export function durationMatches(reference, candidate, sponsored = false) {
    return (
        reference > 0 &&
        candidate > 0 &&
        Math.abs(candidate - reference) < reference / (sponsored ? 5 : 10)
    );
}

function manualTolerance(duration) {
    return Math.max(6, Math.min(25, duration * 0.04));
}

function daysApart(published, date) {
    const time = publicationTime(published);
    return time && date ? Math.abs(time - date) / DAY : Infinity;
}

export function disclosesSponsorship(description, simplify) {
    const disclosure =
        /(?:本期(?:视频|节目)?|本视频|本片)\s*(?:含有?|包含|内含)\s*(?:一段)?(?:商业推广|付费推广|口播广告|广告)|(?:本期(?:视频|节目)?|本视频|本片)\s*由.{1,40}?(?:赞助|冠名)|感谢.{1,30}?(?:对本期(?:视频|节目)?的赞助|赞助(?:了)?本期(?:视频|节目)?)|this (?:video|episode) (?:is|was) sponsored by\b|(?:^|\s|【)\d{1,2}:\d{2}(?::\d{2})?\s*[-–—:：】]?\s*(?:广告口播|口播广告|广告植入|赞助环节|sponsor segment\b|广告\s*$)/iu;
    const denial =
        /(?:无|没有|不含|不包含|未含|未接受|并非|不是|非商业|拒绝|取消).{0,16}(?:广告|赞助|推广|冠名)|(?:赞助|冠名)(?:无关|无效)|\bnot sponsored\b/iu;
    return normalized(description, simplify)
        .split(/[\r\n。！？；;]/u)
        .some((line) => disclosure.test(line) && !denial.test(line));
}

// The view endpoint reports total duration for a collection. The CID and
// duration used to play danmaku must come from the same individual part.
export function selectVideoPage(details, referenceDuration, { automatic = false, page, simplify }) {
    if (!details) return null;
    const pages = Array.isArray(details.pages) && details.pages.length ? details.pages : [details];
    const lengthOf = (part) =>
        durationSeconds(part?.duration ?? (pages.length === 1 ? details.duration : 0));
    const sponsored = automatic && disclosesSponsorship(details.desc, simplify);
    const fits = (part) => {
        const duration = lengthOf(part);
        return automatic
            ? durationMatches(referenceDuration, duration, sponsored)
            : duration > 0 &&
                  referenceDuration > 0 &&
                  Math.abs(referenceDuration - duration) <= manualTolerance(referenceDuration);
    };
    let part = pages[0];
    if (page != null) {
        if (!Number.isInteger(page) || page < 1 || page > pages.length) return null;
        part = pages[page - 1];
    } else if (pages.length > 1) {
        const matching = pages.filter(fits);
        if (matching.length === 1) part = matching[0];
        else if (automatic) return null;
    }
    const duration = lengthOf(part);
    const cid = part?.cid ?? (pages.length === 1 ? details.cid : null);
    if (!(Number(cid) > 0) || !duration || (automatic && !fits(part))) return null;
    return { page: pages.indexOf(part) + 1, cid, duration };
}

export function publicationTime(value) {
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value))
        return Date.parse(value) || 0;
    const numeric = Number(value);
    if (!Number.isFinite(numeric) || numeric <= 0) return 0;
    return numeric < 1e12 ? numeric * 1000 : numeric;
}

function rankCandidate(row, reference, simplify, covers) {
    const title = titleQuery(row.title, simplify);
    const key = comparisonText(title);
    const parts = numberedParts(title);
    const incompatibleEpisode = reference.parts && parts && reference.parts !== parts;
    const duration = durationSeconds(row.duration);
    const hasDuration = duration > 0 && reference.duration > 0;
    const difference = hasDuration ? Math.abs(duration - reference.duration) : Infinity;
    const titleScore = Math.max(
        lcsSimilarity(reference.key, key),
        lcsSimilarity(reference.alternateKey, key)
    );
    const creator = creatorKey(row.author, simplify);
    const sameCreator = Boolean(reference.creatorKey && creator === reference.creatorKey);
    const days = daysApart(row.pubdate, reference.date);
    const closeDuration =
        sameCreator &&
        hasDuration &&
        difference <= Math.max(3, Math.min(10, reference.duration * 0.015));
    const viable =
        reference.duration > 0 &&
        !incompatibleEpisode &&
        (!duration || durationMatches(reference.duration, duration, true));
    const creatorCandidate = sameCreator && hasDuration && (closeDuration || titleScore >= 0.3);
    const compareCover =
        viable &&
        creatorCandidate &&
        (days <= CREATOR_WINDOW_DAYS || (!Number.isFinite(days) && titleScore >= 0.34));
    const meaning =
        compareCover && titleScore < 0.88 ? phraseSimilarity(reference.title, title) : 0;
    const cover = covers.get(row.bvid) || 0;
    const sharedAnchor = reference.anchor.length >= 2 && key.includes(reference.anchor);
    const tight = days <= 2 && difference <= Math.max(3, Math.min(5, reference.duration * 0.012));
    const corroborated =
        titleScore >= 0.52 ||
        (titleScore >= 0.3 && meaning >= 0.64) ||
        cover >= 0.84 ||
        (tight && sharedAnchor);
    const strictTitle =
        titleScore >= reference.threshold && (reference.key.length >= 6 || titleScore === 1);
    const crossTitle =
        creatorCandidate &&
        ((days <= CREATOR_WINDOW_DAYS && corroborated) ||
            (!Number.isFinite(days) && cover >= 0.91 && titleScore >= 0.34));
    const eligible = viable && (strictTitle || crossTitle);
    const score =
        0.52 * titleScore +
        0.09 * Math.max(0, (meaning - 0.52) / 0.48) +
        0.23 * Number(sameCreator) +
        0.15 * Math.max(0, 1 - days / CREATOR_WINDOW_DAYS) +
        (hasDuration ? 0.18 * Math.max(0, 1 - difference / (reference.duration / 5)) : 0) +
        0.17 * Math.max(0, (cover - 0.7) / 0.3) -
        (reference.creatorKey && creator && !sameCreator ? 0.08 : 0);
    return {
        row: { ...row, highlightRatio: titleScore },
        key,
        score,
        eligible,
        compareCover,
        sameCreator,
        days,
        strictTitle
    };
}

function rankResults(rows, reference, simplify, covers = new Map()) {
    return [...rows.values()]
        .map((row) => rankCandidate(row, reference, simplify, covers))
        .sort(
            (a, b) =>
                b.score - a.score ||
                (b.row.danmaku || 0) - (a.row.danmaku || 0) ||
                a.row.bvid.localeCompare(b.row.bvid)
        );
}

function eligibleCandidates(ranked) {
    const eligible = ranked.filter((item) => item.eligible);
    const recent = eligible.filter((item) => item.sameCreator && item.days <= CREATOR_WINDOW_DAYS);
    return recent.length ? recent : eligible;
}

function selection(ranked, mode) {
    const eligible = eligibleCandidates(ranked);
    if (!eligible.length)
        return { selected: null, choices: [], results: ranked.slice(0, 15).map(({ row }) => row) };

    const best = eligible[0];
    const close = eligible.filter(({ score }) => best.score - score < 0.045);
    if (mode === 'manualSelect' && eligible.length > 1) {
        return { selected: null, choices: eligible.map(({ row }) => row), results: [] };
    }
    if (close.some((candidate) => candidate.key !== best.key)) {
        return { selected: null, choices: close.map(({ row }) => row), results: [] };
    }
    // Only comparable versions of the same named video are ordered by danmaku count.
    const selected = close.reduce(
        (a, b) => ((b.row.danmaku || 0) > (a.row.danmaku || 0) ? b : a),
        best
    );
    return { selected: selected.row, choices: [], results: [] };
}

/** Manual search returns suggestions only. Author priority is applied after title relevance. */
export async function searchYouTubeCandidates(
    context,
    { simplify, metadata, titleSearch, creatorSearch, creatorArchive }
) {
    const preferred = creatorQuery(context.preferredCreator, simplify);
    const wanted = creatorKey(preferred, simplify);
    const byCreator = context.searchMode === 'creator';
    const query = titleQuery(context.title, simplify);
    if (byCreator ? !wanted : !query) return [];
    const meta =
        context.duration > 0 && context.published && (context.author || wanted)
            ? {}
            : await metadata(context.videoId);
    const duration = durationSeconds(context.duration) || durationSeconds(meta.duration);
    const date = publicationTime(context.published) || publicationTime(meta.published);
    const author = wanted || creatorKey(context.author || meta.author, simplify);
    const titleKey = comparisonText(query);
    let results;
    if (byCreator) {
        results = await creatorArchive(preferred, date).catch(() => []);
        if (!results.length) {
            const searches = [creatorSearch(preferred, 0)];
            if (date) searches.push(creatorSearch(preferred, date));
            results = await mergeSearches(searches);
        }
    } else {
        const searches = [titleSearch(query)];
        if (wanted) searches.push(titleSearch(preferred + ' ' + query));
        results = await mergeSearches(searches);
    }
    const candidates = new Map();
    for (const row of results) {
        if (!/^BV[A-Za-z0-9]{10}$/.test(row?.bvid) || !row.title || candidates.has(row.bvid))
            continue;
        const creator = creatorKey(row.author, simplify);
        const priority = wanted ? (creator === wanted ? 2 : Number(creator.includes(wanted))) : 0;
        const days = daysApart(row.pubdate, date);
        const length = durationSeconds(row.duration);
        const difference = length && duration ? Math.abs(length - duration) : Infinity;
        let score,
            candidate = row;
        if (byCreator) {
            if (!priority) continue;
            score =
                1 / (1 + days / CREATOR_WINDOW_DAYS) + 1 / (1 + difference / (duration * 0.1 || 1));
        } else {
            const key = comparisonText(titleQuery(row.title, simplify));
            let similarity = lcsSimilarity(titleKey, key);
            if (titleKey.length >= 3 && key.includes(titleKey))
                similarity = Math.max(similarity, 0.85);
            const sameCreator = Boolean(author && creator === author);
            if (similarity < 0.18 && (!sameCreator || wanted)) continue;
            candidate = { ...row, highlightRatio: similarity };
            score =
                similarity +
                (sameCreator ? 0.14 : 0) +
                (difference <= manualTolerance(duration) ? 0.08 : 0) +
                0.08 * Math.max(0, 1 - days / CREATOR_WINDOW_DAYS);
        }
        candidates.set(row.bvid, { row: candidate, priority, score });
    }
    return [...candidates.values()]
        .sort(
            (a, b) =>
                b.priority - a.priority ||
                b.score - a.score ||
                (!byCreator && (b.row.danmaku || 0) - (a.row.danmaku || 0)) ||
                a.row.bvid.localeCompare(b.row.bvid)
        )
        .slice(0, 15)
        .map(({ row }) => row);
}

async function mergeSearches(searches) {
    const completed = await Promise.allSettled(searches);
    if (completed.every((entry) => entry.status === 'rejected')) throw completed[0].reason;
    return completed.flatMap((entry) => (entry.status === 'fulfilled' ? entry.value : []));
}

/** Match one watch page. Network helpers return rows in B2Y's normal result shape. */
export async function matchYouTubeVideo(
    context,
    { simplify, metadata, titleSearch, creatorSearch, compareCovers, videoDetails }
) {
    const displayedTitle = titleQuery(context.title, simplify);
    const [info, primaryRows] = await Promise.all([
        metadata(context.videoId),
        displayedTitle ? titleSearch(displayedTitle) : []
    ]);
    const originalTitle = titleQuery(info.title, simplify);
    const title = displayedTitle || originalTitle;
    if (!title) return { selected: null, choices: [], results: [] };
    const anchor = titleAnchor(title);
    const creator = creatorQuery(context.author || info.author, simplify);
    const threshold = Math.min(
        1,
        Math.max(0.5, (Number(context.threshold) || DEFAULT_TITLE_THRESHOLD) / 100)
    );
    const reference = {
        title,
        key: comparisonText(title),
        alternateKey: comparisonText(originalTitle),
        parts: numberedParts(title) || numberedParts(originalTitle),
        anchor: comparisonText(anchor),
        creatorKey: creatorKey(creator, simplify),
        date: publicationTime(context.published) || publicationTime(info.published),
        duration: durationSeconds(context.duration) || durationSeconds(info.duration),
        threshold
    };
    const rows = new Map();
    const merge = (results) => {
        for (const row of results || []) {
            if (/^BV[A-Za-z0-9]{10}$/.test(row?.bvid || '') && !rows.has(row.bvid))
                rows.set(row.bvid, row);
        }
    };
    // Keep disclosure probes bounded across title search, creator fallback and cover re-ranking.
    const details = new Map();
    const fetchDetails = async (bvid) => {
        if (!details.has(bvid)) {
            const response = await videoDetails(bvid).catch(() => null);
            details.set(bvid, response?.bvid === bvid ? response : null);
        }
        return details.get(bvid);
    };
    const verifiedRanks = async (covers) => {
        const ranked = rankResults(rows, reference, simplify, covers);
        const accepted = [];
        for (const item of ranked) {
            if (!item.eligible && !item.compareCover) continue;
            const length = durationSeconds(item.row.duration);
            if (length && !durationMatches(reference.duration, length)) {
                if (!details.has(item.row.bvid) && details.size >= 3) continue;
                const info = await fetchDetails(item.row.bvid);
                if (!info) continue;
                const sponsored = disclosesSponsorship(info.desc, simplify);
                const actual = durationSeconds(info.duration);
                if (info.pages?.length > 1 || !actual) {
                    if (!sponsored) continue;
                } else if (!durationMatches(reference.duration, actual, sponsored)) continue;
            }
            accepted.push(item);
        }
        return accepted;
    };
    merge(displayedTitle ? primaryRows : await titleSearch(title));
    let ranked = await verifiedRanks();
    const bestMatch = () => selection(ranked, context.multiMatchMode).selected;
    let best = bestMatch();
    const plausible = (item) =>
        item &&
        creatorKey(item.author, simplify) === reference.creatorKey &&
        (!reference.date || daysApart(item.pubdate, reference.date) <= CREATOR_WINDOW_DAYS);

    if (creator && !plausible(best)) {
        const keyword = reference.date || !anchor ? creator : `${creator} ${anchor}`;
        merge(await creatorSearch(keyword, reference.date));
        ranked = await verifiedRanks();
        best = bestMatch();
        if (reference.date && !plausible(best) && anchor) {
            merge(await creatorSearch(`${creator} ${anchor}`, 0));
            ranked = await verifiedRanks();
            best = bestMatch();
        }
    }

    for (const fallback of new Set([originalTitle, String(context.title || '').trim()])) {
        if (!best && fallback && fallback !== title) {
            merge(await titleSearch(fallback));
            ranked = await verifiedRanks();
            best = bestMatch();
        }
    }

    if (!best || best.highlightRatio < 0.86) {
        const finalists = ranked
            .filter(({ compareCover }) => compareCover)
            .slice(0, 3)
            .map(({ row }) => row);
        if (finalists.length) {
            const covers = await compareCovers(context.videoId, finalists);
            if (covers.size) ranked = await verifiedRanks(covers);
        }
    }
    const result = selection(ranked, context.multiMatchMode);
    if (result.selected) {
        const selected = result.selected;
        const info = await fetchDetails(selected.bvid);
        const part = selectVideoPage(info, reference.duration, { automatic: true, simplify });
        if (!part)
            return {
                selected: null,
                choices: [],
                results: ranked.slice(0, 15).map(({ row }) => row)
            };
        result.selected = { ...selected, page: part.page, referenceDuration: reference.duration };
    }
    return result;
}
