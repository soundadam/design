// soundadam/design — Standard Flash-Free Theme Initializer (theme-init.js)
// Synchronous <head> script supporting "light", "dark", and "auto" modes while keeping
// <html data-theme="..."> and <meta name="color-scheme"> synchronized before first paint.
(function () {
	try {
		var root = document.documentElement;
		var key = root.getAttribute("data-theme-key") || "design_theme";
		var fallback = root.getAttribute("data-theme") || "auto";
		var saved = localStorage.getItem(key) || fallback;
		var mode = saved === "light" || saved === "dark" || saved === "auto" ? saved : fallback;

		function resolveScheme(m) {
			if (m === "light" || m === "dark") return m;
			return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
				? "dark"
				: "light";
		}

		function apply(nextMode, persist) {
			var valid =
				nextMode === "light" || nextMode === "dark" || nextMode === "auto"
					? nextMode
					: "auto";
			root.setAttribute("data-theme", valid);
			var meta = document.querySelector('meta[name="color-scheme"]');
			if (meta) {
				meta.content = valid === "auto" ? "light dark" : resolveScheme(valid);
			}
			if (persist) {
				try {
					localStorage.setItem(key, valid);
				} catch (_) {}
			}
			return valid;
		}

		apply(mode, false);
		window.__designTheme = {
			get: function () {
				return root.getAttribute("data-theme") || "auto";
			},
			resolve: function () {
				return resolveScheme(root.getAttribute("data-theme") || "auto");
			},
			set: function (nextMode) {
				return apply(nextMode, true);
			},
		};
	} catch (_) {}
})();
