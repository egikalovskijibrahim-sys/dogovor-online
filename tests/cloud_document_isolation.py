"""Synthetic browser regression for workspace separation; no real documents or accounts."""
import json,os,time
from playwright.sync_api import sync_playwright,expect

BASE=os.getenv('BASE_URL','http://127.0.0.1:3101/dogovor-online').rstrip('/')
HOST='https://auth-qa.invalid'
KEY='dogovor-online-documents-v1:user:qa-user'
GUEST_KEY='dogovor-online-documents-v1:user:anonymous'
WORKSPACE_KEY='dogovor-cloud-workspace-v1:qa-user'
USER={'id':'qa-user','email':'qa@example.invalid'}
SESSION={'access_token':'qa-access','refresh_token':'qa-refresh','expires_at':int(time.time())+3600,'user':USER}
A={'id':'workspace-a','name':'Кабинет Альфа','owner_id':USER['id']}
B={'id':'workspace-b','name':'Кабинет Бета','owner_id':USER['id']}
DATE='2026-12-28T12:00:00Z'
def content(title):
    return {'title':title,'meta':'Тест','intro':'Только синтетические данные','sections':[],'signatures':[]}
def local(id,title,cloud_id=None):
    result={'id':id,'slug':'dareniye','title':title,'content':content(title),'updatedAt':DATE,'status':'ready','draft':{'values':{'party1':'Синтетическая сторона'},'answers':{},'custom':{}}}
    if cloud_id:result['cloudId']=cloud_id
    return result
def remote(id,w,title,client_id):
    return {'id':id,'workspace_id':w['id'],'created_by':USER['id'],'template_slug':'dareniye','title':title,'content':content(title),'status':'draft','version':1,'updated_at':DATE,'created_at':DATE,'client_id':client_id,'client_updated_at':DATE,'local_status':'ready','editor_state':{'values':{},'answers':{},'custom':{}}}

LOCAL=local('local-copy','Локальная копия')
CACHED=local('legacy-a','Старый кэш Альфа','remote-old')
CACHED['draft']['values']['party1']='НЕ ОТКРЫВАТЬ СТАРЫЙ КЭШ'
REMOTE_A=remote('remote-a',A,'Облачный документ Альфа',LOCAL['id'])
REMOTE_B=remote('remote-b',B,'Облачный документ Бета','another-client')
state={'workspaces':[A,B],'docs':{A['id']:[REMOTE_A],B['id']:[REMOTE_B]},'offline':False}
uploads=[]
def handle(route):
    req=route.request
    headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,PATCH,DELETE,OPTIONS','content-type':'application/json'}
    if req.method=='OPTIONS':route.fulfill(status=204,headers=headers);return
    url=req.url
    path=url.split('?',1)[0].removeprefix(HOST)
    if path=='/auth/v1/token':
        assert req.post_data_json=={'email':USER['email'],'password':'synthetic-login-password'}
        route.fulfill(status=200,headers=headers,body=json.dumps(SESSION));return
    assert req.headers.get('authorization')=='Bearer qa-access'
    if state['offline'] and path=='/auth/v1/user':
        route.fulfill(status=503,headers=headers,body=json.dumps({'message':'Temporary test outage'}));return
    if path=='/auth/v1/user':data=USER
    elif path=='/auth/v1/logout':data={}
    elif path=='/rest/v1/workspaces':data=state['workspaces']
    elif path=='/rest/v1/workspace_members':data=[{'user_id':USER['id'],'role':'owner','profiles':{'full_name':'QA','email':USER['email']}}]
    elif path in ('/rest/v1/counterparties','/rest/v1/workspace_invitations'):data=[]
    elif path=='/rest/v1/documents':
        if req.method=='POST':
            body=req.post_data_json
            uploads.append(body)
            assert body['workspace_id']==B['id'] and body['client_id']==LOCAL['id'],body
            uploaded=remote('uploaded-local',B,body['title'],body['client_id'])
            state['docs'][B['id']].append(uploaded);data=[uploaded]
        else:
            workspace=next(w for w in [A,B] if 'workspace_id=eq.'+w['id'] in url)
            data=state['docs'][workspace['id']]
    else:raise AssertionError('Unexpected endpoint '+path)
    route.fulfill(status=200,headers=headers,body=json.dumps(data))

