"""Browser regression for INN validation and applying a saved card; no real registry calls."""
import os,json
from playwright.sync_api import sync_playwright
BASE=os.environ.get("BASE_URL","http://127.0.0.1:3101/dogovor-online").rstrip("/")
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get("CHROMIUM") or None,args=["--no-sandbox"])
    page=browser.new_page()
    card={"id":"synthetic","name":"Тестовая организация","values":{"party":"Тестовая организация","status":"Юридическое лицо","inn":"7707083893","ogrn":"Тестовый ОГРН","kpp":"770701001","address":"Тестовый адрес","representative":"Тестовый руководитель"}}
    page.add_init_script("localStorage.setItem('dogovor-online-counterparties-v1:user:anonymous', "+json.dumps(json.dumps([card],ensure_ascii=False))+");")
    page.goto(BASE+"/cabinet/")
    page.get_by_role("button",name="Контрагенты",exact=True).click()
    page.get_by_role("button",name="Добавить",exact=True).click()
    lookup=page.locator(".inn-lookup")
    lookup.get_by_role("textbox").fill("1234567890")
    lookup.get_by_role("button",name="Найти по ИНН").click()
    lookup.get_by_text("Проверьте ИНН",exact=False).wait_for()
    lookup.get_by_role("textbox").fill("7707083893")
    lookup.get_by_role("button",name="Найти по ИНН").click()
    lookup.get_by_text("Сохранённые карточки на устройстве",exact=False).wait_for()
    lookup.get_by_role("button",name="Подставить реквизиты").click()
    assert page.get_by_label("Наименование / ФИО",exact=True).input_value()=="Тестовая организация"
    assert page.get_by_label("КПП",exact=True).input_value()=="770701001"
    assert page.get_by_label("Адрес",exact=True).input_value()=="Тестовый адрес"
    page.goto(BASE+"/templates/dogovor-postavki/")
    page.locator("#party-section-1").get_by_text("Юридическое лицо",exact=True).click()
    lookup=page.locator(".inn-lookup").first
    lookup.get_by_role("textbox").fill("7707083893")
    lookup.get_by_role("button",name="Найти по ИНН").click()
    lookup.get_by_role("button",name="Подставить реквизиты").click()
    assert page.locator("#party1").first.input_value()=="Тестовая организация"
    assert page.locator("#kpp1").input_value()=="770701001"
    browser.close()
print("PASS: INN checksum, saved-card lookup, cabinet and editor field population")
