const DAY = 86_400_000;
export const YOUTUBE_MULTIFACTOR_AUTO = 'youtube-multifactor-auto';
export const YOUTUBE_MULTIFACTOR_SEARCH = 'youtube-multifactor-search';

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
    'part'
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
    return simplify(String(text || '').normalize('NFKC')).toLowerCase();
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
    return first !== comparisonText(a) || second !== comparisonText(b)
        ? lcsSimilarity(first, second)
        : 0;
}

function numberedParts(title) {
    const numbers = [];
    for (const match of title.matchAll(
        /第\s*(\d+)\s*[集话期章]|\bs(\d+)e(\d+)\b|\b(?:ep(?:isode)?|part|vol)[ .#_-]*(\d+)/giu
    )) {
        numbers.push(
            match[2]
                ? `${Number(match[2])}:${Number(match[3])}`
                : String(Number(match[1] || match[4]))
        );
    }
    return numbers.join('|');
}

function durationSeconds(value) {
    if (typeof value === 'string' && /^\d+(?::\d{1,2}){1,2}$/.test(value)) {
        return value.split(':').reduce((total, part) => total * 60 + Number(part), 0);
    }
    const duration = Number(value);
    return Number.isFinite(duration) && duration > 0 ? duration : 0;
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
    const tolerance = Math.max(6, Math.min(25, reference.duration * 0.04));
    const difference = hasDuration ? Math.abs(duration - reference.duration) : tolerance;
    const titleScore = Math.max(
        lcsSimilarity(reference.key, key),
        lcsSimilarity(reference.alternateKey, key)
    );
    const creator = creatorQuery(row.author, simplify);
    const sameCreator = Boolean(reference.creator && creator === reference.creator);
    const date = publicationTime(row.pubdate);
    const days = date && reference.date ? Math.abs(date - reference.date) / DAY : Infinity;
    const closeDuration =
        sameCreator &&
        hasDuration &&
        difference <= Math.max(3, Math.min(10, reference.duration * 0.015));
    const viable = !incompatibleEpisode && difference <= tolerance;
    const compareCover =
        viable && closeDuration && (days <= 12 || (!Number.isFinite(days) && titleScore >= 0.34));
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
        closeDuration &&
        ((days <= 7 && corroborated) ||
            (!Number.isFinite(days) && cover >= 0.91 && titleScore >= 0.34));
    const eligible = viable && (strictTitle || crossTitle);
    const score =
        0.52 * titleScore +
        0.09 * Math.max(0, (meaning - 0.52) / 0.48) +
        0.23 * Number(sameCreator) +
        0.15 * Math.max(0, 1 - days / 10) +
        (hasDuration ? 0.18 * Math.max(0, 1 - difference / (1.35 * tolerance)) : 0) +
        0.17 * Math.max(0, (cover - 0.7) / 0.3) -
        (reference.creator && creator && !sameCreator ? 0.08 : 0);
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
    const recent = eligible.filter((item) => item.sameCreator && item.days <= 7);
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

/** Match one watch page. Network helpers return rows in B2Y's normal result shape. */
export async function matchYouTubeVideo(
    context,
    { simplify, metadata, titleSearch, creatorSearch, compareCovers }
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
    const creator = creatorQuery(info.author || context.author, simplify);
    const threshold = Math.min(1, Math.max(0.5, Number(context.threshold) / 100 || 0.9));
    const reference = {
        title,
        key: comparisonText(title),
        alternateKey: comparisonText(originalTitle),
        parts: numberedParts(title) || numberedParts(originalTitle),
        anchor: comparisonText(anchor),
        creator,
        date: publicationTime(info.published) || publicationTime(context.published),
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
    merge(displayedTitle ? primaryRows : await titleSearch(title));
    let ranked = rankResults(rows, reference, simplify);
    let best = eligibleCandidates(ranked)[0];
    const plausible = (item) => item?.sameCreator && (!reference.date || item.days <= 14);

    if (creator && !plausible(best)) {
        const keyword = reference.date || !anchor ? creator : `${creator} ${anchor}`;
        merge(await creatorSearch(keyword, reference.date));
        ranked = rankResults(rows, reference, simplify);
        best = eligibleCandidates(ranked)[0];
        if (reference.date && !plausible(best) && anchor) {
            merge(await creatorSearch(`${creator} ${anchor}`, 0));
            ranked = rankResults(rows, reference, simplify);
            best = eligibleCandidates(ranked)[0];
        }
    }

    if (!best && originalTitle && originalTitle !== title) {
        merge(await titleSearch(originalTitle));
        ranked = rankResults(rows, reference, simplify);
        best = eligibleCandidates(ranked)[0];
    }

    const provisional = selection(ranked, context.multiMatchMode);
    if (!best?.strictTitle || provisional.choices.length) {
        const finalists = ranked
            .filter(({ compareCover }) => compareCover)
            .slice(0, 3)
            .map(({ row }) => row);
        if (finalists.length) {
            const covers = await compareCovers(context.videoId, finalists);
            if (covers.size) ranked = rankResults(rows, reference, simplify, covers);
        }
    }
    return selection(ranked, context.multiMatchMode);
}
