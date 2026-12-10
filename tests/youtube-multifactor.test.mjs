import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import {
    buildYouTubeMatchInfo,
    CREATOR_WINDOW_DAYS,
    disclosesSponsorship,
    durationMatches,
    matchYouTubeVideo,
    RESTORED_YOUTUBE_SOURCE,
    savedUserChoice,
    searchYouTubeCandidates,
    selectVideoPage,
    YOUTUBE_MULTIFACTOR_AUTO
} from '../utils/youtube-multifactor.js';
import {
    creatorArchive,
    readWatchMetadata,
    resolveBiliSource
} from '../entrypoints/background/youtube-multifactor.js';

const videoId = 'itCWAiMWBgM';
const title = '【HDR10】我們用一年拍下了這些樣片…';
const published = '2026-02-17T19:00:54-08:00';
const require = createRequire(import.meta.url);
const { Converter } = require('../lib/opencc.min.js');
const simplify = Converter({ from: 'tw', to: 'cn' });
const sample = {
    bvid: 'BV1NGZtBwELa',
    title: '【4K限免】你的新设备能顶住吗？影视飓风年度样片',
    author: '影视飓风',
    duration: '3:39',
    pubdate: 1771383600,
    danmaku: 20606
};
const oldVideo = {
    ...sample,
    bvid: 'BV1HEf2YWEvs',
    pubdate: 1738314000,
    danmaku: 40747
};
function matcher(overrides = {}) {
    return {
        simplify,
        metadata: async () => ({ title, author: 'Mediastorm影視颶風', published, duration: 219 }),
        titleSearch: async () => [],
        creatorSearch: async () => [sample],
        compareCovers: async () => new Map(),
        videoDetails: async (bvid) => ({
            bvid,
            aid: 1,
            cid: 2,
            duration: bvid === 'BV1xU5bzVEjV' ? 2120 : 219
        }),
        ...overrides
    };
}
const context = { videoId, title, duration: 219, threshold: 90 };

test('finds the same publication under a different title and cross-script uploader', async () => {
    let search;
    const result = await matchYouTubeVideo(
        context,
        matcher({
            titleSearch: async () => [oldVideo],
            creatorSearch: async (keyword, date) => {
                search = { keyword, date };
                return [oldVideo, sample];
            }
        })
    );
    assert.deepEqual(search, { keyword: '影视飓风', date: Date.parse(published) });
    assert.equal(result.selected?.bvid, sample.bvid);
});

test('accepts a translated visible title and title-only fallback', async () => {
    const same = {
        bvid: 'BV1xU5bzVEjV',
        title: '一口气了解瑞士经济',
        author: '小Lin说',
        duration: '35:20'
    };
    const result = await matchYouTubeVideo(
        { ...context, title: '一口氣了解瑞士經濟', duration: 2120 },
        matcher({
            metadata: async () => ({ title: 'The Swiss Economy' }),
            titleSearch: async () => [same],
            creatorSearch: async () => []
        })
    );
    assert.equal(result.selected?.bvid, same.bvid);
});

test('same uploader and upload date are insufficient for an unrelated title', async () => {
    const result = await matchYouTubeVideo(
        context,
        matcher({
            creatorSearch: async () => [{ ...sample, title: '撒哈拉沙漠的面积有多大' }]
        })
    );
    assert.equal(result.selected, null);
});

test('uses the current watch page publication date when the public metadata request is empty', async () => {
    const result = await matchYouTubeVideo(
        { ...context, author: 'Mediastorm影視颶風', published },
        matcher({ metadata: async () => ({}) })
    );
    assert.equal(result.selected?.bvid, sample.bvid);
});

test('different episodes and large duration differences do not auto-match', async () => {
    const episodeTitle = '全新的電腦測試第02話｜實測 Apple 設備';
    const result = await matchYouTubeVideo(
        { ...context, title: episodeTitle },
        matcher({
            metadata: async () => ({ author: sample.author, published, duration: 219 }),
            titleSearch: async () => [
                { ...sample, title: '全新的电脑测试第03话｜实测 Apple 设备' },
                { ...oldVideo, title: episodeTitle, duration: '4:30' }
            ],
            creatorSearch: async () => []
        })
    );
    assert.equal(result.selected, null);
});

