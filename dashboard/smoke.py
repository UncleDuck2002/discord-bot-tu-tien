"""Run after building. Serve only synthetic responses to an isolated browser."""
from pathlib import Path
import time
from playwright.sync_api import sync_playwright

dist = Path(__file__).parent / 'dist'
state = dict(user=dict(username='admin'), config=dict(prefix='!', updatedAt=1,
    currencyName='Linh thạch', disabledCommands='[]'),
    status=dict(stamp=int(time.time()*1000), commands='[{"name":"ping","description":"Kiểm tra"}]', applied='1'),
    stats=dict(members=125, coins=2048), recent=[])
person=dict(id='10000000000000000',name='Minh Anh',username='minhanh',color='#eab456',avatar='data:,',bot=False,joined=1800000000000,created=1700000000000,roles=[],level=17)
detail=dict(profile=person,owner=True,c=dict(level=17,updatedAt=1),w=None,roles=[],items=[],shop=[],effects=[],transactions=[],cfg={},realm='Thử nghiệm',floor=0,next=100)
gradient=dict(person,id='10000000000000002',name='Sky',secondary='#0033ff')
holo=dict(gradient,id='10000000000000003',name='Nova',tertiary='#ff00ff')
writes = []

def mock(route):
    url = route.request.url.split('?')[0].removeprefix('https://example.invalid/')
    if url == 'api/save':
        writes.append(route.request.post_data_json)
        route.fulfill(json=dict(changed=True))
    elif url=='api/member' and route.request.method=='POST':
        writes.append(route.request.post_data_json)
        route.fulfill(json=dict(job='test'))
    elif url.startswith('api/'):
        route.fulfill(json={'api/state':state, 'api/members':dict(total=4,rows=[person,gradient,holo,dict(person,id='10000000000000001',name='An',color=None)]), 'api/member':detail}.get(url, []))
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
        picker = page.get_by_label('Giao diện', exact=True)
        assert picker.input_value() == 'system'
        def background():
            return page.evaluate('getComputedStyle(document.body).backgroundColor')
        page.emulate_media(color_scheme='light')
        light = background()
        page.emulate_media(color_scheme='dark')
        dark = background()
        assert dark != light
        picker.select_option('light')
        assert background() == light
        picker.select_option('dark')
        page.emulate_media(color_scheme='light')
        page.reload()
        page.get_by_text('Hồ sơ tu luyện').wait_for()
        assert picker.input_value() == 'dark' and background() == dark
        if width == 1360:
            picker.select_option('system')
            assert background() == light
        for tab in ['Thành viên','Cấu hình','Lệnh','Lịch sử']:
            page.locator('nav').get_by_text(tab, exact=True).click()
            page.get_by_role('heading',name=tab,exact=True).wait_for()
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), tab
            if tab=='Thành viên':
                colored = page.get_by_text('Minh Anh',exact=True)
                assert colored.evaluate('el => getComputedStyle(el).color') == 'rgb(234, 180, 86)'
                default_color = page.get_by_text('An',exact=True).evaluate('el => getComputedStyle(el).color')
                assert default_color == page.evaluate('getComputedStyle(document.body).color')
                sky=page.get_by_text('Sky',exact=True)
                nova=page.get_by_text('Nova',exact=True)
                assert 'rgb(0, 51, 255)' in sky.evaluate('el => getComputedStyle(el).backgroundImage')
                assert 'rgb(255, 0, 255)' in nova.evaluate('el => getComputedStyle(el).backgroundImage')
                page.emulate_media(reduced_motion='reduce')
                assert nova.evaluate('el => getComputedStyle(el).animationName')=='none'
                colored.click()
                page.get_by_text('Reset dữ liệu cá nhân',exact=True).wait_for()
                for label in ['Tu luyện','Túi đồ','Role Discord','Kinh tế']:
                    page.locator('.details footer').get_by_text(label,exact=True).click()
                    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), label
                page.locator('input[name=amount]').fill('3')
                page.get_by_text('Lưu thay đổi',exact=True).click()
                page.get_by_text('Đã gửi yêu cầu.',exact=False).wait_for()
                page.locator('a.back').click()
                page.get_by_text('Minh Anh',exact=True).wait_for()
            if tab=='Cấu hình':
                page.locator('#prefix').fill('?')
                page.get_by_text('Lưu',exact=True).first.click()
            if tab=='Lệnh':
                page.get_by_role('switch').click()
        page.get_by_text('Chưa có thay đổi.').wait_for()
        page.close()
    browser.close()
assert [x.get('key', x.get('kind')) for x in writes]==['wallet','prefix','disabledCommands']*2
print('OK desktop + mobile')
