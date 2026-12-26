// soundadam/design — Zero-Dependency Popover Progressive <select> Enhancer
// Pairs with web/controls.css (.ui-select*). Features:
// - Native Top-Layer Popover API (renders cleanly above <dialog>)
// - Full IME composition protection via ./ime.js (isComposing + onComposedInput)
// - WAI-ARIA listbox contract: aria-controls, stable option IDs, tabIndex = -1, aria-activedescendant
// - Host <dialog> cancel interception so Escape closes the open menu without closing the parent dialog
// - Locked vertical flip direction while open + auto-close when scrolled out of the visible viewport/clip
// - Clean instance.destroy() lifecycle restoring the native <select>

import { isComposing, onComposedInput } from "./ime.js";

const SEARCH_THRESHOLD = 8;
const instances = new Map();
let activeInstance = null;
let globalListenersBound = false;
let nextUid = 1;

function isCoarseTouchDevice() {
	return Boolean(
		typeof window !== "undefined" &&
			window.matchMedia &&
			window.matchMedia("(pointer: coarse)").matches
	);
}

function onGlobalPointerDown(e) {
	if (!activeInstance) return;
	const { wrapper, popover } = activeInstance;
	if (wrapper.contains(e.target) || popover.contains(e.target)) return;
	activeInstance.close(false);
}

function onGlobalResize() {
	if (activeInstance) activeInstance.positionPopover(true);
}

function onGlobalScroll(e) {
	if (!activeInstance) return;
	if (activeInstance.popover.contains(e.target)) return;
	activeInstance.positionPopover(false);
}

function bindGlobalListeners() {
	if (globalListenersBound || typeof document === "undefined") return;
	globalListenersBound = true;
	document.addEventListener("pointerdown", onGlobalPointerDown, true);
	window.addEventListener("resize", onGlobalResize, { passive: true });
	document.addEventListener("scroll", onGlobalScroll, { capture: true, passive: true });
}

function isTriggerClippedOut(trigger) {
	const rect = trigger.getBoundingClientRect();
	if (rect.width === 0 && rect.height === 0) return true;
	if (rect.bottom <= 0 || rect.top >= window.innerHeight) return true;
	if (rect.right <= 0 || rect.left >= window.innerWidth) return true;

	let parent = trigger.parentElement;
	while (parent && parent !== document.body && parent !== document.documentElement) {
		const style = window.getComputedStyle(parent);
		const overflowY = style.overflowY;
		const overflowX = style.overflowX;
		if (
			overflowY === "auto" ||
			overflowY === "scroll" ||
			overflowY === "hidden" ||
			overflowY === "clip" ||
			overflowX === "auto" ||
			overflowX === "scroll" ||
			overflowX === "hidden" ||
			overflowX === "clip"
		) {
			const clip = parent.getBoundingClientRect();
			if (
				rect.bottom <= clip.top ||
				rect.top >= clip.bottom ||
				rect.right <= clip.left ||
				rect.left >= clip.right
			) {
				return true;
			}
		}
		parent = parent.parentElement;
	}
	return false;
}

