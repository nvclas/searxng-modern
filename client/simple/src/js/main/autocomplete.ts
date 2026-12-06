// SPDX-License-Identifier: AGPL-3.0-or-later

import { http, listen, settings } from "../toolkit.ts";
import { assertElement } from "../util/assertElement.ts";

// -- search history (stored locally in the browser, never sent anywhere) -------

const HISTORY_KEY = "sxng-history";
const HISTORY_MAX = 8;

const loadHistory = (): string[] => {
  try {
    const items: unknown = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]");
    return Array.isArray(items) ? items.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
};

const saveHistory = (items: string[]): void => {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, HISTORY_MAX)));
  } catch {
    // storage is not available (e.g. private mode), the history is optional
  }
};

const rememberQuery = (query: string): void => {
  const value = query.trim();
  if (!value) return;

  const lower = value.toLowerCase();
  saveHistory([value, ...loadHistory().filter((item) => item.toLowerCase() !== lower)]);
};

const forgetQuery = (query: string): void => {
  saveHistory(loadHistory().filter((item) => item !== query));
};

// -- dropdown -----------------------------------------------------------------

const qInput = document.getElementById("q") as HTMLInputElement | null;
assertElement(qInput);

const autocomplete: HTMLElement | null = document.querySelector<HTMLElement>(".autocomplete");
const autocompleteList: HTMLUListElement | null = document.querySelector<HTMLUListElement>(".autocomplete ul");
const searchForm = document.querySelector<HTMLFormElement>("#search");

const minLength = settings.autocomplete_min ?? 2;
const useSuggestions = Boolean(settings.autocomplete);

const submitQuery = (query: string): void => {
  qInput.value = query;
  searchForm?.submit();
};

const renderHistory = (): void => {
  if (!(autocomplete && autocompleteList)) return;

  const typed = qInput.value.trim().toLowerCase();
  const items = loadHistory().filter((item) => item.toLowerCase() !== typed && item.toLowerCase().includes(typed));

  autocompleteList.replaceChildren();
  autocomplete.classList.add("open");

  const removeLabel = document.getElementById("clear_search")?.getAttribute("aria-label") ?? "";
  const fragment = new DocumentFragment();

  for (const item of items) {
    const li = document.createElement("li");
    li.className = "history";

    const text = document.createElement("span");
    text.textContent = item;

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "history-remove";
    remove.setAttribute("aria-label", `${removeLabel} ${item}`.trim());

    // "mousedown" is used instead of "click", because the input loses the focus (and the list is closed) before
    listen("mousedown", remove, (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      forgetQuery(item);
      renderHistory();
    });
    listen("mousedown", li, () => submitQuery(item));

    li.append(text, remove);
    fragment.append(li);
  }

  autocompleteList.append(fragment);
};

const fetchResults = async (query: string): Promise<void> => {
  try {
    const res = await http("GET", `./autocompleter?q=${encodeURIComponent(query)}`);

    const results = await res.json();

    assertElement(autocomplete);
    assertElement(autocompleteList);

    autocomplete.classList.add("open");
    autocompleteList.replaceChildren();

    // show an error message that no result was found
    if (results?.[1]?.length === 0) {
      const noItemFoundMessage = Object.assign(document.createElement("li"), {
        className: "no-item-found",
        textContent: settings.translations?.no_item_found ?? "No results found"
      });
      autocompleteList.append(noItemFoundMessage);
      return;
    }

    const fragment = new DocumentFragment();

    for (const result of results[1]) {
      const li = Object.assign(document.createElement("li"), { textContent: result });

      listen("mousedown", li, () => submitQuery(result));

      fragment.append(li);
    }

    autocompleteList.append(fragment);
  } catch (error) {
    console.error("Error fetching autocomplete results:", error);
  }
};

let timeoutId: number;

listen("input", qInput, () => {
  clearTimeout(timeoutId);

  const query = qInput.value;

  if (!useSuggestions || query.length < minLength) {
    renderHistory();
    return;
  }

  timeoutId = window.setTimeout(async () => {
    if (query === qInput.value) {
      await fetchResults(query);
    }
  }, 300);
});

if (searchForm) {
  listen("submit", searchForm, () => rememberQuery(qInput.value));
}

if (autocompleteList) {
  listen("keydown", qInput, (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      autocomplete?.classList.remove("open");
    }
  });
  listen("keyup", qInput, (event: KeyboardEvent) => {
    const listItems = [...autocompleteList.children] as HTMLElement[];

    const currentIndex = listItems.findIndex((item) => item.classList.contains("active"));
    let newCurrentIndex = -1;

    switch (event.key) {
      case "ArrowUp": {
        const currentItem = listItems[currentIndex];
        if (currentItem && currentIndex >= 0) {
          currentItem.classList.remove("active");
        }
        // we need to add listItems.length to the index calculation here because the JavaScript modulos
        // operator doesn't work with negative numbers
        newCurrentIndex = (currentIndex - 1 + listItems.length) % listItems.length;
        break;
      }
      case "ArrowDown": {
        const currentItem = listItems[currentIndex];
        if (currentItem && currentIndex >= 0) {
          currentItem.classList.remove("active");
        }
        newCurrentIndex = (currentIndex + 1) % listItems.length;
        break;
      }
      case "Enter":
        if (autocomplete) {
          autocomplete.classList.remove("open");
        }
        break;
      default:
        break;
    }

    if (newCurrentIndex !== -1) {
      const selectedItem = listItems[newCurrentIndex];
      if (selectedItem) {
        selectedItem.classList.add("active");

        if (!selectedItem.classList.contains("no-item-found")) {
          const qInput = document.getElementById("q") as HTMLInputElement | null;
          if (qInput) {
            qInput.value = selectedItem.textContent ?? "";
          }
        }
      }
    }
  });

  listen("blur", qInput, () => {
    autocomplete?.classList.remove("open");
  });

  listen("focus", qInput, () => {
    // suggestions are loaded while typing, show the history until then
    if (!useSuggestions || qInput.value.length < minLength) {
      renderHistory();
    } else {
      void fetchResults(qInput.value);
    }
  });
}
