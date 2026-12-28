# Приёмка по замечаниям заказчика

Статус: рабочая ветка, не сдавать как полностью совпадающую с образцом. Цель: функциональная пригодность, самостоятельный интерфейс и формулировки, отсутствие ИИ и ненужных статей.

| Требование заказчика | Проверка | Состояние |
|---|---|---|
| Бесплатный каталог и создание/загрузка документов | Без оплаты открыть, заполнить и выгрузить каждый из 110 маршрутов | Предыдущий CI 110/110; новая версия в CI |
| Порядок разделов и поля непосредственно в тексте | Сверить каждую форму по назначению, все существенные варианты и результат | Карта 110 маршрутов, смысловая сверка всех веток не завершена |
| Индивидуальный предприниматель полностью, посередине между физлицом и юрлицом | Проверка текста, порядка, клика, мобильной раскладки | Предыдущий CI прошёл |
| Условия и зависимые вопросы; свои условия и исключения | Тесты на 7779 вариантов, фактический выбор/исключение, смены статусов | Предыдущий CI прошёл базовые сценарии, усиленный ожидается |
| Автомобильный договор и отсутствие лишних должностей | 11 групп характеристик, предмет, передача, индивидуальные заверения, реквизиты, специализированный акт передачи (без полей приёмки работ) и экспорт | Предыдущий CI прошёл, полная сверка веток с образцом не завершена |
| Состав участников найма и партнёрства | Один/два нанимателя; 2–10 партнёров; вклады; экспорт только активных участников | 4 синтетические пары экспорта прошли; браузерный CI ожидается |
| Word/PDF: шрифты, интервалы, поля, отсутствие пропуска текста | Содержимое и формат пары, подписи, переносы, граничные документы | Word Times New Roman 14; PDF Liberation Serif 14; предыдущий CI 110/110, точный TNR в PDF не реализован |
| Кабинет и синхронизация через облако | Вход, регистрация, сохранение, облачные документы, просмотр версий | Предыдущий CI с имитацией API прошёл; проверка двумя физическими устройствами не завершена |
| Контрагенты, ИНН, права сотрудников | Единый локальный ключ на аккаунт, доступ по ролям, сохранение/подстановка; выбор облачных карточек активного кабинета; изоляция аккаунтов | Три SQL-теста на реальной БД пройдены; новый браузерный тест ожидается |
| Публичное согласование, замечания, «с правками/без правок», история | Реальные SQL-функции: права, версии, комментарии, блокировки, история; браузерный мобильный сценарий | Серверные тесты PASS, предыдущий Chromium PASS; реальный телефон отдельно |
| SEO и отдельный строгий красно-синий дизайн, без ИИ и статей | Статическая сборка, навигация, метаданные, адаптивность | 119 страниц; пользовательская/заказчикова визуальная приёмка не проводилась |
| Юридический смысл документа | Проверка существенных условий профильным юристом для конкретного случая | Не проведена; шрифт/поля не являются универсальным юридическим требованием |
| Сдача по ссылке, не по архиву | Опубликовать проверенную версию и провести повторную приёмку | main оставлен прежним до приёмки |

## Несопоставленные один к одному формы

Сопоставление по назначению не означает одинаковый состав условий. У 31 форм в карте найден близкий аналог, а не точная соответствующая форма. Перечень для уточнения объёма (не доказательство, что аналогов нет):

