"""Responsive design smoke test; captures both colour modes without personal data."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

BASE=os.getenv('BASE_URL','http://127.0.0.1:3101/dogovor-online').rstrip('/')
OUT=Path(os.getenv('TEST_OUTPUT','/tmp/dogovor-editor-test'))/'design-review'
OUT.mkdir(parents=True,exist_ok=True)

def verify(page, label):
    page.evaluate("document.fonts.ready")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), label
    expect(page.get_by_role('heading',level=1)).to_have_count(1)
    page.screenshot(path=OUT/(label+'.png'), animations='disabled')

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,args=['--no-sandbox','--disable-dev-shm-usage'])
    for width,height in [(320,720),(390,844),(768,1024),(1024,900),(1440,960)]:
        for theme in ('light','dark'):
            context=browser.new_context(viewport={'width':width,'height':height},device_scale_factor=1,is_mobile=width<600,has_touch=width<600)
            context.add_init_script("localStorage.setItem('dogovor-online-theme','"+theme+"')")
            page=context.new_page()
            errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            prefix=f'{width}-{theme}'
            page.goto(BASE+'/',wait_until='networkidle')
            expect(page.locator('html')).to_have_attribute('data-theme',theme)
            expect(page.get_by_role('searchbox',name='Найти договор')).to_be_visible()
            verify(page,prefix+'-home')
            page.get_by_role('searchbox',name='Найти договор').fill('ДКП авто')
            page.get_by_role('button',name='Найти',exact=True).click()
            search=page.get_by_role('searchbox',name='Поиск по названию договора')
            expect(search).to_have_value('ДКП авто')
            category=page.get_by_role('button',name='Транспорт',exact=False)
            expect(category).to_have_attribute('aria-expanded','true')
            category.click()
            expect(category).to_have_attribute('aria-expanded','false')
            category.click()
            expect(category).to_have_attribute('aria-expanded','true')
            verify(page,prefix+'-catalog-filter')
            page.get_by_role('button',name='Очистить поиск').click()
            expect(page.get_by_text('Найдено: 410 из 410')).to_be_visible()
            verify(page,prefix+'-catalog')
            if width<=960:
                page.get_by_role('button',name='Открыть меню').click()
            page.get_by_role('navigation',name='Главная навигация').get_by_role('link',name='Мои документы').click()
            expect(page.get_by_role('heading',level=1)).to_have_text('Мои документы')
            counter=page.locator('.cabinet-head .cabinet-count')
            expect(counter).to_be_visible()
            assert counter.evaluate("""el => {
                const box=el.getBoundingClientRect();
                const head=el.closest('.cabinet-head').getBoundingClientRect();
                const text=el.querySelector('span').getBoundingClientRect();
                return box.left>=head.left-1 && box.right<=Math.min(innerWidth,head.right)+1 &&
                       text.right<=box.right+1 && el.scrollWidth<=el.clientWidth+1;
            }"""), (prefix,'document counter clipped')
            verify(page,prefix+'-cabinet')
            page.get_by_role('link',name='Облачный кабинет').click()
            expect(page.get_by_role('heading',level=1)).to_have_text('Аккаунт и сотрудники')
            verify(page,prefix+'-account')
            page.goto(BASE+'/templates/kuplya-prodazha-avto/',wait_until='networkidle')
            expect(page.locator('.contract-paper')).to_be_visible()
            verify(page,prefix+'-editor')
            assert not errors,(prefix,errors)
            context.close()
            print('PASS',prefix,flush=True)
    browser.close()
print('PASS: 10 viewport/theme combinations, 60 product screenshots')
