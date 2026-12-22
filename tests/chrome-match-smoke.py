"""Exercise the packaged MV3 worker and popup in a disposable Chromium profile."""
import asyncio
import base64
import io
from pathlib import Path
import tempfile
import wave

from playwright.async_api import async_playwright, expect


HERE = Path(__file__).resolve().parent
VIDEO = "itCWAiMWBgM"
ORIGINAL = "BV1NGZtBwELa"
REPOST = "BV1HEf2YWEvs"
WATCH = f"https://www.youtube.com/watch?v={VIDEO}"


async def fixture_page(route):
    if route.request.url == WATCH:
        audio = io.BytesIO()
        with wave.open(audio, "wb") as recording:
            recording.setparams((1, 1, 8000, 0, "NONE", "not compressed"))
            recording.writeframes(bytes([128]) * 8000 * 15)
        preload = base64.b64encode(audio.getvalue()).decode("ascii")
        await route.fulfill(content_type="text/html", body=f"""
            <html><head><title>歐洲經濟觀察 - YouTube</title>
            <link rel="canonical" href="{WATCH}"><meta itemprop="datePublished" content="2026-02-03"></head>
            <body><h1 data-title>歐洲經濟觀察</h1><div id="movie_player"><div class="html5-video-container">
            <video preload="metadata" src="data:audio/wav;base64,{preload}"></video></div></div></body></html>
        """)
    elif route.request.url.startswith("chrome-extension:"):
        await route.continue_()
    else:
        await route.fulfill(status=404, body="")


