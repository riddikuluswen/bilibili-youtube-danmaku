import test from 'node:test';
import assert from 'node:assert/strict';
import { findSponsorCuts, syncDanmaku } from '../utils/sponsor-timeline.js';

const source = {
    bvid: 'BV1XNfTYfEnZ',
    cid: 29197926807,
    duration: 186,
    youtubeDuration: 144
};
const marker = (start, end, extra = {}) => ({
    category: 'sponsor',
    actionType: 'skip',
    votes: 0,
    cid: String(source.cid),
    segment: [start, end],
    ...extra
});
const bucket = (segments) => [{ videoID: source.bvid, segments }];
const query = (segments, props = {}) =>
    findSponsorCuts({ ...source, ...props }, async () => Response.json(bucket(segments)));
const comments = (...times) =>
    times.map((time) => Object.freeze({ time, color: '#ffeedd', text: String(time), mode: 'top' }));

test('real prefix bucket, exact BV and 64-bit CID, millisecond boundaries and +2 seconds', async () => {
    const calls = [];
    const cuts = await findSponsorCuts(source, async (url, options) => {
        calls.push({ url, options });
        return Response.json([
            { videoID: 'BV1m1aK6mEY5', segments: [marker(1, 5)] },
            ...bucket([
                marker(72.404, 114.2, { videoDuration: 185.699 }),
                marker(10, 20, { cid: 11 })
            ])
        ]);
    });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://bsb.prts.cc/api/skipSegments/b4d9');
    assert.equal(calls[0].options.credentials, 'omit');
    assert.equal(calls[0].options.referrerPolicy, 'no-referrer');
    assert.equal(calls[0].options.redirect, 'error');
    assert.deepEqual(cuts, [{ startMs: 72404, endMs: 116200 }]);
    const original = comments(0, 72.403, 72.404, 114.2, 116.199, 116.2, 118.2);
    const synced = syncDanmaku(original, cuts);
    assert.deepEqual(
        synced.map((c) => c.time),
        [0, 72.403, 72.404, 74.404]
    );
    assert.deepEqual(synced.at(-1), { ...original.at(-1), time: 74.404 });
    assert.deepEqual(syncDanmaku(original, cuts), synced);
});

test('sort, union duplicates, overlapping padding and accumulate separate breaks across segment boundaries', async () => {
    const cuts = await query(
        [
            marker(420, 430),
            marker(350, 370),
            marker(351, 360),
            marker(365, 371),
            marker(372, 380),
            marker(420, 430)
        ],
        { duration: 700, youtubeDuration: 660 }
    );
    assert.deepEqual(cuts, [
        { startMs: 350000, endMs: 382000 },
        { startMs: 420000, endMs: 432000 }
    ]);
    const input = comments(349.999, 350, 360, 381.999, 382, 391.999, 392, 420, 431.999, 432, 699.9);
    assert.deepEqual(
        syncDanmaku(input, cuts).map((c) => c.time),
        [349.999, 350, 359.999, 360, 388, 655.9]
    );
});

test('clamp padding at end, handle pre-roll, reject erasing the entire video', async () => {
    assert.deepEqual(await query([marker(0, 8), marker(159, 185.95)]), [
        { startMs: 0, endMs: 10000 },
        { startMs: 159000, endMs: 186000 }
    ]);
    assert.deepEqual(await query([marker(0, 186)], { youtubeDuration: 10 }), []);
});

test('ignore unrelated categories, votes, other edits, bad IDs and invalid ranges', async () => {
    const invalid = [
        null,
        {},
        marker(1, 4, { category: 'intro' }),
        marker(2, 4, { category: 'outro' }),
        marker(2, 4, { category: 'selfpromo' }),
        marker(2, 4, { actionType: 'mute' }),
        marker(2, 4, { votes: -2 }),
        marker(2, 4, { shadowHidden: 1 }),
        marker(2, 4, { hidden: true }),
        marker(2, 4, { videoDuration: 300 }),
        marker(2, 4, { cid: null }),
        marker(2, 4, { cid: [source.cid] }),
        marker(-1, 3),
        marker(3, 3),
        marker(5, 3),
        marker(184, 191),
        marker('2', 3),
        marker(2, null),
        marker(2, 5, { segment: [2, 5, 6] })
    ];
    assert.deepEqual(await query(invalid), []);
    assert.deepEqual(await query([marker(10, 41, { cid: source.cid })]), [
        { startMs: 10000, endMs: 43000 }
    ]);
    const none = await findSponsorCuts(source, async () =>
        Response.json([{ videoID: source.bvid.toLowerCase(), segments: [marker(10, 41)] }])
    );
    assert.deepEqual(none, []);
    const input = comments(1, 3, 180);
    assert.equal(syncDanmaku(input, none), input);
});

test('never query for same or shorter B cut, missing duration, invalid BV or CID, or apply a worse correction', async () => {
    let count = 0;
    for (const props of [
        { bvid: '' },
        { cid: 0 },
        { duration: 0 },
        ...[0, NaN, Infinity, null, 184, 186, 190].map((youtubeDuration) => ({ youtubeDuration }))
    ]) {
        assert.deepEqual(
            await findSponsorCuts({ ...source, ...props }, async () => {
                count++;
                return Response.json([]);
            }),
            []
        );
    }
    assert.equal(count, 0);
    assert.deepEqual(await query([marker(72, 114)], { youtubeDuration: 180 }), []);
});

test('transport failure or malformed response retries once, valid 404 does not retry', async () => {
    for (const first of [
        () => {
            throw new Error('offline');
        },
        () => new Response('error', { status: 502 }),
        () => Response.json({ bad: true })
    ]) {
        const calls = [];
        const cuts = await findSponsorCuts(source, async (url) => {
            calls.push(url);
            return calls.length === 1 ? first() : Response.json(bucket([marker(60, 90)]));
        });
        assert.equal(calls.length, 2);
        assert.equal(calls[1], 'https://bsb.mugendaimewtype.com/api/skipSegments/b4d9');
        assert.deepEqual(cuts, [{ startMs: 60000, endMs: 92000 }]);
    }
    let count = 0;
    assert.deepEqual(
        await findSponsorCuts(source, async () => {
            count++;
            return new Response('', { status: 404 });
        }),
        []
    );
    assert.equal(count, 1);
    const offline = await findSponsorCuts(source, async () => {
        throw new Error('offline');
    });
    assert.equal(offline, null);
    const input = comments(42);
    assert.equal(syncDanmaku(input, offline), input);
});

test('use bounded ad chapters only as fallback, never estimate a location from a disclosure', async () => {
    for (const description of [
        '本期由品牌赞助',
        '00:42 口播广告',
        '00:42 广告行业发展\n01:12 正片',
        '00:42 无广告\n01:12 其他',
        '01:12 广告\n00:42 正文'
    ]) {
        assert.deepEqual(await query([], { description }), []);
    }
    for (const description of [
        '00:00 前言\n【00:42】口播广告\n01:12 正片继续',
        '00:42-01:12 广告',
        '0:00:42 — 0:01:12 Sponsor segment'
    ]) {
        assert.deepEqual(await query([], { description }), [{ startMs: 42000, endMs: 74000 }]);
        assert.deepEqual(await query([marker(60, 90)], { description }), [
            { startMs: 60000, endMs: 92000 }
        ]);
    }
});
