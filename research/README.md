# Проверка распознавания на сервере

Исследовательская часть ЛР2. Точка входа работает отдельно от редактора и GitHub Pages. Веса, пользовательские файлы и данные обучения не входят в репозиторий. Используем собственные S01 и S02 и меняем способ изображения стены при неизменном эталоне.

## Источник и границы

[Kalervo et al., CubiCasa5K](https://arxiv.org/abs/1904.01920), [официальный репозиторий и ссылка на веса](https://github.com/CubiCasa/CubiCasa5k#evaluation), [архитектура авторов](https://github.com/CubiCasa/CubiCasa5k/blob/master/floortrans/models/hg_furukawa_original.py). Авторы указывают [CC BY-NC 4.0](https://github.com/CubiCasa/CubiCasa5k/blob/master/LICENSE). Используем для учебного исследования с указанием авторства. Для коммерческой версии потребуется проверить права на данные и веса отдельно. Взвешиваем собственное обучение на разрешённых материалах.

Наш вариант на PyTorch реализует прямой проход hourglass функциональными операциями на CPU, без вращений и оригинальной полигонализации. Это отдельный тест, цифры из статьи не переносим. Работаем с RGB, диапазон от −1 до 1. Используем только классы wall, door и window, при пересечении отдаём приоритет проёму. [Алгоритм выделения осей](vector.py) не определяет, какая часть этажа относится к квартире. Метод smoothed служит для исследования потери деталей при сглаживании и не используется сервером.

## Воспроизведение

Проверено на Python 3.12, macOS arm64, Node 24, CPU, 4 потока PyTorch. Запуск из корня. Загрузите файл весов по ссылке Evaluation у авторов. В примере файл находится в Downloads. Сверяем SHA-256 перед загрузкой с weights_only=True. Для нового окружения потребуется место под PyTorch.

```sh
python3.12 -m venv .venv-ml
. .venv-ml/bin/activate
python -m pip install -r research/requirements.txt
export CUBI_WEIGHTS="$HOME/Downloads/model_best_val_loss_var.pkl"
shasum -a 256 "$CUBI_WEIGHTS"
python research/paired.py "$CUBI_WEIGHTS" > /tmp/paired.jsonl
diff -u research/results.jsonl /tmp/paired.jsonl
python research/server.py "$CUBI_WEIGHTS"
```

Контрольная сумма — `dd20b4e1bf1d670f2125107b079df06958b1ccd36e49a464ab739aeb00b8e7a2`. Если загрузка недоступна, можно изучить [сохранённые результаты](results.jsonl). Автозагрузки в CI нет.

Из второго терминала в корне проекта выполните

```sh
curl -fsS http://127.0.0.1:8791/health
curl -fsS -H 'Content-Type: image/png' --data-binary @docs/quality/golden-dataset/S01-rectangle.png http://127.0.0.1:8791/research/segments
curl -fsS -H 'Content-Type: image/png' --data-binary @docs/quality/golden-dataset/S03-faint.png http://127.0.0.1:8791/research/segments
```

Ожидаем diagnostic, затем retry. Публичный доступ и CORS не включены, сервер обрабатывает запросы последовательно. Остановка Ctrl+C. Пределы и коды в [OpenAPI](../api/openapi.yaml), методика и ограничения в [журнале](../docs/experiments/lab2.md).
