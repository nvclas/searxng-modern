// SPDX-License-Identifier: AGPL-3.0-or-later

import { listen } from "../toolkit.ts";
import { getElement } from "../util/getElement.ts";

const searchForm: HTMLFormElement = getElement<HTMLFormElement>("search");
const searchInput: HTMLInputElement = getElement<HTMLInputElement>("q");
const searchReset: HTMLButtonElement = getElement<HTMLButtonElement>("clear_search");

const isMobile: boolean = window.matchMedia("(max-width: 50em)").matches;
const isResultsPage: boolean = document.querySelector("main")?.id === "main_results";

const categoryButtons: HTMLButtonElement[] = Array.from(
  document.querySelectorAll<HTMLButtonElement>("#categories_container button.category")
);
const headerDropdowns: HTMLDetailsElement[] = Array.from(
  document.querySelectorAll<HTMLDetailsElement>("details.header_dropdown")
);

if (headerDropdowns.length > 0) {
  listen("click", document, (event: MouseEvent) => {
    const clickedDropdown =
      event.target instanceof Element ? event.target.closest("details.header_dropdown") : null;
    for (const dropdown of headerDropdowns) {
      if (dropdown !== clickedDropdown) {
        dropdown.open = false;
      }
    }
  });

  listen("keydown", document, (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      for (const dropdown of headerDropdowns) {
        if (dropdown.open) {
          dropdown.open = false;
          dropdown.querySelector("summary")?.focus();
        }
      }
    }
  });

  for (const dropdown of headerDropdowns) {
    listen("toggle", dropdown, () => {
      if (dropdown.open) {
        for (const otherDropdown of headerDropdowns) {
          if (otherDropdown !== dropdown) {
            otherDropdown.open = false;
          }
        }
      }
    });
  }
}

// focus search input on large screens
if (!(isMobile || isResultsPage)) {
  searchInput.focus();
}

// On mobile, move cursor to the end of the input on focus
if (isMobile) {
  listen("focus", searchInput, () => {
    // Defer cursor move until the next frame to prevent a visual jump
    requestAnimationFrame(() => {
      const end = searchInput.value.length;
      searchInput.setSelectionRange(end, end);
      searchInput.scrollLeft = searchInput.scrollWidth;
    });
  });
}

listen("click", searchReset, (event: MouseEvent) => {
  event.preventDefault();
  searchInput.value = "";
  searchInput.focus();
});

for (const button of categoryButtons) {
  listen("click", button, (event: MouseEvent) => {
    if (event.shiftKey) {
      event.preventDefault();
      button.classList.toggle("selected");
      return;
    }

    // deselect all other categories
    for (const categoryButton of categoryButtons) {
      categoryButton.classList.toggle("selected", categoryButton === button);
    }
  });
}

// filters below the tabs (results page only): changing a filter reloads the results
const searchHeader = document.getElementById("search_header");
const toolsRow = document.getElementById("search_tools_row");
if (toolsRow) {
  for (const element of toolsRow.querySelectorAll<HTMLElement>("select, input[name='time_range']")) {
    listen("change", element, () => searchForm.submit());
  }
}

// show / hide the filter row
const toolsToggle = document.getElementById("search_tools_toggle");
if (toolsToggle && searchHeader) {
  listen("click", toolsToggle, () => {
    const open = searchHeader.classList.toggle("tools-open");
    toolsToggle.setAttribute("aria-expanded", String(open));
  });
}

// The tabs stick to the top of the page while scrolling. Mark that state, so
// the CSS can add a shadow below the sticky header.
if (isResultsPage && searchHeader) {
  const root = document.documentElement;
  let ticking = false;

  const update = (): void => {
    ticking = false;
    // the first grid row (logo / search box) scrolls out of view, the rest sticks
    const [firstRow] = getComputedStyle(searchHeader).gridTemplateRows.split(" ");
    const hiddenHeight = Number.parseFloat(firstRow ?? "0") || 0;
    root.classList.toggle("header-stuck", window.scrollY > hiddenHeight);
  };

  window.addEventListener(
    "scroll",
    () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    },
    { passive: true }
  );
  update();
}

// override searchForm submit event
listen("submit", searchForm, (event: Event) => {
  event.preventDefault();

  if (categoryButtons.length > 0) {
    const searchCategories = getElement<HTMLInputElement>("selected-categories");
    searchCategories.value = categoryButtons
      .filter((button) => button.classList.contains("selected"))
      .map((button) => button.name.replace("category_", ""))
      .join(",");
  }

  searchForm.submit();
});
