"""Check the shared document surface, visible clause order and mobile readability.
Uses synthetic data only; does not compare proprietary screenshots or legal clauses."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

BASE=os.getenv('BASE_URL','http://127.0.0.1:3101/dogovor-online').rstrip('/')
OUT=Path(os.getenv('TEST_OUTPUT','/tmp/dogovor-editor-test'))/'paper'
OUT.mkdir(parents=True,exist_ok=True)
samples=['kuplya-prodazha-avto','okazanie-uslug','dogovor-arendy-kvartiry','partnerstvo','dogovor-postavki','trudovoy','zaim','procentny-zaim','besprocentny-zaim']
def assert_no_overflow(page):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), page.viewport_size
    assert page.locator('.contract-paper').evaluate("(el)=>el.scrollWidth <= el.clientWidth+2"),page.viewport_size

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,args=['--no-sandbox','--disable-dev-shm-usage'])
    for width,height in [(1440,1100),(390,844),(320,720)]:
        context=browser.new_context(viewport={'width':width,'height':height},is_mobile=width<600,has_touch=width<600)
        page=context.new_page()
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        for slug in samples:
            page.goto(BASE+'/templates/'+slug+'/',wait_until='networkidle')
            page.get_by_text('Черновик сохраняется автоматически').wait_for()
            paper=page.locator('.contract-paper')
            expect(paper).to_have_attribute('data-paper-theme','light')
            assert paper.evaluate("(el)=>getComputedStyle(el).backgroundColor")=='rgb(255, 255, 255)'
            assert 'ContractSerif' in paper.locator('.contract-doc-title h2').evaluate("(el)=>getComputedStyle(el).fontFamily")
            assert paper.locator('.contract-doc-title h2').evaluate("(el)=>getComputedStyle(el).textAlign")=='center'
            assert paper.locator('.contract-doc-title h2').evaluate("(el)=>{const a=el.getBoundingClientRect(), b=el.closest('.contract-paper').getBoundingClientRect();return Math.abs((a.left+a.right-b.left-b.right)/2)<3}")
            assert_no_overflow(page)
            for selector in ['.contract-question legend','.contract-option','.contract-field input','.contract-paragraph']:
                assert paper.locator(selector).first.evaluate("(el)=>getComputedStyle(el).fontSize")=='16px',(slug,width,selector)
            for label in page.locator('#status1 label.contract-option').all():
                assert label.is_visible()
                assert label.evaluate("(el)=>el.scrollWidth<=el.clientWidth+2")
            if slug=='kuplya-prodazha-avto':
                expect(page.locator('#status1 input[value="Физическое лицо"]')).to_be_checked()
                expect(page.locator('#status2 input[value="Физическое лицо"]')).to_be_checked()
                labels=page.locator('#status1 .party-status-label').all_inner_texts()
                assert labels==['Физическое лицо','Индивидуальный предприниматель','Юридическое лицо']
                page.evaluate("window.scrollTo(0,Math.max(0,document.querySelector('.contract-toolbar').getBoundingClientRect().top+window.scrollY-12))")
                page.screenshot(path=str(OUT/f'car-{width}.png'),animations='disabled')
                expect(page.locator('#contract-section-0 h3')).to_have_text('1. Предмет договора')
                expect(page.locator('#contract-section-1 h3')).to_have_text('2. Порядок передачи автомобиля')
                expect(page.locator('#contract-section-2 h3')).to_have_text('3. Стоимость автомобиля')
                def assert_unique_section_numbers():
                    headings=page.locator('.contract-paper section[id^="contract-section-"] > h3').all_inner_texts()
                    assert [int(h.split('.')[0]) for h in headings]==list(range(1,len(headings)+1)),headings
                    expect(page.locator('#contract-section-2 .contract-clause-number').first).to_have_text('3.1. ')
                assert_unique_section_numbers()
                guide=page.locator('#choice_vehicle_encumbrance .contract-guide')
                expect(guide).to_be_visible()
                guide.locator('summary').click()
                expect(guide.locator('details')).to_have_attribute('open','')
                assert_no_overflow(page)
                guide.locator('summary').click()
                expect(page.get_by_role('button',name='Настроить акт приёма-передачи')).to_have_count(1)
                expect(page.get_by_role('button',name='Настроить график платежей')).to_have_count(1)
                mileage=page.locator('#contract-section-0 #choice_mileage')
                mileage.get_by_text('Указывается в договоре',exact=True).click()
                mileage.locator('#mileage_km').fill('123456')
                expect(mileage.locator('.contract-result .contract-clause-number')).to_have_text('1.2. ')
                controls=mileage.locator('.contract-question-controls').bounding_box()
                result=mileage.locator('.contract-result').bounding_box()
                assert result['y']>=controls['y']+controls['height']-1
                assert_no_overflow(page)
                condition=page.locator('#choice_vehicle_condition')
                mileage.get_by_text('Пункт не предусмотрен',exact=True).click()
                expect(mileage.locator('#mileage_km')).to_have_count(0)
                condition.get_by_text('Исправен',exact=True).click()
                expect(condition.locator('.contract-result .contract-clause-number')).to_have_text('1.2. ')
                assert_unique_section_numbers()
                page.locator('#contract-section-1 #choice_transfer').get_by_text('При подписании договора',exact=True).click()
                expect(page.locator('#contract-section-1 #choice_transfer .contract-result .contract-clause-number')).to_have_text('2.1. ')
                assert_unique_section_numbers()
                page.get_by_role('button',name='Включить тёмную тему').click()
                assert paper.evaluate("(el)=>getComputedStyle(el).backgroundColor")=='rgb(255, 255, 255)'
                page.evaluate("window.scrollTo(0,Math.max(0,document.querySelector('.contract-toolbar').getBoundingClientRect().top+window.scrollY-12))")
                page.screenshot(path=str(OUT/f'car-dark-shell-{width}.png'),animations='disabled')
                page.get_by_role('button',name='Светлый лист',exact=True).click()
                expect(paper).to_have_attribute('data-paper-theme','site')
                assert paper.evaluate("(el)=>getComputedStyle(el).backgroundColor")!='rgb(255, 255, 255)'
                assert_no_overflow(page)
                page.get_by_role('button',name='Светлый лист',exact=True).click()
                page.get_by_role('button',name='Включить светлую тему').click()
            assert_no_overflow(page)
        assert not errors,errors
        context.close()
        print(f'PASS paper surface and nine contract families at {width}px',flush=True)
    browser.close()
print('PASS: paper mode, clause number, conditional controls, all three viewports')
