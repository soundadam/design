// soundadam/design — Accessible Pointer & Keyboard Drag Splitter (resizer.js)
// Pairs with web/shell-rail.css (.rail-resizer, .split-resizer).
// Supports pointer capture dragging, keyboard ArrowLeft/ArrowRight (+ Shift coarse step,
// Home/End min/max, Enter toggle collapse), double-click reset, and live WAI-ARIA
// role="separator" + aria-valuenow / aria-valuemin / aria-valuemax updates.

export function initResizer(resizerEl, options = {}) {
	if (!resizerEl) return null;

	const target = options.target || document.documentElement;
	const cssVar = options.cssVar || resizerEl.dataset.cssVar || "--rail-width";
	const direction = options.direction || resizerEl.dataset.direction || "start";
	const min = Number(options.min ?? resizerEl.getAttribute("aria-valuemin") ?? 180);
	const max = Number(options.max ?? resizerEl.getAttribute("aria-valuemax") ?? 560);
	const step = Number(options.step ?? 16);
	const coarseStep = Number(options.coarseStep ?? 48);
	const defaultSize = Number(
		options.defaultSize ?? resizerEl.dataset.defaultSize ?? Math.round((min + max) / 2)
	);
	const collapseBelow =
		options.collapseBelow !== undefined
			? Number(options.collapseBelow)
			: resizerEl.dataset.collapseBelow
				? Number(resizerEl.dataset.collapseBelow)
				: null;

	let current = Number(resizerEl.getAttribute("aria-valuenow")) || defaultSize;
	let collapsed = false;

	resizerEl.setAttribute("role", "separator");
	resizerEl.setAttribute("aria-orientation", "vertical");
	if (!resizerEl.hasAttribute("tabindex")) {
		resizerEl.tabIndex = 0;
	}
	resizerEl.setAttribute("aria-valuemin", String(min));
	resizerEl.setAttribute("aria-valuemax", String(max));

	function clamp(val) {
		return Math.max(min, Math.min(max, Math.round(val)));
	}

	function applySize(nextVal, notify = true) {
		current = clamp(nextVal);
		target.style.setProperty(cssVar, `${current}px`);
		resizerEl.setAttribute("aria-valuenow", String(current));
		if (collapsed) {
			collapsed = false;
			options.onCollapseChange?.(false);
		}
		if (notify) {
			options.onResize?.(current);
		}
	}

	function setCollapsed(nextCollapsed) {
		collapsed = Boolean(nextCollapsed);
		resizerEl.setAttribute("aria-valuenow", String(collapsed ? 0 : current));
		options.onCollapseChange?.(collapsed);
	}

	applySize(current, false);

	let startX = 0;
	let startSize = current;
	let activePointerId = null;

	function onPointerDown(e) {
		if (e.button !== 0) return;
		e.preventDefault();
		activePointerId = e.pointerId;
		startX = e.clientX;
		startSize = collapsed ? min : current;
		resizerEl.classList.add("is-dragging");
		document.body?.classList.add("is-resizing");
		try {
			resizerEl.setPointerCapture(e.pointerId);
		} catch (_) {}
	}

	function onPointerMove(e) {
		if (activePointerId === null || e.pointerId !== activePointerId) return;
		const delta = direction === "end" ? startX - e.clientX : e.clientX - startX;
		const raw = startSize + delta;
		if (collapseBelow !== null && raw < collapseBelow) {
			if (!collapsed) setCollapsed(true);
			return;
		}
		applySize(raw, true);
	}

	function endDrag(e) {
		if (activePointerId === null || (e && e.pointerId !== activePointerId)) return;
		try {
			resizerEl.releasePointerCapture(activePointerId);
		} catch (_) {}
		activePointerId = null;
		resizerEl.classList.remove("is-dragging");
		document.body?.classList.remove("is-resizing");
	}

	function onDblClick() {
		applySize(defaultSize, true);
	}

	function onKeyDown(e) {
		const jump = e.shiftKey ? coarseStep : step;
		const sign = direction === "end" ? -1 : 1;
		if (e.key === "ArrowLeft") {
			e.preventDefault();
			applySize(current - sign * jump, true);
		} else if (e.key === "ArrowRight") {
			e.preventDefault();
			applySize(current + sign * jump, true);
		} else if (e.key === "Home") {
			e.preventDefault();
			applySize(min, true);
		} else if (e.key === "End") {
			e.preventDefault();
			applySize(max, true);
		} else if (e.key === "Enter" && collapseBelow !== null) {
			e.preventDefault();
			setCollapsed(!collapsed);
		}
	}

	resizerEl.addEventListener("pointerdown", onPointerDown);
	resizerEl.addEventListener("pointermove", onPointerMove);
	resizerEl.addEventListener("pointerup", endDrag);
	resizerEl.addEventListener("pointercancel", endDrag);
	resizerEl.addEventListener("dblclick", onDblClick);
	resizerEl.addEventListener("keydown", onKeyDown);

	function destroy() {
		endDrag();
		resizerEl.removeEventListener("pointerdown", onPointerDown);
		resizerEl.removeEventListener("pointermove", onPointerMove);
		resizerEl.removeEventListener("pointerup", endDrag);
		resizerEl.removeEventListener("pointercancel", endDrag);
		resizerEl.removeEventListener("dblclick", onDblClick);
		resizerEl.removeEventListener("keydown", onKeyDown);
	}

	return {
		getSize: () => current,
		setSize: (val) => applySize(val, true),
		setCollapsed,
		destroy,
	};
}

export function initResizers(root = document) {
	const instances = [];
	root.querySelectorAll("[data-css-var]").forEach((el) => {
		const inst = initResizer(el);
		if (inst) instances.push(inst);
	});
	return instances;
}