| Наш маршрут | Сопоставленный образец |
|---|---|
| dogovor-ekspertizy | [Страница](https://dogovor.ru/contracts/view/dogovor-na-okazanie-informacionnyh-uslug) |
| dogovor-soprovozhdeniya | [Страница](https://dogovor.ru/contracts/view/dogovor-na-okazanie-informacionnyh-uslug) |
| dogovor-arendy-instrumenta | [Страница](https://dogovor.ru/contracts/view/dogowor-arendy-dwizhimoe-imuschestwo) |
| dogovor-sozdaniya-logotipa | [Страница](https://dogovor.ru/contracts/view/dogovor-na-razrabotku-dizajna) |
| dogovor-fotosyomki | [Страница](https://dogovor.ru/light/dogovor-okazaniya-uslug) |
| dogovor-videosemki | [Страница](https://dogovor.ru/light/dogovor-okazaniya-uslug) |
| dogovor-vedeniya-socsetey | [Страница](https://dogovor.ru/contracts/view/dogovor-okazaniya-reklamnyh-uslug) |
| dogovor-uborki-pomeshcheniya | [Страница](https://dogovor.ru/light/dogovor-okazaniya-uslug) |
| dogovor-arendy-motocikla | [Страница](https://dogovor.ru/contracts/view/dogovor-arendy-transportnogo-sredstva) |
| dogovor-predvaritelnoy-kupli-prodazhi | [Страница](https://dogovor.ru/contracts/view/predvaritelnyj-dogovor-kupli-prodazhi-kvartiry-online) |
| tehnicheskaya-podderzhka | [Страница](https://dogovor.ru/contracts/view/shablon-dogowora-obsluzhiwaniya) |
| tovarny-znak | [Страница](https://dogovor.ru/contracts/view/dogowor-ob-otchuzhdenii-isklyuchitelnogo-prawa) |
| veterinarnye-uslugi | [Страница](https://dogovor.ru/light/dogovor-okazaniya-uslug) |
| organizaciya-meropriyatiya | [Страница](https://dogovor.ru/light/dogovor-okazaniya-uslug) |
| dostavka-tovarov | [Страница](https://dogovor.ru/contracts/view/dogovor-okazaniya-uslug-po-perevozke-gruza) |
| remont-tehniki | [Страница](https://dogovor.ru/contracts/view/dogovor-na-remont-oborudovaniya) |
| perevod-dokumentov | [Страница](https://dogovor.ru/light/dogovor-okazaniya-uslug) |
| landshaftnye-raboty | [Страница](https://dogovor.ru/contracts/view/dogovor-na-vypolnenie-rabot) |
| izgotovlenie-mebeli | [Страница](https://dogovor.ru/contracts/view/dogovor-na-vypolnenie-rabot) |
| arenda-reklamnogo-mesta | [Страница](https://dogovor.ru/contracts/view/dogowor-arendy) |
| arenda-spectehniki | [Страница](https://dogovor.ru/contracts/view/dogovor-arendy-oborudovaniya) |
| repetitorstvo | [Страница](https://dogovor.ru/contracts/view/dogovor-na-obuchenie) |
| fotograf-uslugi | [Страница](https://dogovor.ru/light/dogovor-okazaniya-uslug) |
| videosemka | [Страница](https://dogovor.ru/light/dogovor-okazaniya-uslug) |
| smm-uslugi | [Страница](https://dogovor.ru/contracts/view/dogovor-okazaniya-reklamnyh-uslug) |
| seo-uslugi | [Страница](https://dogovor.ru/contracts/view/dogovor-okazaniya-reklamnyh-uslug) |
| razrabotka-mobilnogo-prilozheniya | [Страница](https://dogovor.ru/contracts/view/dogowor-razrabotka-saita-po) |
| marketingovye-uslugi | [Страница](https://dogovor.ru/contracts/view/dogovor-okazaniya-reklamnyh-uslug) |
| kliningovye-uslugi | [Страница](https://dogovor.ru/light/dogovor-okazaniya-uslug) |
| pretenziya-vozvrat-deneg | [Страница](https://dogovor.ru/contracts/view/pretenziya) |
| dogovor-sovmestnoy-deyatelnosti | [Страница](https://dogovor.ru/contracts/view/partnerskoe-soglashenie) |

## Дополнительные приоритеты содержательной сверки

17 моделей имеют меньше описанных вопросов, чем количество ранее наблюдавшихся начальных групп вопросов образца; это ориентир, а не метрика соответствия. Необходимо проверять смысл, поля, зависимые ответы и итоговый текст, а не механически добиваться одинакового числа вопросов.

| Маршрут | Наблюдалось групп | В модели описано | 
|---|---:|---:|
| dogovor-predvaritelnoy-kupli-prodazhi | 27 | 15 |
| ustupka-trebovaniya | 22 | 19 |
| partnerstvo | 31 | 29 |
| pretenziya-kachestvo-uslug | 11 | 5 |
| akt-sverki | 11 | 7 |
| razdel-imushchestva | 15 | 7 |
| pretenziya-vozvrat-deneg | 15 | 5 |
| bezvozmezdnoe-polzovanie | 24 | 22 |
| nda | 21 | 18 |
| dogovor-komissii | 28 | 21 |
| raspiska-dolga | 8 | 7 |
| dopolnitelnoe-soglashenie | 10 | 8 |
| rastorzhenie-dogovora | 12 | 7 |
| akt-uslug | 11 | 5 |
| dogovor-sovmestnoy-deyatelnosti | 31 | 29 |
| dogovor-rassrochki | 15 | 8 |
| dogovor-sublicenzii | 23 | 17 |

## Сверка со скриншотом заказчика — 28.12.2026

Скриншот показывает разницу между опубликованной старой версией и образцом.
Рабочая версия от 60096f5 полностью прошла [Chromium CI](https://github.com/egikalovskijibrahim-sys/dogovor-online/actions/runs/52299195002): 110/110 шаблонов, 110/110 пар Word/PDF (391 страница PDF), 18/18 граничных и 4/4 многосторонних пар. Это технические проверки, не подтверждение соответствия каждого юридического условия стороннему сервису.

Новая доработка: общий светлый лист (независимо от темы сайта, с возможностью вернуть цвет по теме), документная типографика, заголовки разделов по центру, поля в тексте, отдельное отображение выбранного условия, разъяснения по статусам и основным вопросам автомобиля. Сохраняем собственный сине-красный дизайн, действующие идентификаторы ответов и функциональность. У автомобиля пробег и состояние входят в «Предмет договора», далее «Порядок передачи автомобиля»; номера выбранных условий рассчитываются из той же модели, что итоговый документ. Для нового договора автомобиля исходно выбраны физлица на обеих сторонах; менять роли можно сразу. Добавлена отдельная браузерная проверка шести видов документов при ширинах 1440, 390 и 320 px, с PNG-снимками.

Визуальное и юридическое тождество с внешним сервисом не заявляется. Новая сборка ещё проходит приёмку; опубликованная версия проверяется отдельно.

В боковом блоке автомобиля добавлены прямые переходы к настройке акта передачи и графика платежей. Все выбранные таблицы можно выгружать отдельными приложениями Word/PDF; если соответствующее условие выключено, таблица и её загрузка исчезают.
