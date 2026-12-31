"""Run after building. Serve only synthetic responses to an isolated browser."""
from pathlib import Path
import time
import json
from playwright.sync_api import sync_playwright

dist = Path(__file__).parent / 'dist'
state = dict(user=dict(username='admin',owner=True), config=dict(xpCurvePreset='lurkr', prefix='!', updatedAt=1,
    currencyName='Linh thạch', disabledCommands='[]'),
    status=dict(stamp=int(time.time()*1000), commands='[{"name":"ping","description":"Kiểm tra"}]', applied='1'),
    stats=dict(members=125, coins=2048), recent=[])
person=dict(id='10000000000000000',name='Minh Anh',username='minhanh',color='#eab456',avatar='data:,',bot=False,joined=1800000000000,created=1700000000000,roles=[],level=17)
detail=dict(profile=person,owner=True,c=dict(level=17,updatedAt=1),w=None,roles=[],items=[],shop=[],effects=[],transactions=[],cfg={},realm='Thử nghiệm',floor=0,next=100)
gradient=dict(person,id='10000000000000002',name='Sky',secondary='#0033ff')
holo=dict(gradient,id='10000000000000003',name='Nova',tertiary='#ff00ff')
writes = []
imports = []
values=dict(xp=0,level=0,messages=0,voice=0)
sample=dict(id='10000000000000001',before=values,after=dict(values,xp=120,level=1),present=True,state='ready',sourceXp=120)
run=dict(id='test',actor='owner',phase='apply',cursor=0,total=1,stamp=1,applied=0,skipped=0,errors=0,restored=0,pendingRoles=0,failedRoles=0,options=json.dumps(dict(source='Cakey',merge='higher',xp=True,method='raw')))

def mock(route):
    url = route.request.url.split('?')[0].removeprefix('https://example.invalid/')
    if url == 'api/save':
        writes.append(route.request.post_data_json)
        route.fulfill(json=dict(changed=True))
    elif url=='api/member' and route.request.method=='POST':
        writes.append(route.request.post_data_json)
        route.fulfill(json=dict(job='test'))
    elif url=='api/imports':
        if route.request.method=='GET':
            route.fulfill(json=dict(run=run,rows=[sample],failedRoles=[]) if '?id=' in route.request.url else [run])
            return
        body=route.request.post_data_json
        imports.append(body)
        if body['action']=='preview':
            route.fulfill(json=dict(rows=[sample],key='fake',preset='mee6'))
        else:
            if body['action']=='start':
                run.update(phase='apply',cursor=0)
            elif body['action']=='step':
                run.update(phase='done',cursor=1,applied=1)
            route.fulfill(json=run)
    elif url=='api/realms':
        route.fulfill(json=dict(version=1,policy=dict(master=False,shop=False,panel=False,member=False,cultivation=False),
            preset='lurkr',catalog=[dict(id='20000000000000001',name='Ngọc',editable=True,protected=False,color='#56cc91')],
            setup=dict(mortal=None,realms=[],stages=[dict(name=n,roleId=None) for n in ['Sơ kỳ','Trung kỳ','Hậu kỳ','Đại viên mãn']]),
            players=[dict(id=person['id'],name='Minh Anh',roles=[],level=2,xp=300)],pending=0,failed=0))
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
            if tab=='Cấu hình':
                page.get_by_role('button',name='Tu vi',exact=True).click()
                editor = page.locator('.curve-editor')
                editor.get_by_text('Tùy chỉnh',exact=True).click()
                assert editor.locator('input').nth(1).input_value()=='-100'
                editor.get_by_text('Tổng XP đạt cấp').click()
                editor.get_by_text('Cấp 10 · 11.250 XP').wait_for()
                editor.locator('input').first.fill('0')
                assert editor.get_by_role('button',name='Lưu công thức').is_disabled()
                editor.locator('input').first.fill('200')
                assert editor.get_by_role('button',name='Lưu công thức').is_enabled()
                assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                editor.get_by_role('button',name='Lưu công thức').click()
                page.wait_for_function("!document.querySelector('.curve-save').disabled")
                assert writes[-1]['value']=='custom:200,-100,50'
                page.get_by_role('button',name='Chung',exact=True).click()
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
        page.locator('nav').get_by_text('Tu vi & Role').click()
        page.get_by_text('Đang khóa toàn bộ role').wait_for()
        page.get_by_text('Quản lý khóa').click()
        assert page.get_by_role('switch').count()==5
        assert page.get_by_role('switch').first.get_attribute('aria-checked')=='false'
        page.get_by_role('button',name='Cảnh giới',exact=True).click()
        page.get_by_text('Thêm cảnh giới',exact=True).click()
        page.get_by_label('Tên đại cảnh giới').fill('Luyện Khí')
        page.get_by_label('Cấp kết thúc').fill('10')
        page.get_by_label('Role đại cảnh giới').select_option('20000000000000001')
        handles=page.get_by_role('slider')
        assert [h.input_value() for h in handles.all()]==['3','6','9']
        handles.first.press('ArrowRight')
        assert handles.first.input_value()=='4'
        page.get_by_text('Chia đều lại').click()
        assert handles.first.input_value()=='3'
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.get_by_text('Xem trước',exact=True).click()
        page.get_by_text('Luyện Khí Sơ kỳ',exact=True).wait_for()
        assert page.get_by_text('Xác nhận đồng bộ role').is_disabled()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.locator('nav').get_by_text('Nhập dữ liệu').click()
        page.locator('input[type=file]').set_input_files(dict(name='sample.csv',mimeType='text/csv',
            buffer='\ufeffID,GuildID,UserID,XP,Messages,VoiceMinutes,Username,Avatar\r\n12,test,10000000000000001,120,5,3,"a,b",'.encode()))
        page.locator('select').filter(has=page.locator('option[value=tiers]')).select_option('tiers')
        page.get_by_text('Thêm mốc',exact=True).wait_for()
        page.get_by_text('Xem trước',exact=True).click()
        page.get_by_text('4 · Xác nhận nhập').wait_for()
        assert imports[-1]['input']==[dict(id=sample['id'],guild='test',xp='120')]
        assert imports[-1]['options']['method']=='tiers'
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.get_by_text('4 · Xác nhận nhập').click()
        page.get_by_text('Hoàn tác',exact=True).wait_for()
        assert [x['action'] for x in imports[-3:]]==['preview','start','step']
        page.get_by_text('Nhập từ tệp',exact=True).click()
        page.get_by_label('Nguồn dữ liệu').select_option('JSON')
        page.locator('input[type=file]').set_input_files(dict(name='sample.json',mimeType='application/json',
            buffer=b'[{"UserID":"10000000000000001","XP":120}]'))
        page.get_by_text('Xem trước',exact=True).click()
        page.get_by_text('4 · Xác nhận nhập').wait_for()
        assert imports[-1]['input']==[dict(id=sample['id'],xp='120')]
        page.close()
    browser.close()
assert [x.get('key', x.get('kind')) for x in writes]==['wallet','xpCurvePreset','prefix','disabledCommands']*2
print('OK desktop + mobile')