async def verify(context):
    def is_match_worker(worker):
        return worker.url.startswith("chrome-extension://") and worker.url.endswith("/background.js")

    worker = next((item for item in context.service_workers if is_match_worker(item)), None)
    if not worker:
        worker = await context.wait_for_event("serviceworker", predicate=is_match_worker)
    print("Testing packaged worker", worker.url, flush=True)
    await worker.evaluate((HERE / "fixtures/chrome-match.js").read_text())
    await context.route("**/*", fixture_page)
    popup_url = worker.url.rsplit("/", 1)[0] + "/popup.html"
    bootstrap = await context.new_page()
    await bootstrap.goto(popup_url)
    await bootstrap.evaluate("chrome.storage.local.set({danmakuSettings:{enabled:false}})")
    await bootstrap.close()
    watch = await context.new_page()
    await watch.goto(WATCH)
    popup = await context.new_page()
    # Opening popup.html as a test page makes it the active tab. The toolbar
    # popup normally sees the watch tab; return that same real content-script tab.
    await popup.add_init_script("""
        if (location.protocol === 'chrome-extension:') {
            const query = chrome.tabs.query.bind(chrome.tabs);
            chrome.tabs.query = (opts, ...rest) => query(opts.active ? {url: 'https://www.youtube.com/watch*'} : opts, ...rest);
        }
    """)
    await popup.goto(popup_url)
    await popup.locator("#youtube-search-input").fill("欧洲经济观察")
    await popup.locator("#youtube-creator-input").fill("小林說")
    await popup.locator("#youtube-search-btn").click()
    items = popup.locator("#search-list .search-item")
    await expect(items).to_have_count(2)
    await expect(items.first).to_have_attribute("data-bvid", ORIGINAL)
    await popup.locator("#youtube-creator-btn").click()
    await expect(items).to_have_count(1)
    await expect(items.first).to_have_attribute("data-bvid", ORIGINAL)

    async def send(message):
        return await popup.evaluate("(message) => chrome.runtime.sendMessage(message)", message)

    reference = dict(type="findYouTubeDanmakuMatch", videoId=VIDEO, title="欧洲经济观察",
                     author="小林说", duration=100, published="2026-02-03")
    selected = (await send(reference))["selected"]
    assert (selected["bvid"], selected["page"]) == (ORIGINAL, 2), selected
    download = dict(type="downloadDanmaku", youtubeVideoId=VIDEO, youtubeVideoDuration=100)
    response = await send(dict(download, bvid=ORIGINAL, matchInfo=dict(source="youtube-multifactor-auto", page=2)))
    assert response["success"] and response["count"] == 5, response
    assert await worker.evaluate("segmentCids") == ["22"]
    assert await worker.evaluate("sponsorQueries") == ["https://bsb.prts.cc/api/skipSegments/b4d9"]

    async def saved():
        return await popup.evaluate("async id => (await chrome.storage.local.get(id))[id]", VIDEO)

    data = await saved()
    assert data["sponsorCuts"] == [dict(startMs=30000, endMs=45000)]
    assert [item["time"] for item in data["danmakus"]] == [1, 29.999, 30, 37, 96]
    assert data["danmakus"][2]["text"] == "45000"
    await popup.reload()
    await expect(popup.locator("#youtube-sponsor-sync")).to_have_text("弹幕已跳过 1 段广告，共 15 秒")
    # A pre-upgrade record might already contain shifted comments. Re-download
    # the source once and verify a second open never subtracts the shift again.
    del data["sponsorCuts"], data["sponsorCheckedAt"]
    await popup.evaluate("(entry) => chrome.storage.local.set(entry)", {VIDEO: data})
    upgrade = dict(type="syncCachedYouTubeVideo", videoId=VIDEO, duration=100)
    assert (await send(upgrade))["changed"]
    assert not (await send(upgrade))["changed"]
    assert (await saved())["danmakus"] == data["danmakus"]
    assert await worker.evaluate("segmentCids") == ["22", "22"]
    # YouTube can reuse the same element for a pre-roll. Its 15s length
    # must never replace the 100s watch metadata in the service worker.
    async def duration():
        result = await popup.evaluate("""async () => {
            const [tab] = await chrome.tabs.query({active: true});
            return chrome.tabs.sendMessage(tab.id, {type: 'getVideoDuration'});
        }""")
        return result["duration"]

    assert await duration() == 15
    await watch.locator("#movie_player").evaluate("el => el.classList.add('ad-showing')")
    assert await duration() is None
    pre_roll = await send(dict(download, bvid=ORIGINAL, youtubeVideoDuration=None,
                               matchInfo=dict(source="youtube-title-manual", page=2)))
    assert pre_roll["success"] and pre_roll["count"] == 5, pre_roll
    assert (await saved())["danmakus"] == data["danmakus"]
    await watch.locator("#movie_player").evaluate("el => el.classList.remove('ad-showing')")
    manual = await send(dict(download, bvid=REPOST, matchInfo=dict(source="youtube-title-manual")))
    assert manual["success"] and manual["count"] == 8, manual
    assert (await saved())["sponsorCuts"] == []
    assert await worker.evaluate("sponsorQueries.length") == 3
    await popup.evaluate("(id) => chrome.storage.local.remove(id)", VIDEO)
    remembered = (await send(reference))["selected"]
    assert remembered["remembered"] and remembered["bvid"] == REPOST
    assert (await send(dict(type="resetYouTubeSource", videoId=VIDEO)))["success"]
    assert (await send(reference))["selected"]["bvid"] == ORIGINAL
    print("PASS Chromium MV3 popup search, creator archive, P2 CID, sponsor padding, YouTube pre-roll, cache upgrade, remembered source and reset")


async def main():
    extension = HERE.parent / ".output/chrome-mv3"
    async with async_playwright() as playwright:
        with tempfile.TemporaryDirectory() as profile:
            context = await playwright.chromium.launch_persistent_context(
                profile, channel="chromium", headless=True,
                args=[f"--disable-extensions-except={extension}", f"--load-extension={extension}",
                      "--host-resolver-rules=MAP * ~NOTFOUND"],
            )
            try:
                await verify(context)
            finally:
                await context.close()


if __name__ == "__main__":
    asyncio.run(main())
