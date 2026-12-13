# Plantrace · схема квартиры для объявления

[ЛР1 постановка и эксперимент](https://github.com/mrak2n/plantrace/tree/lab1-solo-initiation)
[ЛР2 редактор, архитектура и проверки](https://github.com/mrak2n/plantrace/tree/lab2-solo-design)
https://github.com/mrak2n/plantrace/pulls

[![CI](https://github.com/mrak2n/plantrace/actions/workflows/ci.yml/badge.svg?branch=lab2-solo-design)](https://github.com/mrak2n/plantrace/actions)
[Открыть первый эксперимент](https://mrak2n.github.io/plantrace/hello.html) · [Карта проверки ЛР1](docs/lab1.md) · [Протокол до прогона](docs/experiments/protocol.md)

Риелтор получает скан, проверяет предложенные стены и проёмы, сам подписывает помещения и скачивает PNG. Это ограниченная часть [БЗ28](https://sii.sergeivolchkov.ru/projects/obyavlenie-iz-obhoda). ЛР1 содержит воспроизводимый эксперимент и статическую страницу с результатом S01. Интерактивный редактор относится к ЛР2. Публичные данные полностью синтетические.

## Что показала ЛР2

[Карта критериев](docs/lab2.md) · [Результаты](docs/experiments/lab2.md) · [Реальные скриншоты на синтетике](frontend/prototype/README.md) · [Запуск нейросети](research/README.md)

Прототип редактора использует прежнее геометрическое ядро. Оно прошло 21 из 25 читаемых случаев отладочного набора. При замене сплошных стен двумя штрихами обе контрольные квартиры перестали распознаваться. Серверный эксперимент с обученной моделью сохранил часть стен, но потерял окно по принятому критерию. Он запускается отдельно и не выдаёт готовый PNG. На GitHub Pages остаётся статическая демонстрация ЛР1. Готовность к реальным объявлениям не подтверждена.

## Чистый запуск

```sh
git clone -b lab2-solo-design https://github.com/mrak2n/plantrace.git
cd plantrace
docker compose -f compose.dev.yml up --wait
curl -fsS http://127.0.0.1:8080/health.json
```

Откройте http://127.0.0.1:8080/ для редактора, /hello.html для опыта ЛР1. Остановка через `docker compose -f compose.dev.yml down`. Переменные перечислены в [.env.example](.env.example). Для просмотра без Docker достаточно Python 3.10+ и команд `python3 scripts/build.py`, затем `open dist/index.html` на macOS. Для тестов нужны Node 22+ и Python с Pillow.

```sh
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements-dev.txt
python scripts/check.py
python scripts/evaluate.py > /tmp/plantrace.jsonl
```

## Структура и работа с изменениями

- `frontend/` содержит обработчик и страницу. `scripts/` собирает сайт и считает метрики. `tests/` проверяет поведение.
- `docs/` содержит решения, исследования, эксперименты и эталоны. [Публикация](docs/deploy.md) описывает CI/CD.
- Автор проекта — владелец репозитория. Все четыре направления описаны для индивидуальной работы. Назначение роли и формат сдачи не подтверждены.
- Предварительные базы — ЛР1 → main, ЛР2 → lab1-solo-initiation. Шаблон PR находится в .github. До подтверждения порядка и успешной проверки слияния не проводим. Для обычных изменений используем отдельную ветку и PR. Обязательность CI здесь является правилом работы. Серверную защиту ветки проверяем отдельно.
