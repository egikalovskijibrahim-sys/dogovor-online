"""Browser account regression using a synthetic auth API. Never sends real mail."""
import os, json
from playwright.sync_api import sync_playwright, expect

BASE=os.environ.get("BASE_URL","http://127.0.0.1:3101/dogovor-online").rstrip("/")
HOST="https://auth-qa.invalid"
EMAIL="qa@example.invalid"
PASSWORD="synthetic-password-123"
NEW_PASSWORD="synthetic-password-456"
USER={"id":"qa-user","email":EMAIL}
REQUESTS=[]

def handle(route):
    request=route.request
    headers={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"GET,POST,PUT,OPTIONS","content-type":"application/json"}
    if request.method=="OPTIONS":
        route.fulfill(status=204,headers=headers)
        return
    path=request.url.split("?",1)[0].removeprefix(HOST)
    body=request.post_data_json if request.post_data else None
    REQUESTS.append((path,request.method,body))
    if path=="/auth/v1/signup":
        count=sum(1 for endpoint,method,body in REQUESTS if endpoint==path)
        if count==1:
            route.fulfill(status=403,headers=headers,body=json.dumps({"error_code":"email_address_not_authorized","msg":"Email address not authorized"}))
        else:
            route.fulfill(status=200,headers=headers,body=json.dumps(USER))
        return
    if path=="/auth/v1/resend":
        count=sum(1 for endpoint,method,body in REQUESTS if endpoint==path)
        if count==1:
            route.fulfill(status=429,headers=headers,body=json.dumps({"error_code":"over_email_send_rate_limit","msg":"For security purposes, you can only request this after 2 seconds."}))
            return
        if count==3:
            route.fulfill(status=429,headers=headers,body=json.dumps({"error_code":"over_email_send_rate_limit","msg":"email rate limit exceeded"}))
            return
        payload={}
    elif path=="/auth/v1/recover" or path=="/auth/v1/logout":
        payload={}
    elif path=="/auth/v1/user":
        payload=USER
    else:
        raise RuntimeError("Unexpected synthetic endpoint: "+path)
    route.fulfill(status=200,headers=headers,body=json.dumps(payload))

