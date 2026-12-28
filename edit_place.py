#!/usr/bin/env python3
"""Изменить или удалить карточку места.

Примеры:
  python edit_place.py --name "Джатилувих" --category "Достопримечательности"
  python edit_place.py --name "Эхо Бич" --delete
  python edit_place.py --list
"""

from __future__ import annotations

import argparse
import sys

from add_place import bump_versions, fail, find_category, find_district, load_guide, save_guide


def find_place(guide: dict, name: str) -> dict:
    needle = name.strip().lower()
    places = guide["places"]
    exact = [place for place in places if place["name"].lower() == needle or place["id"].lower() == needle]
    if len(exact) == 1:
        return exact[0]
    partial = [place for place in places if needle in place["name"].lower()]
    if len(partial) == 1:
        return partial[0]
    if not exact and not partial:
        fail(f"Карточка не найдена: {name}")
    matches = exact or partial
    listed = ", ".join(place["name"] for place in matches)
    fail(f"Название подходит к нескольким карточкам: {listed}")
    return {}


def main() -> None:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")

    parser = argparse.ArgumentParser(description="Изменить или удалить карточку места.")
    parser.add_argument("--name", help="Название карточки")
    parser.add_argument("--category", help="Заменить категорию: Виды, Достопримечательности, Пляжи")
    parser.add_argument("--add-category", help="Добавить категорию, не убирая текущие")
    parser.add_argument("--district", help="Новый район: Блабатух или blabatuh")
    parser.add_argument("--note", help="Новое описание на карточке")
    parser.add_argument("--delete", action="store_true", help="Удалить карточку и точку")
    parser.add_argument("--list", action="store_true", help="Показать карточки и категории")
    args = parser.parse_args()

    guide = load_guide()
    if args.list:
        for place in guide["places"]:
            extra = place.get("categories")
            category = ", ".join(extra) if extra else place.get("category")
            print(f"{place['name']} · {category}")
        return

    if not args.name:
        fail("Укажите --name. Список: python edit_place.py --list")
    if not args.delete and not args.category and not args.add_category and not args.district and args.note is None:
        fail("Укажите, что изменить: --category, --add-category, --district, --note или --delete")

    place = find_place(guide, args.name)

    if args.delete:
        guide["places"] = [item for item in guide["places"] if item["id"] != place["id"]]
        for day in guide.get("route", []):
            day["placeIds"] = [place_id for place_id in day.get("placeIds", []) if place_id != place["id"]]
        save_guide(guide)
        guide_version, script_version = bump_versions()
        print(f"Карточка «{place['name']}» удалена.")
        print(f"Версии: guide.json?v={guide_version}, app.js?v={script_version}")
        return

    if args.category:
        label = find_category(args.category)
        place["category"] = label
        if "categories" in place:
            place["categories"] = [label]
    if args.add_category:
        label = find_category(args.add_category)
        current = list(place.get("categories") or [place.get("category")])
        labels = []
        for item in current:
            resolved = find_category(item)
            if resolved not in labels:
                labels.append(resolved)
        if label not in labels:
            labels.append(label)
        place["category"] = labels[0]
        place["categories"] = labels
    if args.district:
        place["district"] = find_district(guide, args.district)
    if args.note is not None:
        place["note"] = args.note.strip()

    save_guide(guide)
    guide_version, script_version = bump_versions()
    print(f"Карточка «{place['name']}» обновлена.")
    print(f"Район: {place.get('district')}")
    print(f"Категория: {place.get('category')}")
    print(f"Версии: guide.json?v={guide_version}, app.js?v={script_version}")


if __name__ == "__main__":
    main()