export function enhanceSelect(selectEl, options = {}) {
	if (!selectEl) return null;
	if (instances.has(selectEl)) return instances.get(selectEl);

	bindGlobalListeners();

	const uid = `ui-sel-${nextUid++}`;
	const listId = `${uid}-listbox`;
	const origTabIndex = selectEl.getAttribute("tabindex");
	const isCompact =
		Boolean(options.compact) ||
		selectEl.classList.contains("select-compact") ||
		selectEl.classList.contains("select-sm") ||
		selectEl.hasAttribute("data-compact");

	const wrapper = document.createElement("div");
	wrapper.className = `ui-select${isCompact ? " ui-select-compact" : ""}`;

	selectEl.parentNode.insertBefore(wrapper, selectEl);
	wrapper.appendChild(selectEl);
	selectEl.classList.add("ui-select-native");
	selectEl.tabIndex = -1;

	const trigger = document.createElement("button");
	trigger.type = "button";
	trigger.className = "ui-select-trigger";
	trigger.setAttribute("aria-haspopup", "listbox");
	trigger.setAttribute("aria-expanded", "false");
	trigger.setAttribute("aria-controls", listId);

	const ariaLabel = selectEl.getAttribute("aria-label");
	if (ariaLabel) trigger.setAttribute("aria-label", ariaLabel);

	let assocLabel = null;
	const onLabelClick = (e) => {
		e.preventDefault();
		trigger.focus();
		open();
	};
	if (selectEl.id) {
		assocLabel = document.querySelector(`label[for="${CSS.escape(selectEl.id)}"]`);
		if (assocLabel) {
			if (!assocLabel.id) assocLabel.id = `lbl-${selectEl.id}`;
			trigger.setAttribute("aria-labelledby", assocLabel.id);
			assocLabel.addEventListener("click", onLabelClick);
		}
	}

	const labelSpan = document.createElement("span");
	labelSpan.className = "ui-select-label";

	const chevSpan = document.createElement("span");
	chevSpan.className = "ui-select-chevron";
	chevSpan.setAttribute("aria-hidden", "true");

	trigger.append(labelSpan, chevSpan);
	wrapper.appendChild(trigger);

	const popover = document.createElement("div");
	popover.className = "ui-select-popover";
	if (typeof HTMLElement !== "undefined" && "popover" in HTMLElement.prototype) {
		popover.setAttribute("popover", "manual");
	}

	const searchWrap = document.createElement("div");
	searchWrap.className = "ui-select-search-wrap";
	const searchInput = document.createElement("input");
	searchInput.type = "search";
	searchInput.className = "ui-select-search";
	searchInput.placeholder = options.searchPlaceholder || "输入关键词筛选…";
	searchInput.autocomplete = "off";
	searchInput.setAttribute("aria-label", options.searchLabel || "筛选选项");
	searchInput.setAttribute("aria-controls", listId);
	searchWrap.appendChild(searchInput);

	const listWrap = document.createElement("div");
	listWrap.className = "ui-select-list-wrap";

	const listEl = document.createElement("div");
	listEl.id = listId;
	listEl.className = "ui-select-list";
	listEl.setAttribute("role", "listbox");
	listEl.tabIndex = -1;
	if (ariaLabel) listEl.setAttribute("aria-label", ariaLabel);
	listWrap.appendChild(listEl);

	popover.append(searchWrap, listWrap);

	let isOpen = false;
	let lockedPlaceAbove = null;
	let highlightedIndex = -1;
	let visibleOptions = [];
	let boundDialog = null;

	const onDialogCancel = (e) => {
		if (!isOpen) return;
		e.preventDefault();
		e.stopPropagation();
		close(true);
	};

	function bindHostDialog(dialogEl) {
		if (boundDialog === dialogEl) return;
		if (boundDialog) {
			boundDialog.removeEventListener("cancel", onDialogCancel, true);
		}
		boundDialog = dialogEl;
		if (boundDialog) {
			boundDialog.addEventListener("cancel", onDialogCancel, true);
		}
	}

	function updateScrollShadows() {
		const { scrollTop, scrollHeight, clientHeight } = listEl;
		listWrap.classList.toggle("has-scroll-top", scrollTop > 3);
		listWrap.classList.toggle("has-scroll-bottom", scrollTop + clientHeight < scrollHeight - 3);
	}

	listEl.addEventListener("scroll", updateScrollShadows, { passive: true });

	function syncActiveDescendant(optId) {
		if (optId) {
			listEl.setAttribute("aria-activedescendant", optId);
			searchInput.setAttribute("aria-activedescendant", optId);
		} else {
			listEl.removeAttribute("aria-activedescendant");
			searchInput.removeAttribute("aria-activedescendant");
		}
	}

	function syncTrigger() {
		wrapper.hidden = selectEl.hidden || selectEl.style.display === "none";
		trigger.disabled = selectEl.disabled;

		const selectedOpt =
			selectEl.options[selectEl.selectedIndex] || selectEl.options[0] || null;
		labelSpan.textContent = selectedOpt ? selectedOpt.textContent.trim() : "";

		const hasActiveFilter = isCompact && Boolean(selectEl.value) && selectEl.selectedIndex > 0;
		wrapper.toggleAttribute("data-active", hasActiveFilter);
	}

	function renderOptions(filterQuery = "") {
		const q = filterQuery.trim().toLowerCase();
		const allOpts = Array.from(selectEl.options);
		const showSearch = allOpts.length > (options.searchThreshold ?? SEARCH_THRESHOLD);
		searchWrap.hidden = !showSearch;

		listEl.innerHTML = "";
		visibleOptions = [];

		allOpts.forEach((opt, origIdx) => {
			const text = (opt.textContent || "").trim();
			if (q && !text.toLowerCase().includes(q)) return;

			const itemBtn = document.createElement("button");
			itemBtn.type = "button";
			itemBtn.id = `${uid}-opt-${origIdx}`;
			itemBtn.className = "ui-select-option";
			itemBtn.setAttribute("role", "option");
			itemBtn.tabIndex = -1;
			const isSelected = origIdx === selectEl.selectedIndex;
			itemBtn.setAttribute("aria-selected", isSelected ? "true" : "false");
			if (opt.disabled) itemBtn.disabled = true;
			itemBtn.dataset.origIndex = String(origIdx);

			const txtSpan = document.createElement("span");
			txtSpan.className = "ui-select-option-text";
			txtSpan.textContent = text;
			itemBtn.appendChild(txtSpan);

			const visIdx = visibleOptions.length;
			visibleOptions.push({ btn: itemBtn, origIdx, opt, id: itemBtn.id });

			itemBtn.addEventListener("pointerenter", () => {
				setHighlight(visIdx, false);
			});

			itemBtn.addEventListener("click", (e) => {
				e.preventDefault();
				e.stopPropagation();
				commitSelection(origIdx);
			});

			listEl.appendChild(itemBtn);
		});

		if (!visibleOptions.length) {
			const empty = document.createElement("div");
			empty.className = "ui-select-empty";
			empty.textContent = options.emptyText || "无匹配项";
			listEl.appendChild(empty);
			highlightedIndex = -1;
			syncActiveDescendant("");
		} else {
			const selectedVisIdx = visibleOptions.findIndex(
				(it) => it.origIdx === selectEl.selectedIndex
			);
			setHighlight(selectedVisIdx >= 0 ? selectedVisIdx : 0, true);
		}

		requestAnimationFrame(updateScrollShadows);
	}

	function setHighlight(visIdx, scrollIntoView = true) {
		if (!visibleOptions.length) {
			highlightedIndex = -1;
			syncActiveDescendant("");
			return;
		}
		const clamped = Math.max(0, Math.min(visibleOptions.length - 1, visIdx));
		highlightedIndex = clamped;
		visibleOptions.forEach((it, idx) => {
			it.btn.classList.toggle("is-highlighted", idx === clamped);
		});
		const active = visibleOptions[clamped];
		syncActiveDescendant(active ? active.id : "");
		if (scrollIntoView && active) {
			active.btn.scrollIntoView({ block: "nearest" });
		}
	}

	function commitSelection(origIdx) {
		const prevIdx = selectEl.selectedIndex;
		selectEl.selectedIndex = origIdx;
		syncTrigger();
		close(true);
		if (prevIdx !== origIdx) {
			selectEl.dispatchEvent(new Event("change", { bubbles: true }));
		}
	}

	function positionPopover(recomputeFlip = false) {
		if (!isOpen) return;
		if (isTriggerClippedOut(trigger)) {
			close(false);
			return;
		}

		const rect = trigger.getBoundingClientRect();
		const vw = window.innerWidth;
		const vh = window.innerHeight;
		const gap = 4;

		const minWidth = Math.max(rect.width, 148);
		const maxWidth = Math.min(360, vw - 16);
		popover.style.minInlineSize = `${Math.round(minWidth)}px`;
		popover.style.maxInlineSize = `${Math.round(Math.max(minWidth, maxWidth))}px`;

		const popRect = popover.getBoundingClientRect();
		const popH = popRect.height || 240;
		const popW = Math.max(minWidth, popRect.width || minWidth);

		const spaceBelow = vh - rect.bottom - gap - 8;
		const spaceAbove = rect.top - gap - 8;

		if (recomputeFlip || lockedPlaceAbove === null) {
			lockedPlaceAbove = spaceBelow < Math.min(popH, 200) && spaceAbove > spaceBelow;
		}

		const placeAbove = lockedPlaceAbove;
		const maxAvailH = Math.max(130, Math.min(280, placeAbove ? spaceAbove : spaceBelow));
		listEl.style.maxBlockSize = `${Math.round(maxAvailH - (searchWrap.hidden ? 10 : 48))}px`;

		const left = Math.max(8, Math.min(rect.left, vw - popW - 8));
		popover.style.insetInlineStart = `${Math.round(left)}px`;

		if (placeAbove) {
			const actualH = popover.getBoundingClientRect().height || popH;
			popover.style.insetBlockStart = `${Math.max(8, Math.round(rect.top - actualH - gap))}px`;
		} else {
			popover.style.insetBlockStart = `${Math.round(rect.bottom + gap)}px`;
		}
	}

	function mountPopoverContainer() {
		const hostDialog = selectEl.closest("dialog");
		bindHostDialog(hostDialog);
		const targetParent = hostDialog || document.body;
		if (popover.parentNode !== targetParent) {
			targetParent.appendChild(popover);
		}
	}

	function open() {
		if (isOpen || selectEl.disabled) return;
		if (activeInstance && activeInstance !== instance) {
			activeInstance.close(false);
		}

		mountPopoverContainer();
		lockedPlaceAbove = null;
		searchInput.value = "";
		renderOptions("");

		isOpen = true;
		activeInstance = instance;
		wrapper.classList.add("is-open");
		trigger.setAttribute("aria-expanded", "true");

		if (typeof popover.showPopover === "function") {
			try {
				popover.showPopover();
			} catch (_) {
				popover.classList.add("is-fallback-open");
			}
		} else {
			popover.classList.add("is-fallback-open");
		}

		positionPopover(true);
		requestAnimationFrame(() => {
			if (!isOpen) return;
			positionPopover(true);
			updateScrollShadows();
			if (!searchWrap.hidden) {
				searchInput.focus({ preventScroll: true });
			} else {
				listEl.focus({ preventScroll: true });
			}
		});
	}

	function close(restoreFocus = false) {
		if (!isOpen) return;
		isOpen = false;
		lockedPlaceAbove = null;
		if (activeInstance === instance) activeInstance = null;
		wrapper.classList.remove("is-open");
		trigger.setAttribute("aria-expanded", "false");
		popover.classList.remove("is-fallback-open");
		syncActiveDescendant("");

		if (typeof popover.hidePopover === "function") {
			try {
				popover.hidePopover();
			} catch (_) {}
		}

		if (restoreFocus) {
			trigger.focus({ preventScroll: true });
		}
	}

	function handleMenuKeydown(e) {
		if (!isOpen || isComposing(e)) return;
		if (e.key === "ArrowDown") {
			e.preventDefault();
			e.stopPropagation();
			setHighlight(highlightedIndex + 1, true);
		} else if (e.key === "ArrowUp") {
			e.preventDefault();
			e.stopPropagation();
			setHighlight(highlightedIndex - 1, true);
		} else if (e.key === "Home" && document.activeElement !== searchInput) {
			e.preventDefault();
			setHighlight(0, true);
		} else if (e.key === "End" && document.activeElement !== searchInput) {
			e.preventDefault();
			setHighlight(visibleOptions.length - 1, true);
		} else if (e.key === "Enter") {
			e.preventDefault();
			e.stopPropagation();
			const target = visibleOptions[highlightedIndex];
			if (target && !target.opt.disabled) {
				commitSelection(target.origIdx);
			}
		} else if (e.key === "Escape") {
			e.preventDefault();
			e.stopPropagation();
			close(true);
		} else if (e.key === "Tab") {
			close(false);
		}
	}

	const onTriggerClick = () => {
		if (isOpen) close(true);
		else open();
	};

	const onTriggerKeydown = (e) => {
		if (isComposing(e)) return;
		if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ") {
			e.preventDefault();
			open();
		}
	};

	trigger.addEventListener("click", onTriggerClick);
	trigger.addEventListener("keydown", onTriggerKeydown);
	popover.addEventListener("keydown", handleMenuKeydown);

	const unbindComposedSearch = onComposedInput(searchInput, () => {
		renderOptions(searchInput.value);
		positionPopover(false);
	});

	const onFormReset = () => requestAnimationFrame(syncTrigger);
	selectEl.addEventListener("change", syncTrigger);
	selectEl.form?.addEventListener("reset", onFormReset);

	const protoDesc =
		typeof HTMLSelectElement !== "undefined"
			? Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")
			: null;
	const ownPrevDesc = Object.getOwnPropertyDescriptor(selectEl, "value");
	if (protoDesc && protoDesc.get && protoDesc.set) {
		Object.defineProperty(selectEl, "value", {
			configurable: true,
			enumerable: true,
			get() {
				return protoDesc.get.call(this);
			},
			set(nextVal) {
				protoDesc.set.call(this, nextVal);
				syncTrigger();
			},
		});
	}

	const observer = new MutationObserver(() => {
		syncTrigger();
		if (isOpen) {
			renderOptions(searchInput.value);
			positionPopover(false);
		}
	});
	observer.observe(selectEl, {
		childList: true,
		subtree: true,
		attributes: true,
		attributeFilter: ["hidden", "disabled", "style"],
	});

	function destroy() {
		close(false);
		observer.disconnect();
		unbindComposedSearch();
		bindHostDialog(null);
		selectEl.removeEventListener("change", syncTrigger);
		selectEl.form?.removeEventListener("reset", onFormReset);
		if (assocLabel) assocLabel.removeEventListener("click", onLabelClick);

		if (ownPrevDesc) {
			Object.defineProperty(selectEl, "value", ownPrevDesc);
		} else {
			delete selectEl.value;
		}

		selectEl.classList.remove("ui-select-native");
		if (origTabIndex === null) selectEl.removeAttribute("tabindex");
		else selectEl.setAttribute("tabindex", origTabIndex);

		if (wrapper.parentNode) {
			wrapper.parentNode.insertBefore(selectEl, wrapper);
			wrapper.remove();
		}
		popover.remove();
		instances.delete(selectEl);
	}

	const instance = {
		wrapper,
		trigger,
		popover,
		open,
		close,
		positionPopover,
		syncTrigger,
		destroy,
	};
	instances.set(selectEl, instance);
	syncTrigger();
	return instance;
}

export function initSelects(root = document, options = {}) {
	if (!options.force && isCoarseTouchDevice()) return [];
	const selector = options.selector || "select.select";
	const created = [];
	root.querySelectorAll(selector).forEach((el) => {
		const inst = enhanceSelect(el, options);
		if (inst) created.push(inst);
	});
	return created;
}
