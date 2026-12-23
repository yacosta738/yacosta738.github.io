const routes = ["/", "/es/"];
const baseUrl = process.env.LHCI_BASE_URL;
const profile = process.env.LHCI_PROFILE === "desktop" ? "desktop" : "mobile";
const stableGate = baseUrl ? "warn" : "error";

module.exports = {
	ci: {
		collect: {
			...(baseUrl ? {} : { staticDistDir: "./apps/portfolio/dist" }),
			url: baseUrl
				? routes.map((route) => new URL(route, baseUrl).toString())
				: routes.map((route) => `http://localhost${route}`),
			numberOfRuns: 5,
			settings: profile === "desktop" ? { preset: "desktop" } : {},
		},
		assert: {
			assertions: {
				"categories:performance": [stableGate, { minScore: 0.98 }],
				"categories:accessibility": ["error", { minScore: 1 }],
				"categories:best-practices": [stableGate, { minScore: 1 }],
				// Lighthouse treats the Content-Signal robots.txt extension as an unknown directive.
				"categories:seo": ["error", { minScore: 0.92 }],
				"robots-txt": "warn",
				"cumulative-layout-shift": [stableGate, { maxNumericValue: 0.01 }],
				"largest-contentful-paint": ["warn", { maxNumericValue: 1000 }],
				"speed-index": ["warn", { maxNumericValue: 1500 }],
				"total-blocking-time": ["error", { maxNumericValue: 50 }],
				"total-byte-weight": [stableGate, { maxNumericValue: 153600 }],
				"resource-summary:stylesheet:size": [
					"warn",
					{ maxNumericValue: 15360 },
				],
				...(profile === "desktop"
					? { "dom-size": ["warn", { maxNumericValue: 1000 }] }
					: {}),
			},
		},
		upload: {
			target: "filesystem",
			outputDir: `./.lighthouseci/reports/${profile}`,
		},
	},
};
