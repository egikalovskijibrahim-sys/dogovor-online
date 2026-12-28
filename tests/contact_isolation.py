"""Signed-in and anonymous local contact data must never mix.
Synthetic accounts and mocked backend only; no real personal information."""
import os,json,time
from playwright.sync_api import sync_playwright,expect
BASE=os.environ.get('BASE_URL','http://127.0.0.1:3101/dogovor-online').rstrip('/')
HOST='https://auth-qa.invalid'
PREFIX='dogovor-online-counterparties-v1:user:'
def card(key,name,inn):
    return {"id":key,"name":name,"values":{"party":name,"status":"Юридическое лицо","inn":inn,"address":"Тестовый адрес","representative":"Тестовый представитель","authority":"Тестовый устав"}}
cards={'qa-a':[card('a','Карточка аккаунта Альфа','7707083893')],
       'qa-b':[card('b','Карточка аккаунта Бета','7707083893')],
       'anonymous':[card('g','Гостевая карточка','7707083893')]}
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,args=['--no-sandbox','--disable-dev-shm-usage'])
    context=browser.new_context()
    for user,expected,forbidden in [('qa-a','Карточка аккаунта Альфа',['Карточка аккаунта Бета','Гостевая карточка']),('qa-b','Карточка аккаунта Бета',['Карточка аккаунта Альфа','Гостевая карточка']),('anonymous','Гостевая карточка',['Карточка аккаунта Альфа','Карточка аккаунта Бета'])]:
        page=context.new_page()
        session=None if user=='anonymous' else {'access_token':'qa-token-'+user,'refresh_token':'qa-refresh-'+user,'expires_at':int(time.time())+3600,'user':{'id':user,'email':user+'@example.invalid'}}
        script='const data='+json.dumps(cards,ensure_ascii=False)+';for(const [id,cards] of Object.entries(data)){const key='+json.dumps(PREFIX)+'+id;if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(cards));}'
        script+="localStorage.setItem('dogovor-online-counterparties-v1',JSON.stringify([{id:'legacy',name:'Неизвестная старая карточка',values:{party:'Неизвестная старая карточка',status:'Юридическое лицо',inn:'7707083893'}}]));"
        script+=("sessionStorage.removeItem('dogovor-online-cloud-session-v1');" if session is None else "sessionStorage.setItem('dogovor-online-cloud-session-v1',"+json.dumps(json.dumps(session)) + ");")
        page.add_init_script(script)
        def route(req):
            path=req.request.url.split('?',1)[0].removeprefix(HOST)
            headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS','content-type':'application/json'}
            if req.request.method=='OPTIONS':req.fulfill(status=204,headers=headers);return
            assert req.request.headers.get('authorization')=='Bearer qa-token-'+user
            if path=='/auth/v1/user':payload=session['user']
            elif path=='/rest/v1/workspaces':payload=([{'id':'workspace-a','name':'Кабинет Альфа','owner_id':'qa-a'}] if user=='qa-a' else [])
            elif path=='/rest/v1/documents':payload=[]
            elif path=='/rest/v1/counterparties':
                assert user=='qa-a' and 'workspace_id=eq.workspace-a' in req.request.url
                payload=[{'id':'cloud-a','workspace_id':'workspace-a','created_by':'qa-a','name':'Облачная карточка Альфа','inn':'7707083893','details':{'status':'Юридическое лицо','representative':'Облачный представитель','authority':'Устав'},'updated_at':'2026-12-28'}]
            elif path=='/functions/v1/inn-lookup':payload={'matches':[],'source':'test'}
            else:raise AssertionError('Unexpected route '+path)
            req.fulfill(status=200,headers=headers,body=json.dumps(payload))
        page.route(HOST+'/**',route)
        page.goto(BASE+'/cabinet/')
        page.get_by_role('button',name='Контрагенты',exact=True).click()
        expect(page.get_by_text(expected,exact=True)).to_be_visible()
        for name in forbidden+['Неизвестная старая карточка']:expect(page.get_by_text(name,exact=True)).to_have_count(0)
        page.goto(BASE+'/templates/partnerstvo/')
        page.get_by_text('Черновик сохраняется автоматически').wait_for()
        page.locator('#party_count').select_option('3')
        page.get_by_text('Загрузить или сохранить контрагента',exact=False).click()
        if user=='qa-a':
            expect(page.locator('#counterparty-3 option[value="cloud:cloud-a"]')).to_have_count(1)
            page.locator('#counterparty-3').select_option('cloud:cloud-a')
            expect(page.locator('#party3')).to_have_value('Облачная карточка Альфа')
            expect(page.locator('#representative3')).to_have_value('Облачный представитель')
        else:expect(page.locator('#counterparty-3 option[value="cloud:cloud-a"]')).to_have_count(0)
        options=page.locator('#counterparty-3 option').all_text_contents()
        assert expected in options and not (set(forbidden+['Неизвестная старая карточка'])&set(options)),options
        page.locator('#counterparty-3').select_option(label=expected)
        expect(page.locator('#party3')).to_have_value(expected)
        lookup=page.locator('#contract-requisites .inn-lookup').last
        lookup.get_by_role('textbox').fill('7707083893')
        lookup.get_by_role('button',name='Найти по ИНН').click()
        expect(lookup.get_by_text(expected,exact=True)).to_be_visible()
        for name in forbidden+['Неизвестная старая карточка']:expect(lookup.get_by_text(name,exact=True)).to_have_count(0)
        page.locator('#party3').fill('Новая карточка '+user)
        page.locator('.counterparty-row').filter(has=page.locator('#counterparty-3')).get_by_role('button',name='Сохранить текущие реквизиты').click()
        expect(page.locator('#counterparty-3 option').filter(has_text='Новая карточка '+user)).to_have_count(1)
        page.goto(BASE+'/cabinet/')
        page.get_by_role('button',name='Контрагенты',exact=True).click()
        expect(page.get_by_text('Новая карточка '+user,exact=True)).to_be_visible()
        page.close()
    context.close();browser.close()
print('PASS: local contact isolation between two accounts and guest; cabinet/editor/INN use same scope; cloud card selection restricted to workspace')