test('different close candidates leave the choice to the user', async () => {
    const cut = { ...sample, bvid: oldVideo.bvid, title: sample.title.replace('新设备', '老设备') };
    const result = await matchYouTubeVideo(
        context,
        matcher({ creatorSearch: async () => [cut, sample] })
    );
    assert.equal(result.selected, null);
    assert.equal(result.choices.length, 2);
});

test('the existing manual-select preference applies to multiple credible results', async () => {
    const duplicate = { ...sample, bvid: oldVideo.bvid, danmaku: 1234 };
    const result = await matchYouTubeVideo(
        { ...context, multiMatchMode: 'manualSelect' },
        matcher({ creatorSearch: async () => [duplicate, sample] })
    );
    assert.equal(result.selected, null);
    assert.equal(result.choices.length, 2);
});

test('same-version duplicates can still prefer the one with more danmaku', async () => {
    const duplicate = { ...sample, bvid: oldVideo.bvid, danmaku: 30 };
    const result = await matchYouTubeVideo(
        context,
        matcher({ creatorSearch: async () => [duplicate, sample] })
    );
    assert.equal(result.selected?.bvid, sample.bvid);
});

test('cover similarity can confirm a renamed upload but cannot override the duration gate', async () => {
    const renamed = { ...sample, title: '你的设备能顶住吗' };
    const result = await matchYouTubeVideo(
        context,
        matcher({
            creatorSearch: async () => [renamed, { ...oldVideo, title, duration: '5:30' }],
            compareCovers: async (id, rows) => {
                assert.equal(id, videoId);
                assert.deepEqual(
                    rows.map((row) => row.bvid),
                    [sample.bvid]
                );
                return new Map([[sample.bvid, 0.95]]);
            }
        })
    );
    assert.equal(result.selected?.bvid, sample.bvid);
});

test('extracts only metadata for the requested watch page', () => {
    const page = `<script>var ytInitialPlayerResponse = ${JSON.stringify({
        videoDetails: { videoId, title, author: sample.author, lengthSeconds: '219' },
        microformat: { playerMicroformatRenderer: { publishDate: published } }
    })};</script>`;
    assert.deepEqual(readWatchMetadata(page, videoId), {
        title,
        author: sample.author,
        duration: '219',
        published
    });
    assert.deepEqual(readWatchMetadata(page, 'AAAAAAAAAAA'), {});
});

const date = Date.parse('2026-05-01T12:00:00Z');
const day = 86400000;
const ref = {
    videoId,
    title: '一次看懂欧洲经济',
    author: '小林說',
    published: date,
    duration: 1000
};
const baseRow = {
    ...sample,
    title: ref.title,
    author: '小林说',
    pubdate: date / 1000,
    duration: 1000
};
const secondRow = { ...baseRow, bvid: oldVideo.bvid };
const info = (row, desc = '') => ({
    bvid: row.bvid,
    aid: 123,
    cid: 345,
    duration: row.duration,
    desc
});
function services(rows, overrides = {}) {
    return matcher({
        metadata: async () => ref,
        titleSearch: async () => rows,
        creatorSearch: async () => [],
        creatorArchive: async () => [],
        videoDetails: async (id) => info(rows.find((row) => row.bvid === id)),
        ...overrides
    });
}

test('strict two-sided 10% and 20% gates match the iPhone boundaries', () => {
    for (const direction of [-1, 1]) {
        assert.equal(durationMatches(1000, 1000 + direction * 99.9), true);
        assert.equal(durationMatches(1000, 1000 + direction * 100), false);
        assert.equal(durationMatches(1000, 1000 + direction * 199.9, true), true);
        assert.equal(durationMatches(1000, 1000 + direction * 200, true), false);
    }
    assert.equal(durationMatches(0, 100), false);
});

test('only explicit disclosures or sponsor chapters qualify, respecting negation in the same clause', () => {
    for (const desc of ['本期節目由某品牌贊助', '00:35 口播廣告', 'This video is sponsored by X.'])
        assert.ok(disclosesSponsorship(desc, simplify));
    for (const desc of ['工作联系：欢迎赞助', '本期视频由我独立制作，没有赞助', 'not sponsored']) {
        assert.equal(disclosesSponsorship(desc, simplify), false);
    }
    assert.equal(disclosesSponsorship('本期视频由品牌赞助但并非广告', simplify), false);
});

