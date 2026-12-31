"""Run after building. Serve only synthetic responses to an isolated browser."""
from pathlib import Path
import time
from playwright.sync_api import sync_playwright

dist = Path(__file__).parent / 'dist'
state = dict(user=dict(username='admin'), config=dict(prefix='!', updatedAt=1,
    currencyName='Linh thạch', disabledCommands='[]'),
    status=dict(stamp=int(time.time()*1000), commands='[{"name":"ping","description":"Kiểm tra"}]', applied='1'),
    stats=dict(members=125, coins=2048), recent=[])
writes = []

def mock(route):
    url = route.request.url.split('?')[0].removeprefix('https://example.invalid/')
    if url == 'api/save':
        writes.append(route.request.post_data_json)
        route.fulfill(json=dict(changed=True))
    elif url.startswith('api/'):
        route.fulfill(json={'api/state':state, 'api/member':dict(level=17)}.get(url, []))
    elif url.startswith('assets/') or not url:
        route.fulfill(path=dist / (url or 'index.html'))
    else:
        route.abort()

with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', headless=True, args=["--disable-gpu"])
    for width in [390, 1360]:
        page = browser.new_page(viewport={'width':width, 'height':850})
        page.set_default_timeout(15000)
        page.route('**/*',mock)
        page.on('dialog',lambda dialog: dialog.accept())
        page.goto('https://example.invalid/')
        page.get_by_text('Hồ sơ tu luyện').wait_for()
        for tab in ['Thành viên','Cấu hình','Lệnh','Lịch sử']:
            page.locator('nav').get_by_text(tab, exact=True).click()
            page.get_by_role('heading',name=tab,exact=True).wait_for()
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), tab
            if tab=='Thành viên':
                page.get_by_placeholder('Discord ID').fill('10000000000000000')
                page.get_by_text('Tra cứu',exact=True).click()
                page.get_by_text('17',exact=True).wait_for()
            if tab=='Cấu hình':
                page.locator('#prefix').fill('?')
                page.get_by_text('Lưu',exact=True).first.click()
            if tab=='Lệnh':
                page.get_by_role('switch').click()
        page.get_by_text('Chưa có thay đổi.').wait_for()
        page.close()
    browser.close()
assert [x['key'] for x in writes]==['prefix','disabledCommands']*2
print('OK desktop + mobile')
