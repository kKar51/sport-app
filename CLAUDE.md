# Журнал зала — карта кода

PWA без сборки и зависимостей: открывается с экрана «Домой» iPhone, работает офлайн, пишет данные через GitHub API в приватный репозиторий владельца. Этот репозиторий публичный: **никаких личных данных** (веса, еда, программа, токены) в код, тесты и коммиты.

## Модули

| Файл | Что внутри |
|---|---|
| `app.js` (~1600 строк) | Всё приложение: хранилище, синхронизация, отрисовка вкладок, события. Читай нужный раздел, а не файл целиком (см. ниже) |
| `stats.js` | Чистые расчёты и SVG «Прогресса»: адаптивные недели веса, тренд, темп, прогноз, 1ПМ, рабочие подходы, подходы на мышцу, логарифмическая кривая, графики. Без DOM — покрыт `tests/stats-unit.cjs` |
| `muscles.js` | Каталог упражнение → мышцы (1 / ½) и инвентарь, правила по названию, грифы и раскладка блинов, зоны объёма 4/10/20 |
| `weekcharts.js` | Графики «Прогресса» v22 «Неделя к неделе» (`SportCharts`): линия веса со средним по неделям, столбики изменения веса, недельные столбики (тренировки, сон, шаги), упражнение по тренировкам. Без DOM; точки для жеста пальцем — в `SportCharts.read`, сбрасывается в начале `render()` |
| `progress.js`, `progress-view.js` | Модель и график страниц отдельной метрики (вес, сон, шаги, замеры, упражнение) |
| `health.js` | Разбор импорта Apple Health (`SPORT_HEALTH_V1`) |
| `reviews.js`, `reviews.css` | Приватные Markdown-разборы: допустимые пути, безопасное отображение, список и оформление |
| `glass.css` | Стиль «Стекло» (v18): грузится последним и перекрывает «Ночной лайм»; панели, шторки `.sh`, карточки «Прогресса» `.pg-*`, таблица подходов `.set.g` |
| `sw.js` | Офлайн-кеш оболочки, network-first |
| `health-setup.html` | Инструкция по команде iPhone |

Разделы `app.js` отмечены `/* ---------- … ---------- */` — найди номер строки: `grep -n "^/\* ---------- " app.js`.

| Раздел | Ключевые функции |
|---|---|
| helpers | `addDays`, `fmtN`, `signed`, `plural`, `num` |
| local store + GitHub sync | `Store`, `persist`, `touchPath(path)` — пометить файл изменённым и поставить в очередь, `pull`, `pushAll` |
| app state | `S`, `rebuild()` — разложить `Store.files` по `S.workouts/body/food/...` |
| program logic | `P()`, `weekOf`, `phaseOf`, `effEx(slot, choice)` — замена наследует поля слота, `findEx`, `slotChoice`, `hintFor` |
| data edits | `getW`, `bodyGet/bodySet`, `bodySeries`, `foodDay` |
| render: today | `sessionBlock` (подходы, цель, гриф), `targetFor` (двойная прогрессия), `finishSummary`, таймер `startRest/runRest` |
| render: food | `renderFood`, `foodTotals` |
| render: progress tab | `renderStats` (5 карточек: вес, навык из `goals.skill`, сила, регулярность, сон и шаги), `statSheet(kind)` (детали в шторке: `weight`, `skill`, `strength`, `reg`, `rec`), `weightData`, `skillLines`, `recData`, `weightWeek`, `trainingWeeks`, `readySlots`; старые `weightCard`/`strengthSection`/`volumeSection`/`weeksDots` пока не удалены |
| sheets (после render: header) | `renderSheets`, `sheetWrap`, `tipBtn` — шторки внутри `#view`, кнопки через общий `data-act`: `tip`, `sheet-open/close`, `swap-open/close`, `calendar-*` |
| render: root / events | `render()`, `paintMeters`, `paintStagger`, один обработчик кликов по `data-act`; жест пальцем по графикам — `pointerdown/move/up` (`scrubWeek` для `svg[data-scrub]`, `scrubProgress` для `#progress-chart`), график во время жеста не перерисовывается |
| render: reviews | `renderReviews`, `review-open`, `review-list`; тексты только читаются из `Store.files` |

## Правила кода

- Стиль файла: ES5, однострочные функции, `var`, строки HTML через `+`, `esc()` для всего пользовательского.
- **CSP запрещает инлайн-стили** (`style="…"` в разметке блокируется). Динамику — через `data-*` и CSSOM после `render()` (`paintMeters`, `paintStagger`).
- Пропуск — не ноль: неизвестное значение не рисуется и не входит в среднее.
- Схема JSON и ключ `localStorage` `sport-journal.v1` не меняются без миграции и теста сохранности.
- Markdown из `weekly/`, `food/reviews/` и приватной `docs/training-guide.md` загружается через авторизованный pull в обёртке `sport-review.markdown`. В `rebuild()` эти пути пропускаются: они не являются месячной едой. Тексты не публиковать вместе с кодом и не отправлять через `touchPath`/`pushAll`.
- Комментарии — короткие, по-английски, объясняют «почему».

## Выпуск версии

Скилл `app-release` в приватном каталоге. Вкратце: поднять `?v=N` во всех `<link>/<script>` `index.html`, `CACHE` и `SHELL` в `sw.js`, подпись «версия N» в настройках (`app.js`), имя кеша в `tests/mobile.cjs`; новый модуль — добавить и в `index.html`, и в `SHELL`. Раздел версии — в `README.md`.

## Тесты

- Быстрые: `node tests/stats-unit.cjs`, `node tests/progress-unit.cjs`.
- Разборы: `node tests/reviews-unit.cjs`, `node tests/reviews.cjs` (синтетические тексты, приватность и чтение без записи).
- Браузерные (`mobile`, `daily-progress`, `health`, `data-preservation`): Playwright с системным Chrome (`channel: 'chrome'`), путь к пакету — через `NODE_PATH`. Данные синтетические.
- Исторически у `tests/data-preservation.cjs` отмечалось падение «Read-only navigation/download never writes to the mock remote». На изолированной baseline v14 от 01.11.2026 оно не воспроизвелось (38 PASS; с переходом v13→v14 — 48 PASS). Старое падение не является основанием игнорировать новый FAIL.

## Программы и прошлые циклы

- `sessions` может содержать несколько программ; `programs` — `[{key,title,sessions:[…]}]` — группирует их для переключателя дня. Список тренировок — `sessionKeys()`, проверка типа — `isGymType()`, не жёсткий `['A','L','B']`.
- `past` — закрытые циклы `{title,start,sessions,map}`: `findEx` и история упражнений ищут и там; `map` переводит старые типы дней в нынешние ключи (`typeOf(d)` для дат до `start`).
