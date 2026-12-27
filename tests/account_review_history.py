"""Cloud-review UI test with synthetic session and API, no real account or documents."""
import os,json,time
from playwright.sync_api import sync_playwright,expect
BASE=os.environ.get('BASE_URL','http://127.0.0.1:3101/dogovor-online').rstrip('/')
HOST='https://auth-qa.invalid'
USER={'id':'qa-user','email':'qa@example.invalid'}
WORKSPACE={'id':'qa-workspace','name':'Тестовый кабинет','owner_id':USER['id']}
DOC={'id':'qa-document','workspace_id':WORKSPACE['id'],'created_by':USER['id'],'template_slug':'dareniye','title':'Тестовый договор','content':{'title':'Тестовый договор','meta':'г. Казань','intro':'Тестовые данные','sections':[{'title':'Предмет','text':'Тестовый текст'}],'signatures':[]},'status':'in_review','version':3,'created_at':'2026-12-27T20:00:00Z','updated_at':'2026-12-27T20:01:00Z','local_status':'ready'}
REVIEW={'id':'qa-review','document_id':DOC['id'],'decision':'changes_requested','version':3,'comment':'Проверить реквизиты сторон','created_at':'2026-12-27T20:01:00Z'}
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
    session={'access_token':'qa-access','refresh_token':'qa-refresh','expires_at':int(time.time())+3600,'user':USER}
    page.add_init_script("sessionStorage.setItem('dogovor-online-cloud-session-v1', "+json.dumps(json.dumps(session))+");")
    review_calls=[]
    def handle(route):
        req=route.request
        path=req.url.split('?',1)[0].removeprefix(HOST)
        headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS','content-type':'application/json'}
        if req.method=='OPTIONS':route.fulfill(status=204,headers=headers);return
        assert req.headers.get('authorization')=='Bearer qa-access'
        if path=='/auth/v1/user': data=USER
        elif path=='/rest/v1/workspaces':data=[WORKSPACE]
        elif path=='/rest/v1/workspace_members':data=[{'user_id':USER['id'],'role':'owner','profiles':{'full_name':'QA','email':USER['email']}}]
        elif path in ('/rest/v1/counterparties','/rest/v1/workspace_invitations'):data=[]
        elif path=='/rest/v1/documents':data=[DOC]
        elif path=='/rest/v1/document_reviews':
            assert 'document_id=eq.'+DOC['id'] in req.url
            review_calls.append(req.url)
            if len(review_calls)==1:route.fulfill(status=503,headers=headers,body=json.dumps({'message':'Тестовая временная ошибка'}));return
            data=[REVIEW]
        else:raise AssertionError('Unexpected request '+path)
        route.fulfill(status=200,headers=headers,body=json.dumps(data))
    page.route(HOST+'/**',handle)
    page.goto(BASE+'/account/')
    page.get_by_role('button',name='История согласования',exact=True).click()
    history=page.get_by_role('region',name='История согласования документа')
    expect(history.get_by_role('alert')).to_be_visible()
    expect(history.get_by_text('Ответов пока нет.')).to_have_count(0)
    history.get_by_role('button',name='Повторить загрузку').click()
    expect(history.get_by_text('Запрошены изменения',exact=True)).to_be_visible()
    expect(history.get_by_text(REVIEW['comment'],exact=True)).to_be_visible()
    expect(history.locator('.cabinet-document')).to_have_count(0)
    history.get_by_role('button',name='Показать текст договора').click()
    expect(history.get_by_text('Тестовый текст',exact=True)).to_be_visible()
    assert len(review_calls)==2
    browser.close()
print('PASS: mobile review history, retry on error, visible comment and optional document preview')
