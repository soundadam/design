// soundadam/design — CJK Input Method Editor (IME) Composition Guard Contract
// Zero-dependency helpers preventing premature Enter/Arrow/Escape handling or mid-pinyin
// live filtering while an input method composition session is active.

export function isComposing(event) {
	return Boolean(event && (event.isComposing || event.keyCode === 229));
}

export function onSafeKeydown(el, handler, options) {
	if (!el || typeof handler !== "function") return () => {};
	const listener = (event) => {
		if (isComposing(event)) return;
		handler(event);
	};
	el.addEventListener("keydown", listener, options);
	return () => el.removeEventListener("keydown", listener, options);
}

export function onComposedInput(el, handler) {
	if (!el || typeof handler !== "function") return () => {};
	let composing = false;

	const onStart = () => {
		composing = true;
	};

	const onEnd = (event) => {
		if (!composing) return;
		composing = false;
		handler(event);
	};

	const onInput = (event) => {
		if (composing || isComposing(event)) return;
		handler(event);
	};

	el.addEventListener("compositionstart", onStart);
	el.addEventListener("compositionend", onEnd);
	el.addEventListener("input", onInput);

	return () => {
		el.removeEventListener("compositionstart", onStart);
		el.removeEventListener("compositionend", onEnd);
		el.removeEventListener("input", onInput);
	};
}
