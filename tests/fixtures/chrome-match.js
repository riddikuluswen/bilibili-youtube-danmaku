async () => {
    const original = {
        bvid: 'BV1NGZtBwELa',
        title: '歐洲經濟觀察',
        author: '小林說',
        duration: '1:55',
        danmaku: 15,
        pubdate: 1770000000
    };
    const repost = {
        ...original,
        bvid: 'BV1HEf2YWEvs',
        author: '转载频道',
        duration: '1:40',
        danmaku: 2000
    };
    const metadata = {
        videoDetails: {
            videoId: 'itCWAiMWBgM',
            title: '欧洲经济观察',
            author: '小林说',
            lengthSeconds: '100'
        },
        microformat: { playerMicroformatRenderer: { publishDate: '2026-02-03' } }
    };
    globalThis.segmentCids = [];
    globalThis.sponsorQueries = [];
    // Real wire format: repeated DanmakuElem with progress, mode and content.
    const varint = (n) => (n < 128 ? [n] : [(n & 127) | 128, ...varint(n >>> 7)]);
    const comment = (time) => {
        const text = new TextEncoder().encode(String(time));
        const payload = [16, ...varint(time), 24, 1, 58, text.length, ...text];
        return [10, ...varint(payload.length), ...payload];
    };
    globalThis.fetch = async (input) => {
        const url = new URL(typeof input === 'string' ? input : input.url || input.href);
        const path = url.pathname;
        let data;
        if (path === '/watch')
            return new Response(
                '<script>var ytInitialPlayerResponse = ' + JSON.stringify(metadata) + ';</script>'
            );
        if (path.endsWith('/nav')) {
            data = {
                wbi_img: {
                    img_url: 'https://i0.hdslb.com/' + 'a'.repeat(32) + '.png',
                    sub_url: 'https://i0.hdslb.com/' + 'b'.repeat(32) + '.png'
                }
            };
        } else if (path.endsWith('/all/v2')) {
            data = { result: [{ result_type: 'video', data: [repost, original] }] };
        } else if (url.searchParams.get('search_type') === 'bili_user') {
            data = { result: [{ uname: original.author, mid: 7 }] };
        } else if (path.endsWith('/arc/search')) {
            data = {
                page: { count: 1 },
                list: {
                    vlist: [
                        {
                            ...original,
                            duration: undefined,
                            pubdate: undefined,
                            length: '1:55',
                            created: original.pubdate
                        }
                    ]
                }
            };
        } else if (path.endsWith('/search/type')) {
            data = { result: [original, repost] };
        } else if (path.endsWith('/view')) {
            const bvid = url.searchParams.get('bvid');
            const own = bvid === original.bvid;
            data = {
                bvid,
                aid: 17,
                cid: 11,
                duration: own ? 115 : 100,
                desc: '本期由品牌赞助',
                owner: { name: own ? original.author : repost.author },
                title: original.title,
                pages: own
                    ? [
                          { cid: 11, duration: 12 },
                          { cid: 22, duration: 115 }
                      ]
                    : [{ cid: 33, duration: 100 }]
            };
        } else if (path === '/api/skipSegments/b4d9') {
            sponsorQueries.push(url.href);
            const item = { actionType: 'skip', category: 'sponsor', cid: '22', segment: [30, 43] };
            return Response.json([
                { videoID: 'BV1XNfTYfEnZ', segments: [{ ...item, segment: [0, 5] }] },
                {
                    videoID: original.bvid,
                    segments: [
                        { ...item, cid: '11', segment: [0, 5] },
                        { ...item, category: 'outro', segment: [106, 113] },
                        item
                    ]
                }
            ]);
        } else if (path.endsWith('/seg.so')) {
            segmentCids.push(url.searchParams.get('oid'));
            return new Response(
                new Uint8Array(
                    [1000, 29999, 30000, 43000, 44999, 45000, 52000, 111000].flatMap(comment)
                )
            );
        } else {
            return new Response('', { status: 404 });
        }
        return Response.json({ code: 0, data });
    };
};