test('ordinary and sponsor-duration hits are verified against video details before binding', async () => {
    for (const [seconds, desc, expected] of [
        [1099, '', true],
        [1100, '', false],
        [1150, '', false],
        [1100, '本期视频由品牌赞助', true],
        [1199, '00:32 赞助环节', true],
        [1200, '00:32 赞助环节', false]
    ]) {
        const row = { ...baseRow, duration: seconds };
        let requests = 0;
        const result = await matchYouTubeVideo(
            ref,
            services([row], {
                videoDetails: async () => {
                    requests++;
                    return info(row, desc);
                }
            })
        );
        assert.equal(Boolean(result.selected), expected, String(seconds));
        assert.ok(requests <= 1);
    }
    const missing = await matchYouTubeVideo(
        ref,
        services([baseRow], {
            videoDetails: async () => {
                throw Error('offline');
            }
        })
    );
    assert.equal(missing.selected, null);
    const wrong = await matchYouTubeVideo(
        ref,
        services([baseRow], { videoDetails: async () => info({ ...baseRow, duration: 1201 }) })
    );
    assert.equal(wrong.selected, null);
});

test('at most three candidates are probed for sponsorship across fallback queries', async () => {
    const rows = Array.from({ length: 8 }, (_, index) => ({
        ...baseRow,
        bvid: 'BV' + String(index).padStart(10, '0'),
        duration: 1150
    }));
    const calls = [];
    const result = await matchYouTubeVideo(
        ref,
        services(rows, {
            creatorSearch: async () => rows,
            videoDetails: async (id) => {
                calls.push(id);
                return info(rows.find((row) => row.bvid === id));
            }
        })
    );
    assert.equal(result.selected, null);
    assert.equal(calls.length, 3);
    assert.equal(new Set(calls).size, 3);
});

test('a matching uploader 30 days away outranks a higher-count repost; 31 days loses the date preference', async () => {
    assert.equal(CREATOR_WINDOW_DAYS, 30);
    for (const direction of [-1, 1]) {
        for (const distance of [30, 31]) {
            const creator = {
                ...baseRow,
                title: '一次看懂欧洲经济学',
                pubdate: (date + direction * distance * day) / 1000
            };
            const repost = { ...secondRow, author: '转载', danmaku: 90000 };
            // Give the distant creator a weaker score, so the author/date preference is decisive.
            creator.duration = 1199;
            const result = await matchYouTubeVideo(
                ref,
                services([creator, repost], {
                    videoDetails: async (id) =>
                        info(id === creator.bvid ? creator : repost, '本期视频由某公司赞助')
                })
            );
            assert.equal(result.selected?.bvid, distance === 30 ? creator.bvid : repost.bvid);
        }
    }
});

test('chooses a unique matching part and carries its number through the download request', async () => {
    const row = { ...baseRow, duration: 0 };
    const details = {
        ...info(row),
        pages: [
            { cid: 11, duration: 40 },
            { cid: 22, duration: 1005 }
        ]
    };
    const lookup = () =>
        matchYouTubeVideo(ref, services([row], { videoDetails: async () => details }));
    const result = await lookup();
    assert.equal(buildYouTubeMatchInfo(result.selected, YOUTUBE_MULTIFACTOR_AUTO).page, 2);
    assert.deepEqual(selectVideoPage(details, 1000, { automatic: true, simplify }), {
        page: 2,
        cid: 22,
        duration: 1005
    });
    details.pages.push({ cid: 33, duration: 999 });
    assert.equal((await lookup()).selected, null);
    assert.equal(selectVideoPage(details, 1000, { page: 3, simplify }).cid, 33);
    assert.equal(selectVideoPage(details, 1000, { page: 9, simplify }), null);
});

