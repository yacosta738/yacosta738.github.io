const mount = document.getElementById("site-feedback");
// Project 2 only authorizes the public site origins, not ephemeral previews.
if (
	mount &&
	!mount.dataset.margindropInitialized &&
	window.location.origin === "https://blog.yunielacosta.com"
) {
	mount.dataset.margindropInitialized = "true";
	const loader = document.createElement("script");
	loader.src = "https://margindrop.profiletailors.com/feedback-loader.js";
	loader.dataset.projectId = "2";
	loader.dataset.locale = "es";
	loader.dataset.composer = "roomy";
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
}
