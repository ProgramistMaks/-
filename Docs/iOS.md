# Сборка для iPhone

Команды выполняются из корня проекта на Mac с [Xcode 27.1 или новее](https://developer.apple.com/support/xcode/). Для проверки Duo нужны среда выполнения iOS Simulator 27.1 или новее и модель iPhone Duo. Для тестов используются Python 3 и Node.js 22 или новее. Swift и Clang предоставляет Xcode. Скрипты используют `xcrun`, отдельный проект Xcode не требуется.

```bash
xcodebuild -version
xcrun --sdk iphoneos --show-sdk-version
xcrun simctl list runtimes
python3 Tools/check.py
```

## Идентификаторы

Замени вымышленные значения примера собственными App ID и группой данных. Для сборки без расширения достаточно первого идентификатора.

```bash
export TAKT_BUNDLE_ID=org.example.mycalendar
export TAKT_APP_GROUP=group.org.example.mycalendar
```

| Компонент | Идентификатор в примере | Профиль |
| --- | --- | --- |
| Основное приложение | `org.example.mycalendar` | Профиль приложения |
| Расширение | `org.example.mycalendar.now` | Профиль расширения |
| Общая группа | `group.org.example.mycalendar` | Включена у обоих идентификаторов и в обоих профилях |

Указания Apple по [регистрации App Group](https://developer.apple.com/help/account/capabilities/register-an-app-group/) и [профилям подписи](https://developer.apple.com/documentation/technotes/tn3125-inside-code-signing-provisioning-profiles). Доступ к возможностям зависит от типа аккаунта разработчика.

## Сборка и проверка архива

Основное приложение без расширения поддерживает экспорт для Scriptable.

```bash
python3 Tools/package.py --require-duo
python3 Tools/verify.py --require-duo
```

Полная сборка включает WidgetKit и ActivityKit.

```bash
python3 Tools/package.py --widget --require-duo
python3 Tools/verify.py --widget --require-duo
```

Результаты сохраняются в `build/Takt-unsigned.ipa` и `build/Takt-Widget-unsigned.ipa`. Это локальные неподписанные сборки для тестов. Аргумент `--require-duo` проверяет версию SDK. Проверяющий скрипт читает Mach-O, сверяет платформу, команды загрузки, расширение, идентификаторы, значки и отсутствие тестовых скриптов. После этого требуется запуск на iPhone.

## Локальная подпись

Можно воспользоваться своей программой для подписи. Важно сохранить расширение `PlugIns/Now.appex`, общий App Group и разрешения каждого компонента. Подписывать сначала расширение, затем контейнер. Если программа меняет только идентификатор основного приложения или удаляет расширения, для неё подходит отдельная сборка без WidgetKit.

Необязательный скрипт для Mac использует установленную личность в Связке ключей и предоставленные локальные профили Development или Ad Hoc с явными App ID. Убедись, что iPhone зарегистрирован в каждом профиле. Укажи действительное имя личности вместо примера. Для Ad Hoc используется соответствующая личность Apple Distribution.

```bash
python3 Tools/sign.py build/Takt-Widget-unsigned.ipa \
  --identity "Apple Development: Example Developer (TEAMID)" \
  --app-profile "$HOME/Profiles/Takt.mobileprovision" \
  --widget-profile "$HOME/Profiles/TaktNow.mobileprovision" \
  --output build/Takt-device.ipa
```

Для варианта без расширения укажи `build/Takt-unsigned.ipa` и опусти `--widget-profile`. Скрипт проверяет срок действия и совместимость профилей, разрешённый сертификат, вложенные подписи и сохраняет новый файл. Ключи и пароли не передаются в проект. Не добавляй профили и подписанный файл в репозиторий. Проверки с реальной подписью на Mac пока не было.

## Проверка на симуляторах

```bash
python3 Tools/package.py --widget --simulator --smoke --require-duo
python3 Tools/simulator.py --device both
```

Сценарий создаёт временные симуляторы iPhone Duo и обычного iPhone, добавляет искусственные данные, проверяет запись, доступ к общему файлу, навигацию и повторный запуск. Скриншоты и отчёты лежат в `artifacts/Simulator`. Удаляются только устройства, созданные сценарием. Для ручного исследования нужна сборка с `--simulator` без `--smoke`.

Ручной процесс GitHub Actions в `.github/workflows/ios.yml` предназначен для [образа xcode-27](https://github.com/actions/runner-images/blob/main/images/macos/xcode-27-arm64-Readme.md). Он не запрашивает сертификаты и не публикует релизы. В случае запуска результаты доступны в артефактах соответствующего запуска.

## Установка виджета

1. В полной сборке открой «Настройки» → «Виджет „Сейчас“». Включи показ расписания. Если нужного переключателя нет, проверь профили, наличие расширения и общую группу.
2. Удерживай свободное место на домашнем экране, перейди к добавлению виджетов и найди «Такт». Для экрана блокировки используй его режим настройки.
3. Для вывода ДЗ включи соответствующий переключатель. Содержимое карточек может быть видно до разблокировки.
4. Для Live Activity открой карточку текущего занятия или раздел виджета → «До звонка». Таймер требует отдельного нажатия и разрешения iOS.

Вариант для Scriptable доступен через «Сохранить для Scriptable». Сохрани файл в папку Scriptable на iCloud Drive и запусти скрипт в приложении. Добавь системный виджет Scriptable и выбери скрипт «Такт». Это снимок расписания на 35 дней. После изменений или истечения срока экспорт нужно повторить. Время следующей перерисовки назначает iOS. Таймер Scriptable после нуля может вести прямой отсчёт до обновления виджета.
