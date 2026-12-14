const root = document.documentElement;
const mount = document.getElementById("site-feedback");
// Project 2 only authorizes the public site origins, not ephemeral previews.
if (
	mount &&
	!mount.dataset.margindropInitialized &&
	window.location.origin === root.dataset.margindropOrigin
) {
	mount.dataset.margindropInitialized = "true";
	const loader = document.createElement("script");
	loader.src = "https://margindrop.profiletailors.com/feedback-loader.js";
	loader.dataset.projectId = "2";
	loader.dataset.locale = root.lang.split("-")[0] ?? "en";
	loader.async = true;
	// Astro's script runner must not execute a dynamically inserted script again.
	loader.dataset.astroExec = "";
	loader.addEventListener(
		"load",
		() => {
			// The loader appends its container to the body; persist it across Astro swaps.
			const widget = document.getElementById(
				"margindrop-widget-2",
			)?.parentElement;
			if (widget) mount.append(widget);
		},
		{ once: true },
	);
	mount.append(loader);

	if (window.location.hostname === "yunielacosta.com") {
		const isSpanish = (path) => path === "/es" || path.startsWith("/es/");
		document.addEventListener("astro:before-preparation", (event) => {
			const { from, to } = event;
			// A full document on language changes initializes a translated widget
			// without leaving the previous loader's global listeners alive.
			if (isSpanish(from.pathname) !== isSpanish(to.pathname))
				event.preventDefault();
		});
	}
}