def stored(page):
    return page.evaluate('(k)=>JSON.parse(localStorage.getItem(k))',KEY)

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.getenv('CHROMIUM') or None,args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page()
    # Init once per tab; navigation must not reset the user-selected workspace.
    page.add_init_script(
    "(()=>{const data="+json.dumps({'session':SESSION,'key':KEY,'guestKey':GUEST_KEY,'workspaceKey':WORKSPACE_KEY,'docs':[LOCAL,CACHED],'guest':local('guest','Гостевая копия')},ensure_ascii=False)+""";if(!sessionStorage.getItem('qa-initialized')){
      sessionStorage.setItem('qa-initialized','yes');sessionStorage.setItem('dogovor-online-cloud-session-v1',JSON.stringify(data.session));
      localStorage.setItem(data.key,JSON.stringify(data.docs));localStorage.setItem(data.guestKey,JSON.stringify([data.guest]));
      localStorage.setItem(data.workspaceKey,'workspace-a');
      localStorage.setItem('dogovor-online-draft-dareniye:user:qa-user',JSON.stringify({...data.docs[1].draft,documentId:data.docs[1].id}));
    }})()""")
    page.route(HOST+'/**',handle)
    page.on('dialog',lambda dialog:dialog.accept())
    page.goto(BASE+'/cabinet/')
    local_row=page.locator('.cabinet-doc').filter(has=page.get_by_role('heading',name=LOCAL['title'],exact=True))
    remote_row=page.locator('.cabinet-doc').filter(has=page.get_by_role('heading',name=REMOTE_A['title'],exact=True))
    expect(local_row.get_by_text('На устройстве',exact=True)).to_be_visible()
    expect(remote_row.get_by_text('В облаке',exact=True)).to_be_visible()
    expect(remote_row.get_by_role('link',name='Редактировать',exact=True)).to_have_count(0)
    expect(page.get_by_text(CACHED['title'],exact=True)).to_have_count(0)
    assert stored(page)==[LOCAL,CACHED],stored(page)
    page.goto(BASE+'/templates/dareniye/?document=legacy-a')
    expect(page.get_by_text('Черновик сохраняется автоматически')).to_be_visible()
    assert not page.locator('input').evaluate_all("(els)=>els.map(e=>e.value)").count('НЕ ОТКРЫВАТЬ СТАРЫЙ КЭШ')
    assert stored(page)==[LOCAL,CACHED]
    page.goto(BASE+'/account/')
    expect(page.get_by_text(REMOTE_A['title'],exact=True)).to_be_visible()
    page.get_by_label('Рабочий кабинет',exact=True).select_option(B['id'])
    expect(page.get_by_text(REMOTE_B['title'],exact=True)).to_be_visible()
    expect(page.get_by_text(REMOTE_A['title'],exact=True)).to_have_count(0)
    page.get_by_role('button',name='Синхронизировать локальные документы (1)',exact=True).click()
    expect(page.get_by_text('Документы в облаке: 1.',exact=True)).to_be_visible()
    assert len(uploads)==1
    page.goto(BASE+'/cabinet/')
    expect(page.get_by_text(REMOTE_B['title'],exact=True)).to_be_visible()
    expect(page.get_by_text(REMOTE_A['title'],exact=True)).to_have_count(0)
    expect(page.get_by_text(CACHED['title'],exact=True)).to_have_count(0)
    assert stored(page)==[LOCAL,CACHED]
    # A revoked workspace or offline request must not restore cached content.
    state['workspaces']=[]
    page.reload()
    expect(page.get_by_text(LOCAL['title'],exact=True)).to_be_visible()
    expect(page.get_by_text(REMOTE_B['title'],exact=True)).to_have_count(0)
    state['offline']=True
    page.reload()
    expect(page.get_by_text('Показаны только локальные документы',exact=False)).to_be_visible()
    expect(page.get_by_text(CACHED['title'],exact=True)).to_have_count(0)
    page.locator('.cabinet-doc').filter(has=page.get_by_role('heading',name=LOCAL['title'],exact=True)).get_by_role('button',name='Удалить документ').click()
    expect(page.get_by_text(LOCAL['title'],exact=True)).to_have_count(0)
    assert stored(page)==[CACHED]
    state['offline']=False;state['workspaces']=[A,B]
    page.goto(BASE+'/account/')
    expect(page.get_by_text(REMOTE_B['title'],exact=True)).to_be_visible()
    page.get_by_role('button',name='Выйти',exact=True).click()
    expect(page.get_by_text('Вы вышли из аккаунта.',exact=False)).to_be_visible()
    assert page.evaluate("sessionStorage.getItem('dogovor-online-cloud-session-v1')") is None
    expect(page.get_by_text('Сейчас на этом устройстве сохранено документов: 1.',exact=True)).to_be_visible()
    page.get_by_label('Логин или email').fill(USER['email'])
    page.get_by_label('Пароль',exact=True).fill('synthetic-login-password')
    page.locator('form').get_by_role('button',name='Войти',exact=True).last.click()
    expect(page.get_by_text('Вы вошли в облачный кабинет.',exact=True)).to_be_visible()
    expect(page.get_by_text(REMOTE_B['title'],exact=True)).to_be_visible()
    expect(page.get_by_text('Сейчас на этом устройстве сохранено документов: 0.',exact=True)).to_be_visible()
    browser.close()
print('PASS: cloud workspace isolation, cache quarantine, local upload, revocation, offline mode and signout')
