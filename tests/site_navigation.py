"""Desktop and mobile homepage/catalog navigation and theme regression."""
import os,re
from playwright.sync_api import sync_playwright,expect
BASE=os.environ.get('BASE_URL','http://127.0.0.1:3101/dogovor-online').rstrip('/')
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,args=['--no-sandbox','--disable-dev-shm-usage'])
    for viewport in [{'width':1440,'height':900},{'width':390,'height':844}]:
        page=browser.new_page(viewport=viewport,is_mobile=viewport['width']<600,has_touch=viewport['width']<600)
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(BASE+'/')
        expect(page.get_by_role('heading',level=1)).to_have_count(1)
        page.get_by_role('searchbox',name='Найти договор').fill('ДКП авто')
        page.get_by_role('button',name='Найти',exact=True).click()
        expect(page).to_have_url(re.compile(r'/templates/\?q='))
        search=page.get_by_role('searchbox',name='Поиск по названию договора')
        expect(search).to_have_value('ДКП авто')
        expect(page.get_by_role('link',name=re.compile('Договор купли-продажи автомобиля'))).to_be_visible()
        category=page.locator('section.catalog-category-section').filter(has=page.get_by_role('button',name=re.compile('Транспорт'))).get_by_role('button',name=re.compile('Транспорт'))
        expect(category).to_have_attribute('aria-expanded','true')
        category.click()
        expect(category).to_have_attribute('aria-expanded','false')
        category.click()
        expect(category).to_have_attribute('aria-expanded','true')
        page.reload()
        expect(search).to_have_value('ДКП авто')
        # A common inflection must find the same storage templates, without duplicate cards.
        search.fill('хранение')
        page.wait_for_function("document.querySelectorAll('.catalog-grid a').length >= 30")
        storage_links=sorted(page.locator('.catalog-grid a').evaluate_all("(els)=>els.map(e=>e.getAttribute('href'))"))
        expect(page.get_by_role('heading',level=3,name='Договор хранения',exact=True)).to_have_count(1)
        assert not any(link.endswith('/dogovor-hraneniya/') for link in storage_links),storage_links
        search.fill('хранения')
        page.wait_for_function("document.querySelectorAll('.catalog-grid a').length >= 30")
        assert sorted(page.locator('.catalog-grid a').evaluate_all("(els)=>els.map(e=>e.getAttribute('href'))"))==storage_links
        search.fill('субподряд')
        expect(page.get_by_role('heading',level=3,name='Договор субподряда',exact=True)).to_be_visible()
        search.fill('несуществующий договор')
        expect(page.get_by_role('heading',name='Ничего не найдено')).to_be_visible()
        page.get_by_role('button',name='Сбросить фильтры').click()
        expect(page.locator('.catalog-count')).to_contain_text('810 из 810')
        page.get_by_role('button',name='Включить тёмную тему').click()
        expect(page.locator('html')).to_have_attribute('data-theme','dark')
        page.reload()
        expect(page.locator('html')).to_have_attribute('data-theme','dark')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),viewport
        if viewport['width']<600: page.get_by_role('button',name='Открыть меню').click()
        page.get_by_role('navigation',name='Главная навигация').get_by_role('link',name='Мои документы').click()
        expect(page.get_by_role('heading',level=1)).to_have_text('Мои документы')
        expect(page.get_by_role('link',name='Облачный кабинет')).to_be_visible()
        page.get_by_role('link',name='Облачный кабинет').click()
        expect(page.get_by_role('heading',level=1)).to_have_text('Аккаунт и сотрудники')
        assert not errors,errors
        page.close()
    browser.close()
print('PASS: desktop/mobile home search, catalog, theme persistence and navigation')
