"""Build a local, offline dashboard from Plantrace's WSGI access log and application spans."""
import argparse
import json
import math
import re
import sys
from collections import defaultdict
from html import escape
from pathlib import Path


def summarize(lines):
    runs = defaultdict(list)
    for line in lines:
        try:
            span = json.loads(line)
        except ValueError:
            continue
        if not isinstance(span, dict) or not re.fullmatch("[a-f0-9]{32}", str(span.get("trace_id"))):
            continue
        if span.get("span") in ("engine.analyze", "journal.record"):
            runs[span["trace_id"]].append(span)
    if not runs:
        raise ValueError("No structured spans. Run smoke_api.py first.")
    times, rows = [], []
    alerts = 0
    for tid, spans in runs.items():
        elapsed = sum(s["duration_ms"] for s in spans)
        times.append(elapsed)
        events = [(s["span"], s["outcome"]) for s in spans]
        complete = (events[0] in [("engine.analyze", s) for s in ("ok", "review", "retake")]
                    and events[1:] == [("journal.record", "stored")])
        alert = not complete or elapsed > 2000 or any(s["tokens"] or s["llm_calls"] for s in spans)
        alerts += int(alert)
        log = " → ".join(f"{s['span']} · {s['outcome']} ({s['duration_ms']:.1f} мс)" for s in spans)
        rows.append((tid, round(elapsed, 1), log, alert))
    return rows, sorted(times)[math.ceil(.95 * len(times))-1], alerts


# Keep only known routes and numeric response fields. Never publish client
# addresses, query strings, request bodies or raw lines in the report.
ACCESS = re.compile(
    r'\S+ - - \[(\d{2}/[A-Za-z]{3}/\d{4} \d{2}:\d{2}:\d{2})\] '
    r'"(GET /health|POST /v1/plans) HTTP/1\.[01]" ([1-5]\d{2}) (\d+)'
)


def report_page(content):
    """Embed the shared theme so local snapshots also open offline."""
    root = Path(__file__).resolve().parents[1]
    theme = (root / "frontend/theme.css").read_text(encoding="utf-8")
    style = (root / "monitoring/dashboard.css").read_text(encoding="utf-8")
    return f"""<!doctype html><html lang="ru"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Plantrace · Диагностика</title><style>{theme}{style}</style></head>
<body><header><div class="brand"><svg viewBox="0 0 28 28" fill="none" stroke="currentColor"
stroke-linejoin="round" aria-hidden="true"><path d="M3 25V3H25V17H15V25ZM3 14H9M15 3V10M21 25H26"/>
</svg><strong>Plantrace</strong></div><span>Диагностика</span></header>
<main>{content}</main></body></html>"""


def render(lines, source="Compose"):
    plans, probes, stamps = [], [], []

    def collect():
        for line in lines:
            match = ACCESS.fullmatch(line.strip())
            if not match:
                yield line
                continue
            stamp, route, code, size = match.groups()
            stamps.append(stamp)
            records = probes if route == "GET /health" else plans
            records.append((stamp, route, int(code), int(size)))

    rows, p95, alerts = summarize(collect())
    failures = sum(code >= 500 for _, _, code, _ in plans + probes)
    rejected = sum(400 <= code < 500 for _, _, code, _ in plans)
    successful = sum(200 <= code < 300 for _, _, code, _ in plans)
    healthy = sum(code == 200 for _, _, code, _ in probes)
    alerts += failures
    access = "".join(
        f'<tr><td>{stamp}</td><td>{route}</td><td>{code}</td><td>{size}</td></tr>'
        for stamp, route, code, size in reversed(plans[-50:] + probes[-1:])
    )
    if not access:
        access = '<tr><td colspan="4">Нет записей HTTP в выгрузке</td></tr>'
        alerts += 1
    period = f"{stamps[0]} — {stamps[-1]} UTC" if stamps else "без времени HTTP"
    body = ""
    for tid, elapsed, log, alert in reversed(rows):
        mark = ' class="alert"' if alert else ''
        body += (f'<tr{mark}><td><code>{tid}</code></td><td>{elapsed}</td>'
                 f'<td>{escape(log)}</td><td>{"Проверить" if alert else "OK"}</td></tr>')
    return report_page(f"""<small>Снимок · {escape(source)} · {period}</small>
<h2>Метрики HTTP</h2>
<p>Загрузок — {len(plans)} · 2xx — {successful} · 4xx — {rejected} ·
Проверки готовности с 200 — {healthy} из {len(probes)} · 5xx всего — {failures}</p>
<h2>Запросы HTTP</h2>
<small>Последняя проверка готовности и до 50 последних загрузок. Источник — строки доступа WSGI.</small>
<table><tr><th>Время контейнера</th><th>Запрос</th><th>HTTP</th><th>Байт в ответе</th></tr>{access}</table>
<h2>Этапы обработки</h2>
<p>Запросов со спанами — {len(rows)}　 ·　 p95 — {p95:.1f} мс　 ·　 Сигналов — {alerts}</p>
<table><tr><th>Trace ID</th><th>Сумма, мс</th><th>Журнал этапов</th><th>Контроль</th></tr>{body}</table>
<small>Сумма длительностей этапов без сети браузера. Снимок журнала на момент выгрузки.</small>"""), alerts


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    parser.add_argument("--gate", action="store_true")
    parser.add_argument("--source", default="Compose")
    args = parser.parse_args()
    html, alerts = render(sys.stdin, args.source)
    args.output.write_text(html, encoding="utf-8")
    print(f"{args.output} alerts={alerts}")
    if args.gate and alerts:
        raise SystemExit(1)


def recent(path):
    """Render a read-only view of committed analyses. No HTTP uptime inference."""
    import sqlite3
    from contextlib import closing

    if not Path(path).exists():
        return report_page("<p>В журнале ещё нет запусков.</p>")
    try:
        with closing(sqlite3.connect(Path(path).as_uri()+"?mode=ro", uri=True, timeout=1)) as db:
            rows = db.execute(
                "SELECT created_utc, model, status, elapsed_ms, id FROM run "
                "ORDER BY created_utc DESC, rowid DESC LIMIT 50"
            ).fetchall()
    except sqlite3.Error:
        return report_page("<p>Журнал недоступен. Обновите страницу через несколько секунд.</p>")
    cells = "".join("<tr>"+"".join(f"<td>{escape(str(v))}</td>" for v in row)+"</tr>" for row in rows)
    return report_page("<h2>Последние запуски</h2>"
                       "<small>До 50 записей из журнала Docker. Обновите страницу для повторной сверки.</small>"
                       "<table><tr><th>Время UTC</th><th>Модель</th><th>Решение</th>"
                       "<th>Обработка, мс</th><th>ID запуска</th></tr>"+cells+"</table>")
