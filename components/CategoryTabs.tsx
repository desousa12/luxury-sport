"use client";

import type { TeamCategory } from "../types/menu";

type CategoryTabsProps = {
  categories: TeamCategory[];
  selectedCategory: string;
  onSelect: (categoryId: string) => void;
};

export function CategoryTabs({
  categories,
  selectedCategory,
  onSelect,
}: CategoryTabsProps) {
  return (
    <div className="category-tabs">
      <div className="category-tabs__inner">
        {categories.map((category) => {
          const isSelected = selectedCategory === category.id;
          const isUrban = category.name
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .trim()
            .toLocaleLowerCase() === "urbano";

          return (
            <button
              key={category.id}
              type="button"
              onClick={() => onSelect(category.id)}
              className={[
                "shrink-0 whitespace-nowrap rounded-full border px-4 py-2 text-sm font-medium transition",
                isSelected
                  ? "category-tab category-tab--active"
                  : "category-tab",
                isUrban ? "category-tab--urban" : "",
              ].join(" ")}
            >
              {category.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}
