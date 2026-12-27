"""End-to-end smoke: complete and preview every configured template.
Uses dummy test values; does not attest legal completeness or equivalence to another service."""
import asyncio, os
from pathlib import Path
from playwright.async_api import async_playwright
BASE=os.getenv('BASE_URL','http://127.0.0.1:3101/dogovor-online').rstrip('/')
PAGES=sorted(p.parent.name for p in Path('out/templates').glob('*/index.html'))
assert len(PAGES)==110
async def main():
    async with async_playwright() as p:
        browser=await p.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,args=['--no-sandbox','--disable-dev-shm-usage'])
        semaphore=asyncio.Semaphore(4)
        async def test(slug):
            async with semaphore:
                page=await browser.new_page(viewport={'width':1440,'height':900})
                errors=[]
                page.on('pageerror',lambda e:errors.append(str(e)))
                try:
                    await page.goto(BASE+'/templates/'+slug+'/',wait_until='domcontentloaded')
                    await page.get_by_text('Черновик сохраняется автоматически').wait_for(timeout=15000)
                    for side in (1,2):
                        await page.locator('#status'+str(side)+' label.contract-option').first.click()
                        await page.locator('#party'+str(side)).fill('Участник '+str(side))
                    for _ in range(100):
                        q=page.locator('.contract-question:not(.party-question):not(.answered)')
                        if not await q.count(): break
                        await q.first.locator('label.contract-option').first.click()
                    else: raise AssertionError('Unresolved question loop')
                    inputs=page.locator('.contract-paper .contract-field input, .contract-paper .contract-field textarea, .contract-paper .contract-field select, .contract-paper .contract-table-editor input')
                    for f in await inputs.all():
                        if not await f.is_visible() or not await f.is_enabled() or await f.input_value(): continue
                        if await f.evaluate('(el)=>el.tagName')=='SELECT':
                            await f.select_option(index=1)
                        elif await f.get_attribute('inputmode') in ('decimal','numeric'):
                            await f.fill('2')
                        elif await f.get_attribute('type')=='date':
                            await f.fill('2026-12-27')
                        else:
                            await f.fill('Тестовые сведения '+str(await f.get_attribute('id')))
                    assert await page.locator('.contract-progress-top b').inner_text()=='100%', 'Progress did not reach 100%'
                    await page.get_by_role('button',name='Предпросмотр').click()
                    final=page.locator('.contract-final')
                    await final.wait_for(timeout=5000)
                    text=await final.inner_text()
                    assert '[[field:' not in text and '[[choice:' not in text and 'Участник 1' in text and 'Участник 2' in text
                    assert not errors,errors
                    print('PASS',slug,flush=True)
                    return None
                except Exception as e:
                    print('FAIL',slug,repr(e),flush=True)
                    return slug+': '+str(e)
                finally:
                    await page.close()
        results=await asyncio.gather(*(test(slug) for slug in PAGES))
        await browser.close()
        failures=[x for x in results if x]
        print(f'{len(PAGES)-len(failures)}/{len(PAGES)} templates completed and previewed',flush=True)
        assert not failures,failures
asyncio.run(main())
