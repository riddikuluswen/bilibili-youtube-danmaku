import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { matchYouTubeVideo } from '../utils/youtube-multifactor.js';
import { readWatchMetadata } from '../entrypoints/background/youtube-multifactor.js';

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
