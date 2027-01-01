import { readFileSync } from "node:fs";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { Window } from "happy-dom";
import { describe, expect, test, vi } from "vitest";
import TorchEffect from "./TorchEffect.astro";

const torchEffectSource = readFileSync(
	new URL("./TorchEffect.astro", import.meta.url),
	"utf8",
);

function extractInlineScript(html: string): string {
	const domWindow = new Window({
		settings: { disableJavaScriptEvaluation: true },
	});
	try {
		const document = new domWindow.DOMParser().parseFromString(
			html,
			"text/html",
		);
		const scriptContent = document.querySelector("script")?.textContent;
		if (!scriptContent) {
			throw new Error("Expected inline script in TorchEffect rendered HTML");
		}
		return scriptContent;
	} finally {
		void domWindow.close();
	}
}

function createScriptHarness(options?: {
	prefersReducedMotion?: boolean;
	isMobile?: boolean;
	hasOverlay?: boolean;
}) {
	const prefersReducedMotion = options?.prefersReducedMotion ?? false;
	const isMobile = options?.isMobile ?? false;
	const hasOverlay = options?.hasOverlay ?? true;

	const windowListeners = new Map<string, Set<EventListener>>();
	const mediaListeners = new Set<(event: { matches: boolean }) => void>();
	const bodyClasses = new Set<string>();
	const overlay = { style: { transform: "" } };
	const setProperty = vi.fn();

	let nextRafId = 1;
	const rafCallbacks = new Map<number, FrameRequestCallback>();
	const requestAnimationFrame = vi.fn((cb: FrameRequestCallback) => {
		const id = nextRafId++;
		rafCallbacks.set(id, cb);
		return id;
	});
	const cancelAnimationFrame = vi.fn((id: number) => {
		rafCallbacks.delete(id);
	});

	const reducedMotionQuery = {
		matches: prefersReducedMotion,
		addEventListener: vi.fn(
			(_event: string, cb: (event: { matches: boolean }) => void) => {
				mediaListeners.add(cb);
			},
		),
		removeEventListener: vi.fn(
			(_event: string, cb: (event: { matches: boolean }) => void) => {
				mediaListeners.delete(cb);
			},
		),
	};

	const mockWindow: Record<string, unknown> = {
		matchMedia: vi.fn((query: string) => {
			if (query === "(prefers-reduced-motion: reduce)") {
				return reducedMotionQuery;
			}
			if (query === "(max-width: 768px)") {
				return {
					matches: isMobile,
					addEventListener: vi.fn(),
					removeEventListener: vi.fn(),
				};
			}
			return {
				matches: false,
				addEventListener: vi.fn(),
				removeEventListener: vi.fn(),
			};
		}),
		addEventListener: vi.fn((event: string, cb: EventListener) => {
			let set = windowListeners.get(event);
			if (!set) {
				set = new Set();
				windowListeners.set(event, set);
			}
			set.add(cb);
		}),
		removeEventListener: vi.fn((event: string, cb: EventListener) => {
			windowListeners.get(event)?.delete(cb);
		}),
		torchCleanup: undefined,
	};

	const mockDocument = {
		body: {
			classList: {
				add: vi.fn((cls: string) => bodyClasses.add(cls)),
				remove: vi.fn((cls: string) => bodyClasses.delete(cls)),
				contains: (cls: string) => bodyClasses.has(cls),
			},
		},
		documentElement: {
			style: {
				setProperty,
			},
		},
		querySelector: vi.fn((selector: string) =>
			selector === ".torch-overlay" && hasOverlay ? overlay : null,
		),
	};

	const runScript = (scriptCode: string) => {
		const runner = new Function(
			"window",
			"document",
			"requestAnimationFrame",
			"cancelAnimationFrame",
			scriptCode,
		);
		runner(
			mockWindow,
			mockDocument,
			requestAnimationFrame,
			cancelAnimationFrame,
		);
	};

	const dispatchMouseMove = (clientX: number, clientY: number) => {
		for (const listener of windowListeners.get("mousemove") ?? []) {
			listener({ clientX, clientY } as unknown as Event);
		}
	};

	const flushAnimationFrames = () => {
		const callbacks = [...rafCallbacks.values()];
		rafCallbacks.clear();
		for (const cb of callbacks) {
			cb(16);
		}
	};

	const triggerReducedMotionChange = (matches: boolean) => {
		reducedMotionQuery.matches = matches;
		for (const listener of [...mediaListeners]) {
			listener({ matches });
		}
	};

	return {
		mockWindow,
		mockDocument,
		overlay,
		setProperty,
		requestAnimationFrame,
		cancelAnimationFrame,
		rafCallbacks,
		windowListeners,
		runScript,
		dispatchMouseMove,
		flushAnimationFrames,
		triggerReducedMotionChange,
	};
}

