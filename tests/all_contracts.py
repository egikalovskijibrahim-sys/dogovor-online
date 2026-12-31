"""End-to-end smoke: complete, preview and export every configured template.
Uses dummy test values; does not attest legal completeness or equivalence to another service."""
import asyncio, os, re, zipfile, traceback
import fitz
from xml.etree import ElementTree as ET
from pathlib import Path
from playwright.async_api import async_playwright
BASE=os.getenv('BASE_URL','http://127.0.0.1:3101/dogovor-online').rstrip('/')
# Explicit focused smoke list; the default CI still requires the complete catalogue.
selection=os.getenv('SMOKE_TEMPLATE_SLUGS','').strip()
if selection:
    PAGES=selection.split()
    assert len(PAGES)==len(set(PAGES)) and all(re.fullmatch(r'[a-z0-9-]+',slug) for slug in PAGES), 'Invalid smoke selection'
else:
    PAGES=sorted(p.parent.name for p in Path('out/templates').glob('*/index.html'))
    assert len(PAGES)==810
VERIFY_EXPORTS=os.getenv('VERIFY_EXPORTS','1')=='1'
OUT=Path(os.getenv('TEST_OUTPUT','/tmp/dogovor-editor-test'))/'all-contracts'
OUT.mkdir(parents=True,exist_ok=True)
async def main():
    async with async_playwright() as p:
        browser=await p.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,args=['--no-sandbox','--disable-dev-shm-usage'])
        semaphore=asyncio.Semaphore(4)
        async def test(slug):
            async with semaphore:
                page=await browser.new_page(viewport={'width':1440,'height':900},accept_downloads=True)
                if os.getenv('BLOCK_CLOUD_API')=='1':
                    # Published-site QA runs as a guest, with no cloud requests.
                    await page.route('https://*.supabase.co/**',lambda route: route.abort())
                errors=[]
                page.on('pageerror',lambda e:errors.append(str(e)))
                try:
                    await page.goto(BASE+'/templates/'+slug+'/',wait_until='domcontentloaded')
                    await page.get_by_text('Черновик сохраняется автоматически').wait_for(timeout=15000)
                    questions=page.locator('.contract-question:not(.party-question)')
                    count=await questions.count()
                    assert count>0 and await questions.locator('.contract-guide-between .contract-hint').count()==count, 'Missing question context'
                    assert await questions.locator('label.contract-option[hidden]').count()==0, 'Hidden options'
                    assert await questions.locator('.contract-more-options').count()==0, 'Extra answer gate'
                    context=' '.join((await questions.first.locator('.contract-guide-between .contract-hint').inner_text()).split())
                    assert len(context)>=65
                    for side in (1,2):
                        physical=page.locator('#status'+str(side)).get_by_text('Физическое лицо',exact=True)
                        if await physical.count():await physical.click()
                        else:await page.locator('#status'+str(side)+' label.contract-option').first.click()
                        await page.locator('#party'+str(side)).fill('Участник '+str(side))
                    for _ in range(100):
                        q=page.locator('.contract-question:not(.party-question):not(.answered)')
                        if not await q.count(): break
                        await q.first.locator('label.contract-option').first.click()
                    else: raise AssertionError('Unresolved question loop')
                    inputs=page.locator('.contract-paper .contract-field input, .contract-paper .contract-field textarea, .contract-paper .contract-field select, .contract-paper .contract-table-editor input')
                    for f in await inputs.all():
                        if not await f.is_visible() or not await f.is_enabled() or await f.input_value(): continue
                        # Regression: optional details must not leave a dangling dash in a unilateral form.
                        if slug=='raspiska-dolga' and await f.get_attribute('id') in ('passport2','address2','requisites2'): continue
                        if await f.evaluate('(el)=>el.tagName')=='SELECT':
                            await f.select_option(index=1)
                        elif await f.get_attribute('inputmode') in ('decimal','numeric'):
                            await f.fill('2')
                        elif await f.get_attribute('type')=='date':
                            await f.fill('2026-12-27')
                        else:
                            await f.fill('Тестовые сведения '+str(await f.get_attribute('id')))
                    await page.wait_for_timeout(300)
                    progress = await page.locator('.contract-progress-top b').inner_text()
                    if progress != '100%':
                        progress_card = page.locator('.contract-progress')
                        summary = await progress_card.inner_text()
                        unresolved_fields = await progress_card.get_attribute('data-unresolved-fields')
                        unresolved_values = await progress_card.get_attribute('data-unresolved-values')
                        empty_fields = await page.locator('.contract-paper .contract-field input, .contract-paper .contract-field textarea, .contract-paper .contract-field select, .contract-paper .contract-table-editor input').evaluate_all(
                            "(els)=>els.filter(el=>!el.disabled && el.getAttribute('type')!=='hidden' && !String(el.value||'').trim()).map(el=>({id:el.id,label:el.getAttribute('aria-label')||el.getAttribute('placeholder')||'',tag:el.tagName})).slice(0,40)"
                        )
                        pending = await page.locator('.contract-question:not(.party-question):not(.answered)').evaluate_all(
                            "(els)=>els.map(el=>({id:el.id,text:(el.innerText||'').slice(0,140)})).slice(0,30)"
                        )
                        raise AssertionError(f'Progress {progress}; sidebar={summary!r}; unresolved_fields={unresolved_fields!r}; unresolved_values={unresolved_values!r}; empty_fields={empty_fields!r}; pending={pending!r}')
                    await page.get_by_role('button',name='Предпросмотр').click()
                    final=page.locator('.contract-final')
                    await final.wait_for(timeout=5000)
                    text=await final.inner_text()
                    assert '[[field:' not in text and '[[choice:' not in text and 'Участник 1' in text and 'Участник 2' in text
                    assert context not in ' '.join(text.split()) and 'Как выбрать ответ' not in text and 'Формулировки для разных ответов' not in text, 'Editor-only context in preview'
                    if slug=='raspiska-dolga':
                        assert 'Передавшее лицо: Участник 2.' in text
                        assert '— .' not in text, 'Dangling dash before punctuation'
                    if VERIFY_EXPORTS or slug=='raspiska-dolga':
                        for ext,label in [('docx','Word (DOCX)'),('pdf','PDF')]:
                            async with page.expect_download(timeout=30000) as event:
                                await page.locator('.contract-download').get_by_role('button',name=label,exact=True).click()
                            file=OUT/(slug+'.'+ext)
                            await (await event.value).save_as(file)
                            assert file.stat().st_size>1000
                            if ext=='docx':
                                with zipfile.ZipFile(file) as z:
                                    assert z.testzip() is None
                                    xml=ET.fromstring(z.read('word/document.xml'))
                                    doc=' '.join(xml.itertext())
                                    assert 'Участник 1' in doc and 'Участник 2' in doc
                                    if slug=='raspiska-dolga':
                                        assert 'Передавшее лицо: Участник 2.' in doc and '— .' not in doc
                                    assert '[[field:' not in doc and '[[choice:' not in doc
                                    assert context not in ' '.join(doc.split()) and 'Как выбрать ответ' not in doc and 'Формулировки для разных ответов' not in doc, 'Editor-only context in Word'
                            else:
                                assert file.read_bytes().startswith(b'%PDF')
                                with fitz.open(file) as pdf:
                                    body=' '.join(' '.join(p.get_text() for p in pdf).split())
                                assert context not in body and 'Как выбрать ответ' not in body and 'Формулировки для разных ответов' not in body, 'Editor-only context in PDF'
                    # Every template must also handle a custom clause and its omission.
                    # Select a visible optional final-stage question without changing
                    # the primary scenario files used for the cross-format audit.
                    await page.get_by_role('button',name='Редактировать',exact=True).click()
                    eligible=page.locator('.contract-question[id^="choice_final_"]').filter(
                        has=page.get_by_text('Свой вариант',exact=True)).filter(
                        has=page.locator('input[value="Не включать условие"]'))
                    if not await eligible.count() and await page.get_by_role('button',name='Доп. настройки',exact=True).count():
                        await page.get_by_role('button',name='Доп. настройки',exact=True).click()
                    assert await eligible.count(), 'No editable optional final-stage clause'
                    question=eligible.last
                    question_id=await question.get_attribute('id')
                    question=page.locator('#'+question_id)
                    marker='Проверочное индивидуальное условие исключения'
                    await question.get_by_text('Свой вариант',exact=True).click()
                    await question.locator('textarea.contract-custom').fill(marker)
                    assert await page.locator('.contract-progress-top b').inner_text()=='100%'
                    await page.get_by_role('button',name='Предпросмотр').click()
                    assert marker in await final.inner_text(), 'Custom clause missing'
                    await page.get_by_role('button',name='Редактировать',exact=True).click()
                    await question.locator('label.contract-option').filter(has=page.locator('input[value="Не включать условие"]')).click()
                    assert await question.locator('textarea.contract-custom').count()==0
                    assert await page.locator('.contract-progress-top b').inner_text()=='100%'
                    await page.get_by_role('button',name='Предпросмотр').click()
                    assert marker not in await final.inner_text(), 'Omitted custom clause leaked'
                    # Cross-template role regression: hidden data from the
                    # previous physical-person status must never be included
                    # once an organization is chosen. Exercise every route.
                    await page.get_by_role('button',name='Редактировать',exact=True).click()
                    if slug=='razdel-imushchestva':
                        # A marital-property agreement is between natural persons.
                        for side in (1,2):
                            assert await page.locator('#status'+str(side)+' label.contract-option').count()==1
                            assert await page.locator('#status'+str(side)).get_by_text('Физическое лицо',exact=True).is_visible()
                        await page.get_by_role('button',name='Предпросмотр').click()
                        assert 'нотариальному удостоверению' in await final.inner_text()
                        assert not errors,errors
                        print('PASS',slug,flush=True)
                        return None
                    if await page.locator('#passport1').count():
                        await page.locator('#passport1').fill('Проверка скрытого паспорта')
                    await page.locator('#status1').get_by_text('Юридическое лицо',exact=True).click()
                    assert await page.locator('#passport1').count()==0
                    await page.locator('#representative1').fill('Уникальный представитель организации')
                    await page.locator('#authority1').fill('Уникальное основание полномочий')
                    # Changing status can introduce further active choices,
                    # e.g. tax treatment or transaction-party assurances.
                    for _ in range(100):
                        pending=page.locator('.contract-question:not(.party-question):not(.answered)')
                        if not await pending.count():break
                        await pending.first.locator('label.contract-option').first.click()
                    else:raise AssertionError('Role switch left unresolved questions')
                    for f in await page.locator('.contract-paper .contract-field input, .contract-paper .contract-field textarea, .contract-paper .contract-field select, .contract-paper .contract-table-editor input').all():
                        if not await f.is_visible() or not await f.is_enabled() or await f.input_value():continue
                        if await f.evaluate('(el)=>el.tagName')=='SELECT':await f.select_option(index=1)
                        elif await f.get_attribute('inputmode') in ('decimal','numeric'):await f.fill('2')
                        elif await f.get_attribute('type')=='date':await f.fill('2026-12-27')
                        else:await f.fill('Согласованные сведения')
                    assert await page.locator('.contract-progress-top b').inner_text()=='100%'
                    await page.get_by_role('button',name='Предпросмотр').click()
                    text=await final.inner_text()
                    assert 'Уникальный представитель организации' in text
                    assert 'Проверка скрытого паспорта' not in text
                    await page.get_by_role('button',name='Редактировать',exact=True).click()
                    restore=page.locator('#status1 label.contract-option').filter(has=page.locator('input[value="Физическое лицо"]'))
                    if not await restore.count():restore=page.locator('#status1 label.contract-option').filter(has=page.locator('input[value="Индивидуальный предприниматель"]'))
                    await restore.click()
                    assert await page.locator('#representative1').count()==0 and await page.locator('#authority1').count()==0
                    # Previously active and retained physical-person fields
                    # should restore without requiring a second entry.
                    for _ in range(100):
                        pending=page.locator('.contract-question:not(.party-question):not(.answered)')
                        if not await pending.count():break
                        await pending.first.locator('label.contract-option').first.click()
                    else:raise AssertionError('Role restore left unresolved questions')
                    assert await page.locator('.contract-progress-top b').inner_text()=='100%'
                    await page.get_by_role('button',name='Предпросмотр').click()
                    assert 'Уникальный представитель организации' not in await final.inner_text()
                    assert not errors,errors
                    print('PASS',slug,flush=True)
                    return None
                except Exception as e:
                    print('FAIL',slug,repr(e),flush=True)
                    traceback.print_exc()
                    return slug+': '+str(e)
                finally:
                    await page.close()
        results=await asyncio.gather(*(test(slug) for slug in PAGES))
        await browser.close()
        failures=[x for x in results if x]
        print(f'{len(PAGES)-len(failures)}/{len(PAGES)} templates completed, previewed, custom/omit and party-status checked'+(' with DOCX/PDF downloads' if VERIFY_EXPORTS else ''),flush=True)
        assert not failures,failures
asyncio.run(main())
