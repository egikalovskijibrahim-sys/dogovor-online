"""Run after npm run build and npm start. Requires Python playwright and Chromium."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os, re, zipfile
base=os.getenv('BASE_URL','http://127.0.0.1:3100')
out=Path(os.getenv('TEST_OUTPUT','/tmp/dogovor-test'))
out.mkdir(parents=True,exist_ok=True)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1440,'height':1000},device_scale_factor=1,accept_downloads=True)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(base);page.wait_for_load_state('networkidle');page.screenshot(path=str(out/'home.png'),full_page=False)
    assert page.get_by_role('heading',level=1).count()==1
    page.get_by_role('link',name='Выбрать шаблон',exact=True).click()
    page.wait_for_url('**/templates')
    page.get_by_role('searchbox').fill('несуществующий договор')
    assert page.get_by_text('Ничего не найдено').is_visible()
    page.get_by_role('button',name='Сбросить фильтры').click()
    assert page.locator('.catalog-grid .template-card').count()==10
    page.get_by_role('button',name='Услуги и работы',exact=True).click()
    assert page.locator('.catalog-grid .template-card').count()==3
    page.get_by_role('button',name='Все',exact=True).click()
    page.screenshot(path=str(out/'catalog.png'),full_page=False)
    page.get_by_role('searchbox').fill('оказания услуг')
    page.get_by_role('link',name=re.compile('Договор оказания услуг')).click()
    page.wait_for_url('**/okazanie-uslug')
    page.get_by_role('button',name='Продолжить').click()
    assert page.locator('.field-error').count()==2
    page.locator('#number').fill('42')
    page.locator('#city').fill('Казань')
    page.locator('#date').fill('2026-12-25')
    page.get_by_role('button',name='Продолжить').click()
    page.locator('#party1').fill('Иванов Иван Иванович')
    page.locator('#party2').fill('Петров Пётр Петрович')
    page.get_by_role('button',name='Продолжить').click()
    page.locator('#subject').fill('Разработка дизайна сайта')
    page.locator('#price').fill('30 000')
    page.locator('#term').fill('До 31 января 2027')
    page.locator('#payment').select_option('50% до начала и 50% после приёмки')
    page.locator('#acceptance').select_option('Акт оказанных услуг')
    page.locator('#extra').fill('Два раунда правок.')
    assert 'Разработка дизайна сайта' in page.locator('.preview-paper').inner_text()
    page.evaluate('window.scrollTo(0,0)');page.wait_for_timeout(350);page.screenshot(path=str(out/'builder.png'),full_page=True)
    page.get_by_role('button',name='Продолжить').click()
    assert page.get_by_text('Ваш черновик готов').is_visible()
    for fmt,label in [('pdf','Скачать PDF'),('docx','Скачать Word')]:
        with page.expect_download(timeout=60000) as info:
            page.get_by_role('button',name=re.compile(label)).click()
        download=info.value
        download.save_as(str(out/('test.'+fmt)))
        assert (out/('test.'+fmt)).stat().st_size>1000
        page.wait_for_function("!document.querySelector('.download-option').disabled")
    assert 'Два раунда правок' in zipfile.ZipFile(out/'test.docx').read('word/document.xml').decode()
    page.get_by_role('button',name='Заполнить заново').click()
    page.get_by_role('button',name='Очистить',exact=True).last.click()
    assert page.locator('#city').input_value()==''
    mobile=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,device_scale_factor=1)
    mobile.goto(base);mobile.wait_for_load_state('networkidle');mobile.screenshot(path=str(out/'mobile.png'),full_page=True)
    assert mobile.evaluate('document.documentElement.scrollWidth===window.innerWidth')
    mobile.get_by_role('button',name='Открыть меню').click()
    mobile.get_by_role('link',name='Шаблоны',exact=True).click()
    mobile.wait_for_url('**/templates')
    assert mobile.locator('.template-card').count()==10
    mobile.locator('.template-card').first.click()
    mobile.get_by_role('button',name='Показать предпросмотр').click()
    assert mobile.locator('.preview-paper').is_visible()
    assert not errors, errors
    browser.close()
print('PASS: desktop, mobile, search, filters, validation, live preview, PDF/DOCX download, reset.')
