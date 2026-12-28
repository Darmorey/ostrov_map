#!/usr/bin/env python3
"""Добавить карточку места в путеводитель.

Пример:
  python add_place.py --name "Diamond Beach" --district "Нуса Пенида" --category "Пляжи" --note "Описание" --maps "https://maps.app.goo.gl/..." --image "C:\\фото.jpg"
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent
GUIDE_PATH = ROOT / "data" / "guide.json"
APP_PATH = ROOT / "js" / "app.js"
INDEX_PATH = ROOT / "index.html"
IMAGES = ROOT / "images"

CATEGORIES = {
    "see": "Виды",
    "sight": "Достопримечательности",
    "eat": "Еда",
    "stay": "Жильё",
    "beach": "Пляжи",
    "surf": "Серфинг",
    "yoga": "Йога",
    "fun": "Развлечения",
    "practical": "Другое",
}

TRANSLIT = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ё": "e",
    "ж": "zh", "з": "z", "и": "i", "й": "y", "к": "k", "л": "l", "м": "m",
    "н": "n", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u",
    "ф": "f", "х": "h", "ц": "ts", "ч": "ch", "ш": "sh", "щ": "sch",
    "ъ": "", "ы": "y", "ь": "", "э": "e", "ю": "yu", "я": "ya",
}


def fail(message: str) -> None:
    print(message, file=sys.stderr)
    raise SystemExit(1)


def load_guide() -> dict:
    return json.loads(GUIDE_PATH.read_text(encoding="utf-8"))


def save_guide(guide: dict) -> None:
    GUIDE_PATH.write_text(json.dumps(guide, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def slugify(name: str) -> str:
    text = "".join(TRANSLIT.get(char, char) for char in name.lower())
    text = re.sub(r"[^a-z0-9]+", "-", text).strip("-")
    return text or "place"


def find_district(guide: dict, value: str) -> str:
    needle = value.strip().lower()
    for district in guide["districts"]:
        if needle in {district["id"].lower(), district["name"].lower()}:
            return district["id"]
    names = ", ".join(district["name"] for district in guide["districts"])
    fail(f"Район не найден: {value}. Есть: {names}")
    return ""


def find_category(value: str) -> str:
    needle = value.strip().lower()
    if needle == "достопремечательности":
        return "Достопримечательности"
    for key, label in CATEGORIES.items():
        if needle in {key, label.lower()}:
            return label
    labels = ", ".join(CATEGORIES.values())
    fail(f"Категория не найдена: {value}. Есть: {labels}")
    return ""


def parse_point(text: str) -> tuple[float, float] | None:
    source = text.strip()
    patterns = [
        r"!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)",
        r"@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)",
        r"(?:q|query|destination|ll)=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)",
        r"^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$",
    ]
    for pattern in patterns:
        match = re.search(pattern, source)
        if not match:
            continue
        lat = float(match.group(1))
        lng = float(match.group(2))
        if -90 <= lat <= 90 and -180 <= lng <= 180:
            return lat, lng
    return None


def resolve_maps(url: str) -> tuple[float, float]:
    point = parse_point(url)
    if point:
        return point
    request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    try:
        with urllib.request.urlopen(request, timeout=25) as response:
            final_url = response.geturl()
    except Exception as error:
        fail(f"Не удалось открыть ссылку на карту: {error}")
    point = parse_point(final_url)
    if not point:
        fail("В ссылке нет координат. Откройте место в Google Maps и скопируйте адрес, где есть @ и два числа.")
    return point


def bump_versions() -> tuple[int, int]:
    app = APP_PATH.read_text(encoding="utf-8")
    index = INDEX_PATH.read_text(encoding="utf-8")
    guide_match = re.search(r"data/guide\.json\?v=(\d+)", app)
    script_match = re.search(r"js/app\.js\?v=(\d+)", index)
    if not guide_match or not script_match:
        fail("Не нашёл версии guide.json или app.js. Карточка записана, но кэш не обновлён.")
    guide_version = int(guide_match.group(1)) + 1
    script_version = int(script_match.group(1)) + 1
    APP_PATH.write_text(app.replace(guide_match.group(0), f"data/guide.json?v={guide_version}", 1), encoding="utf-8")
    INDEX_PATH.write_text(index.replace(script_match.group(0), f"js/app.js?v={script_version}", 1), encoding="utf-8")
    return guide_version, script_version


def copy_image(source: str, place_id: str) -> str:
    path = Path(source)
    if not path.is_file():
        fail(f"Фото не найдено: {source}")
    IMAGES.mkdir(exist_ok=True)
    suffix = path.suffix.lower() or ".jpg"
    target = IMAGES / f"{place_id}{suffix}"
    if path.resolve() != target.resolve():
        shutil.copy2(path, target)
    return f"images/{target.name}"


def insert_place(guide: dict, place: dict) -> None:
    places = guide["places"]
    if any(item["id"] == place["id"] for item in places):
        fail(f"Место с id {place['id']} уже есть. Укажите другой --id.")
    index = next((i for i, item in enumerate(places) if item["id"] == "dps"), len(places))
    places.insert(index, place)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Добавить карточку места в путеводитель.")
    parser.add_argument("--name", help="Название на карточке")
    parser.add_argument("--district", help="Район: Нуса Пенида или nusa-penida")
    parser.add_argument("--category", help="Категория: Пляжи или beach")
    parser.add_argument("--note", help="Описание на карточке")
    parser.add_argument("--maps", help="Ссылка Google Maps или координаты")
    parser.add_argument("--image", help="Путь к фото")
    parser.add_argument("--id", help="Короткий id латиницей. Если не указан, соберётся из названия")
    parser.add_argument("--more", action="append", default=[], help="Строка для блока Подробнее. Можно повторить")
    parser.add_argument("--url", help="Ссылка на статью")
    parser.add_argument("--dry-run", action="store_true", help="Показать карточку и не записывать")
    parser.add_argument("--list", action="store_true", help="Показать районы и категории")
    return parser


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")

    args = build_parser().parse_args()
    guide = load_guide()

    if args.list:
        print("Районы:")
        for district in guide["districts"]:
            print(f"  {district['name']}  ({district['id']})")
        print("Категории:")
        for key, label in CATEGORIES.items():
            print(f"  {label}")
        return

    missing = [name for name in ("name", "district", "category", "note", "maps") if not getattr(args, name)]
    if missing:
        fail("Не хватает: " + ", ".join("--" + name for name in missing) + ". Список районов: python add_place.py --list")

    place_id = args.id or slugify(args.name)
    if any(item["id"] == place_id for item in guide["places"]):
        fail(f"Место с id {place_id} уже есть. Укажите другой --id.")
    lat, lng = resolve_maps(args.maps)
    place = {
        "id": place_id,
        "name": args.name.strip(),
        "district": find_district(guide, args.district),
        "category": find_category(args.category),
        "lat": lat,
        "lng": lng,
        "note": args.note.strip(),
    }
    if args.image:
        place["image"] = copy_image(args.image, place_id) if not args.dry_run else f"images/{place_id}{Path(args.image).suffix.lower() or '.jpg'}"
    if args.more or args.url:
        more = {}
        if args.more:
            more["items"] = [item.strip() for item in args.more if item.strip()]
        if args.url:
            more["url"] = args.url.strip()
        place["more"] = more

    print(json.dumps(place, ensure_ascii=False, indent=2))
    if args.dry_run:
        print("Проверка без записи.")
        return

    insert_place(guide, place)
    save_guide(guide)
    guide_version, script_version = bump_versions()
    print(f"Карточка «{place['name']}» добавлена.")
    print(f"Версии: guide.json?v={guide_version}, app.js?v={script_version}")
    print("Обновите страницу: http://127.0.0.1:8765/")


if __name__ == "__main__":
    main()