describe("TorchEffect", () => {
	test("renders a decorative .torch-overlay element with static composited CSS and no :root mutations", async () => {
		const container = await AstroContainer.create();
		const html = await container.renderToString(TorchEffect);

		expect(html).toContain('class="torch-overlay"');
		expect(html).toContain('aria-hidden="true"');
		expect(html).not.toContain("document.documentElement.style.setProperty");
		expect(html).not.toContain("--torch-x");
		expect(html).not.toContain("--torch-y");

		expect(torchEffectSource).toContain("position: fixed;");
		expect(torchEffectSource).toContain("top: -250px;");
		expect(torchEffectSource).toContain("left: -250px;");
		expect(torchEffectSource).toContain("width: 500px;");
		expect(torchEffectSource).toContain("height: 500px;");
		expect(torchEffectSource).toContain("circle at center");
		expect(torchEffectSource).toContain("var(--torch-color) 0%");
		expect(torchEffectSource).toContain("transparent 250px");
		expect(torchEffectSource).toContain("will-change: transform;");
		expect(torchEffectSource).toContain("contain: layout paint style;");
		expect(torchEffectSource).toContain(
			"transform: translate3d(50vw, 50vh, 0);",
		);
		expect(torchEffectSource).toContain(":global(.dark) .torch-overlay");
		expect(torchEffectSource).toContain(
			":global(body.torch-enabled) .torch-overlay",
		);
		expect(torchEffectSource).not.toContain("body.torch-enabled::before");
		expect(torchEffectSource).not.toContain("--torch-x");
		expect(torchEffectSource).not.toContain("--torch-y");
	});

	test("moves .torch-overlay with translate3d without mutating documentElement.style", async () => {
		const container = await AstroContainer.create();
		const html = await container.renderToString(TorchEffect);
		const scriptCode = extractInlineScript(html);

		const harness = createScriptHarness();
		harness.runScript(scriptCode);

		expect(harness.mockDocument.body.classList.contains("torch-enabled")).toBe(
			true,
		);

		harness.dispatchMouseMove(320, 480);
		expect(harness.requestAnimationFrame).toHaveBeenCalledTimes(1);
		expect(harness.overlay.style.transform).toBe("");

		harness.flushAnimationFrames();

		expect(harness.overlay.style.transform).toBe(
			"translate3d(320px, 480px, 0)",
		);
		expect(harness.setProperty).not.toHaveBeenCalled();
	});

	test("cancels pending animation frame and disables torch in window.torchCleanup", async () => {
		const container = await AstroContainer.create();
		const html = await container.renderToString(TorchEffect);
		const scriptCode = extractInlineScript(html);

		const harness = createScriptHarness();
		harness.runScript(scriptCode);

		harness.dispatchMouseMove(640, 220);
		expect(harness.requestAnimationFrame).toHaveBeenCalledTimes(1);
		expect(harness.rafCallbacks.size).toBe(1);

		const cleanup = harness.mockWindow.torchCleanup as (() => void) | undefined;
		expect(typeof cleanup).toBe("function");
		cleanup?.();

		expect(harness.cancelAnimationFrame).toHaveBeenCalledWith(1);
		expect(harness.rafCallbacks.size).toBe(0);
		expect(harness.mockDocument.body.classList.contains("torch-enabled")).toBe(
			false,
		);
		expect(harness.windowListeners.get("mousemove")?.size ?? 0).toBe(0);
		expect(harness.overlay.style.transform).toBe("");
	});

	test("cleans up queued frame when prefers-reduced-motion changes to reduce", async () => {
		const container = await AstroContainer.create();
		const html = await container.renderToString(TorchEffect);
		const scriptCode = extractInlineScript(html);

		const harness = createScriptHarness();
		harness.runScript(scriptCode);

		harness.dispatchMouseMove(100, 200);
		expect(harness.rafCallbacks.size).toBe(1);

		harness.triggerReducedMotionChange(true);

		expect(harness.cancelAnimationFrame).toHaveBeenCalledWith(1);
		expect(harness.mockDocument.body.classList.contains("torch-enabled")).toBe(
			false,
		);
	});

	test("exits early on mobile or when prefers-reduced-motion is already enabled", async () => {
		const container = await AstroContainer.create();
		const html = await container.renderToString(TorchEffect);
		const scriptCode = extractInlineScript(html);

		const mobileHarness = createScriptHarness({ isMobile: true });
		mobileHarness.runScript(scriptCode);
		expect(
			mobileHarness.mockDocument.body.classList.contains("torch-enabled"),
		).toBe(false);
		expect(mobileHarness.windowListeners.get("mousemove")?.size ?? 0).toBe(0);

		const reducedHarness = createScriptHarness({ prefersReducedMotion: true });
		reducedHarness.runScript(scriptCode);
		expect(
			reducedHarness.mockDocument.body.classList.contains("torch-enabled"),
		).toBe(false);
		expect(reducedHarness.windowListeners.get("mousemove")?.size ?? 0).toBe(0);
	});
});
