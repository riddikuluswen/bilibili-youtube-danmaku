async () => {
    await chrome.storage.local.set({ danmakuSettings: { enabled: false } });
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
        } else if (path.endsWith('/seg.so')) {
            segmentCids.push(url.searchParams.get('oid'));
            return new Response(new Uint8Array(0));
        } else {
            return new Response('', { status: 404 });
        }
        return Response.json({ code: 0, data });
    };
};
