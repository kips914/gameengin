# AstraForge 3D — Редактор Уровней (Electron)

Unity-подобный редактор уровней для движка **AstraForge 3D Mobile Engine v2.0**.
Оборачивает веб-студию (`../studio`) в окно Chromium и собирается в Windows EXE
из Linux через Electron + electron-builder.

## Запуск в режиме разработки

```bash
cd desktop
npm install
npm start
```

## Сборка Windows EXE (portable, без установщика)

```bash
cd desktop
npm install
npm run dist
```

Готовый одиночный исполняемый файл появится в `desktop/dist/`:
`AstraForge-Level-Editor-2.0.0.exe` (portable-сборка, запускается без прав администратора).

> Сборка Windows из-под Linux возможна благодаря `portable`-цели electron-builder
> (не требует Wine). Для NSIS-инсталлятора потребовался бы Wine.

## Структура

- `main.js` — Electron `BrowserWindow` + встроенный статический сервер
  (отдаёт `studio/` и `engine/` по HTTP, чтобы ES-модули грузились без ошибок CORS `file://`).
- `../studio` — веб-редактор (Hierarchy, Inspector, Viewport, сохранение/загрузка JSON).
- `../engine/web` — движок AstraForge 3D (мульти-объектная сцена, физика, карты, графика).

## Функции редактора

- **Иерархия** — дерево объектов сцены, выбор, дублирование, переименование, удаление.
- **Инспектор** — фигура (6 мешей), материал (PBR/LiteRay), позиция/вращение/масштаб, вес и физика.
- **Вьюпорт** — сетка, камера (orbit), перетаскивание для вращения выбранного объекта.
- **Карты** — 5 локаций (Студия, Дома, Город, Рампы, Кибер-Город).
- **Графика** — пресеты, LiteRay™/HyperOpt™/NanoGI™/MicroShadow™.
- **Уровень** — Новый / Открыть / Сохранить / Экспорт в JSON.
