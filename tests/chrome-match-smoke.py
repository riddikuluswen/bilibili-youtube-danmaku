"""Exercise the packaged MV3 worker and popup in a disposable Chromium profile."""
import asyncio
from pathlib import Path
import tempfile

from playwright.async_api import async_playwright


HERE = Path(__file__).resolve().parent
VIDEO = "itCWAiMWBgM"
ORIGINAL = "BV1NGZtBwELa"
REPOST = "BV1HEf2YWEvs"
WATCH = f"https://www.youtube.com/watch?v={VIDEO}"


async def fixture_page(route):
    if route.request.url == WATCH:
        await route.fulfill(content_type="text/html", body=f"""
            <html><head><title>歐洲經濟觀察 - YouTube</title>
            <link rel="canonical" href="{WATCH}"><meta itemprop="datePublished" content="2026-02-03"></head>
            <body><h1 data-title>歐洲經濟觀察</h1><div class="html5-video-container"><video></video></div></body></html>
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
    await bootstrap.wait_for_function("Boolean(chrome.storage?.local)")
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
    await popup.wait_for_function("document.querySelectorAll('#search-list .search-item').length === 2")
    assert await items.first.get_attribute("data-bvid") == ORIGINAL
    await popup.locator("#youtube-creator-btn").click()
    await popup.wait_for_function("document.querySelectorAll('#search-list .search-item').length === 1")
    assert await items.first.get_attribute("data-bvid") == ORIGINAL

    async def send(message):
        return await popup.evaluate("(message) => chrome.runtime.sendMessage(message)", message)

    reference = dict(type="findYouTubeDanmakuMatch", videoId=VIDEO, title="欧洲经济观察",
                     author="小林说", duration=100, published="2026-02-03")
    selected = (await send(reference))["selected"]
    assert (selected["bvid"], selected["page"]) == (ORIGINAL, 2), selected
    download = dict(type="downloadDanmaku", youtubeVideoId=VIDEO, youtubeVideoDuration=100)
    response = await send(dict(download, bvid=ORIGINAL, matchInfo=dict(source="youtube-multifactor-auto", page=2)))
    assert response["success"], response
    assert await worker.evaluate("segmentCids") == ["22"]
    manual = await send(dict(download, bvid=REPOST, matchInfo=dict(source="youtube-title-manual")))
    assert manual["success"], manual
    await popup.evaluate("(id) => chrome.storage.local.remove(id)", VIDEO)
    remembered = (await send(reference))["selected"]
    assert remembered["remembered"] and remembered["bvid"] == REPOST
    assert (await send(dict(type="resetYouTubeSource", videoId=VIDEO)))["success"]
    assert (await send(reference))["selected"]["bvid"] == ORIGINAL
    print("PASS Chromium MV3 popup search, creator archive, sponsored P2 CID, remembered source and reset")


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