test('title and creator search merge by BV and prioritize exact, then partial authors among relevant titles', async () => {
    const rows = [
        { ...baseRow, author: '其他', danmaku: 90000 },
        { ...secondRow, author: '小林说的笔记', danmaku: 2000 }
    ];
    const exact = {
        ...baseRow,
        bvid: 'BV1234567890',
        title: '欧洲经济一次看懂',
        author: '小林說官方頻道'
    };
    const unrelated = { ...exact, bvid: 'BVA234567890', title: '沙漠骆驼' };
    const queries = [];
    const api = services([], {
        titleSearch: async (q) => {
            queries.push(q);
            return q.includes(' ') ? [exact, unrelated, rows[0]] : rows;
        }
    });
    const both = await searchYouTubeCandidates({ ...ref, preferredCreator: '小林說' }, api);
    assert.deepEqual(
        both.map((x) => x.bvid),
        [exact.bvid, rows[1].bvid, rows[0].bvid]
    );
    assert.equal(queries.length, 2);
    queries.length = 0;
    const titleOnly = await searchYouTubeCandidates({ ...ref, preferredCreator: '  ' }, api);
    assert.equal(queries.length, 1);
    assert.deepEqual(
        titleOnly.map((x) => x.bvid),
        rows.map((x) => x.bvid)
    );
});

test('creator-only search ranks archive uploads by date and duration, with fallback and partial matches last', async () => {
    const rows = [
        { ...baseRow, duration: 400, pubdate: (date - day * 90) / 1000, danmaku: 9900 },
        { ...secondRow, duration: 993, pubdate: (date + day) / 1000 },
        { ...baseRow, bvid: 'BV1234567890', author: '小林说搬运' },
        { ...baseRow, bvid: 'BVA234567890', author: '路人' }
    ];
    const manual = { ...ref, title: '', searchMode: 'creator', preferredCreator: '小林說' };
    const dates = [];
    for (const archive of [rows, []]) {
        const result = await searchYouTubeCandidates(
            manual,
            services([], {
                creatorArchive: async () => archive,
                creatorSearch: async (_, time) => {
                    dates.push(time);
                    return rows;
                }
            })
        );
        assert.deepEqual(
            result.map((x) => x.bvid),
            [rows[1].bvid, rows[0].bvid, rows[2].bvid]
        );
    }
    assert.deepEqual(dates.sort(), [0, date].sort());
});

test('archive search seeks to an old release and includes adjacent pages exactly once', async () => {
    const pages = [];
    await creatorArchive('小林說', date - day * 121, {
        simplify,
        findUsers: async () => [{ mid: 7, uname: '小林说' }],
        fetchPage: async (mid, page) => {
            assert.equal(mid, 7);
            pages.push(page);
            return {
                count: 300,
                rows: [0, 29].map((offset) => ({
                    pubdate: (date - ((page - 1) * 30 + offset) * day) / 1000
                }))
            };
        }
    });
    assert.ok([4, 5, 6].every((p) => pages.includes(p)));
    assert.equal(pages.length, new Set(pages).size);
    assert.ok(pages.length < 10);
});

test('retains explicit selections and distinguishes older automatic cache from manual entries', () => {
    const old = {
        bvid: sample.bvid,
        bilibili_url: 'https://www.bilibili.com/video/' + sample.bvid + '?p=3',
        matchSource: 'manual'
    };
    assert.equal(savedUserChoice(videoId, old), null);
    assert.deepEqual(savedUserChoice(videoId, { ...old, matchRatio: 1 }), {
        bvid: sample.bvid,
        page: 3
    });
    const restored = buildYouTubeMatchInfo(
        { ...sample, page: 3, remembered: true },
        YOUTUBE_MULTIFACTOR_AUTO
    );
    assert.equal(restored.source, RESTORED_YOUTUBE_SOURCE);
    assert.equal(restored.page, 3);
});

test('manual BV, AV, canonical and short links retain the explicit part', async () => {
    const byAid = async (id) => {
        assert.equal(id, '123');
        return { bvid: sample.bvid };
    };
    const resolved = 'https://www.bilibili.com/video/' + sample.bvid + '/?p=2';
    for (const value of [sample.bvid + '?p=2', resolved, 'av123?p=2', '分享 https://b23.tv/abc']) {
        const match = await resolveBiliSource(value, byAid, async (url) => {
            assert.equal(url.hostname, 'b23.tv');
            return { url: resolved };
        });
        assert.deepEqual(match, { bvid: sample.bvid, page: 2 });
    }
    await assert.rejects(resolveBiliSource(sample.bvid + '?p=0', byAid));
    await assert.rejects(
        resolveBiliSource('https://b23.tv/abc', byAid, async () => ({
            url: 'https://example.com/video/' + sample.bvid
        }))
    );
});
