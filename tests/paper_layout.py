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
            # Every visible question has concise, non-exported editorial context
            # on the document surface, followed by its selectable clause examples.
            cards=paper.locator('.contract-question:not(.party-question)')
            assert cards.count()>0
            assert cards.locator('.contract-guide-between').count()==cards.count(),(slug,width)
            first=cards.first
            note=first.locator('.contract-guide-between')
            assert note.locator('.contract-hint').evaluate("(el)=>getComputedStyle(el).fontSize")=='16px'
            assert len(note.locator('.contract-hint').inner_text())>=65
            assert note.bounding_box()['y']>=first.locator('.contract-question-controls').bounding_box()['y']+first.locator('.contract-question-controls').bounding_box()['height']-1
            details=note.locator('details')
            details.locator('summary').click()
            expect(details).to_have_attribute('open','')
            expect(details.locator('.contract-example-clause').first).to_be_visible()
            assert '[[field:' not in details.inner_text()
            assert_no_overflow(page)
            details.locator('summary').click()
            if slug in ('zaim','procentny-zaim','besprocentny-zaim'):
                loan=paper.locator('#choice_loan_transfer')
                visible=loan.locator('label.contract-option:visible')
                assert visible.all_inner_texts()==['Наличными деньгами','Безналичный перевод','Свой вариант']
                assert loan.locator('label.contract-option').count()==4
                loan.locator('.contract-more-options').click()
                assert visible.count()==4
                loan.locator('.contract-more-options').click()
                assert visible.count()==3
                page.locator('#status1 label.contract-option').first.click()
                page.locator('#status2 label.contract-option').first.click()
                assert 'с одной стороны, и' in paper.locator('#party-section-1 .contract-party-text').inner_text()
                assert 'с другой стороны,' in paper.locator('#party-section-2 .contract-party-text').inner_text()
                loan.locator('label.contract-option').filter(has=page.locator('input[value="Банковский перевод"]')).click()
                clause=loan.locator('.contract-result')
                expect(clause).to_be_visible()
                text=clause.inner_text()
                page.get_by_role('button',name='Подсказки',exact=True).click()
                assert paper.locator('.contract-guide-between').count()==0
                assert clause.inner_text()==text
                page.get_by_role('button',name='Подсказки',exact=True).click()
                expect(loan.locator('.contract-guide-between')).to_be_visible()
                loan.scroll_into_view_if_needed()
                page.screenshot(path=str(OUT/(slug+'-'+str(width)+'.png')),animations='disabled')
                assert_no_overflow(page)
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