with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get("CHROMIUM") or None,args=["--no-sandbox"])
    page=browser.new_page()
    page.route(HOST+"/**",handle)
    page.goto(BASE+"/account/")
    page.get_by_role("button",name="Регистрация",exact=True).click()
    page.get_by_label("Ваше имя").fill("QA")
    page.get_by_label("Email",exact=True).fill(EMAIL)
    page.get_by_label("Пароль",exact=True).fill(PASSWORD)
    page.get_by_label("Повторите пароль",exact=True).fill("mismatched-password")
    expect(page.get_by_role("button",name="Создать аккаунт")).to_be_disabled()
    expect(page.get_by_text("Пароли не совпадают",exact=False)).to_be_visible()
    page.get_by_label("Повторите пароль",exact=True).fill(PASSWORD)
    expect(page.get_by_role("button",name="Создать аккаунт")).to_be_disabled()
    page.locator("input[type=checkbox][required]").check()
    page.get_by_role("button",name="Создать аккаунт").click()
    expect(page.get_by_role("alert").filter(has_text="Почтовый сервис")).to_be_visible()
    assert any(path=="/auth/v1/signup" for path,method,body in REQUESTS)
    page.get_by_role("button",name="Войти",exact=True).first.click()
    page.get_by_role("button",name="Забыли пароль?").click()
    expect(page.get_by_role("heading",name="Восстановление пароля")).to_be_visible()
    assert page.locator("input[type=password]").count()==0
    page.get_by_role("button",name="Отправить ссылку").click()
    expect(page.get_by_text("Если аккаунт существует",exact=False)).to_be_visible()
    assert ("/auth/v1/recover","POST",{"email":EMAIL}) in REQUESTS
    # A real provider-style 429 must show a short timer, not trip a new request.
    page=browser.new_page()
    page.route(HOST+"/**",handle)
    page.goto(BASE+"/account/")
    page.get_by_label("Логин или email").fill(EMAIL)
    page.get_by_role("button",name="Отправить письмо подтверждения повторно").click()
    expect(page.get_by_role("alert").filter(has_text="Сервер ограничил частоту")).to_be_visible()
    expect(page.get_by_role("button",name="Отправить повторно через",exact=False)).to_be_disabled()
    expect(page.get_by_role("button",name="Отправить письмо подтверждения повторно")).to_be_enabled(timeout=6000)
    page.get_by_role("button",name="Отправить письмо подтверждения повторно").click()
    expect(page.get_by_text("Если email ещё не подтверждён",exact=False)).to_be_visible()
    expect(page.get_by_role("button",name="Отправить повторно через",exact=False)).to_be_disabled()
    assert sum(1 for endpoint,method,body in REQUESTS if endpoint=="/auth/v1/resend")==2
    page.get_by_role("button",name="Забыли пароль?").click()
    expect(page.get_by_role("button",name="Отправить ссылку")).to_be_disabled()
    page.get_by_label("Email",exact=True).fill("other@example.invalid")
    expect(page.get_by_role("button",name="Отправить ссылку")).to_be_enabled()
    # Successful signup also starts the cooldown before the first resend.
    page=browser.new_page()
    page.route(HOST+"/**",handle)
    page.goto(BASE+"/account/")
    page.get_by_role("button",name="Регистрация",exact=True).click()
    page.get_by_label("Ваше имя").fill("QA")
    page.get_by_label("Email",exact=True).fill(EMAIL)
    page.get_by_label("Пароль",exact=True).fill(PASSWORD)
    page.get_by_label("Повторите пароль",exact=True).fill(PASSWORD)
    page.locator("input[type=checkbox][required]").check()
    page.get_by_role("button",name="Создать аккаунт").click()
    expect(page.get_by_text("Для входа подтвердите email",exact=False)).to_be_visible()
    expect(page.get_by_role("button",name="Отправить повторно через",exact=False)).to_be_disabled()
    # The global email limit blocks further mail actions even for another address.
    page=browser.new_page()
    page.route(HOST+"/**",handle)
    page.goto(BASE+"/account/")
    page.get_by_label("Логин или email").fill(EMAIL)
    page.get_by_role("button",name="Отправить письмо подтверждения повторно").click()
    expect(page.get_by_role("alert").filter(has_text="Общий лимит")).to_be_visible()
    expect(page.get_by_role("button",name="Отправить повторно через",exact=False)).to_be_disabled()
    page.get_by_label("Логин или email").fill("other@example.invalid")
    expect(page.get_by_role("button",name="Отправить повторно через",exact=False)).to_be_disabled()
    # Simulated provider redirect, no real tokens anywhere.
    page=browser.new_page()
    page.route(HOST+"/**",handle)
    page.goto(BASE+"/account/#type=recovery&access_token=qa-access&refresh_token=qa-refresh")
    expect(page.get_by_role("heading",name="Новый пароль",exact=True)).to_be_visible()
    assert page.evaluate("localStorage.getItem('dogovor-online-cloud-session-v1')") is None
    assert "#access_token" not in page.url and "qa-access" not in page.url
    page.get_by_label("Новый пароль",exact=True).fill(NEW_PASSWORD)
    page.get_by_label("Повторите новый пароль",exact=True).fill(NEW_PASSWORD)
    page.get_by_role("button",name="Сохранить новый пароль").click()
    expect(page.get_by_text("Пароль изменён. Войдите с новым паролем.",exact=True)).to_be_visible()
    assert ("/auth/v1/user","PUT",{"password":NEW_PASSWORD}) in REQUESTS
    assert page.evaluate("localStorage.getItem('dogovor-online-cloud-session-v1')") is None
    browser.close()
print("PASS: account registration validation, SMTP error, reset request, recovery redirect and new password")
