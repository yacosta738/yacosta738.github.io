const CLEANUP_KEY = "__mainHeaderScrollCleanup";
const HIDE_CLASS = "hide";
const SCROLLED_CLASS = "scrolled";
const HIDDEN_CLASS = "is-hidden";
const ANIMATION_CLASSES = [
	"animate-fade-in-down",
	"animate-delay-100",
	"animate-duration-slower",
	"animate-fill-forwards",
];

type HeaderState = "" | "top" | "visible" | "hidden";
type HeaderWindow = Window & { [CLEANUP_KEY]?: () => void };

export const cleanupHeaderScroll = () => {
	const target = window as HeaderWindow;
	target[CLEANUP_KEY]?.();
	target[CLEANUP_KEY] = undefined;
};

export const initializeHeaderScroll = () => {
	cleanupHeaderScroll();
	const header = document.querySelector<HTMLElement>("[data-header-scroll]");
	if (!header) return;

	const scrollThreshold = Number(header.dataset.scrollThreshold);
	const hideThreshold = Number(header.dataset.hideThreshold);
	const mobileMenuButtonBox = document.getElementById(
		header.dataset.drawerMenuButtonBoxId ?? "",
	);
	let lastScrollY = window.scrollY;
	let ticking = false;
	let animationCleaned = false;
	let currentState: HeaderState = "";
	let scrollRafId: number | null = null;
	let batchRafId: number | null = null;
	let animationRafId: number | null = null;

	const hasFocusInside = (): boolean => {
		const activeElement = document.activeElement;
		if (!activeElement) return false;
		return (
			header.contains(activeElement) ||
			Boolean(mobileMenuButtonBox?.contains(activeElement))
		);
	};

	const applyState = (state: HeaderState, shouldHideButton: boolean) => {
		const { classList } = header;
		switch (state) {
			case "top":
				classList.remove(HIDE_CLASS, SCROLLED_CLASS);
				break;
			case "visible":
				classList.remove(HIDE_CLASS);
				classList.add(SCROLLED_CLASS);
				break;
			case "hidden":
				classList.add(HIDE_CLASS, SCROLLED_CLASS);
				break;
		}
		mobileMenuButtonBox?.classList.toggle(HIDDEN_CLASS, shouldHideButton);
	};

	const batchUpdate = (newState: HeaderState, shouldHideButton: boolean) => {
		if (currentState === newState) return;
		currentState = newState;
		if (batchRafId !== null) {
			cancelAnimationFrame(batchRafId);
		}
		batchRafId = requestAnimationFrame(() => {
			batchRafId = null;
			applyState(newState, shouldHideButton);
		});
	};

	const cleanupAnimation = () => {
		if (animationCleaned) return;
		animationCleaned = true;
		animationRafId = requestAnimationFrame(() => {
			animationRafId = null;
			ANIMATION_CLASSES.forEach((className) => {
				header.classList.remove(className);
			});
		});
	};

	const revealHeaderOnFocus = () => {
		const y = window.scrollY;
		const nextState: HeaderState = y <= scrollThreshold ? "top" : "visible";
		if (!animationCleaned && y > scrollThreshold) {
			cleanupAnimation();
		}
		if (batchRafId !== null) {
			cancelAnimationFrame(batchRafId);
			batchRafId = null;
		}
		currentState = nextState;
		applyState(nextState, false);
		lastScrollY = y;
	};

	const updateHeader = () => {
		scrollRafId = null;
		const y = window.scrollY;
		const delta = y - lastScrollY;
		if (!animationCleaned) cleanupAnimation();

		let newState: HeaderState;
		let shouldHideButton: boolean;
		if (y <= scrollThreshold) {
			newState = "top";
			shouldHideButton = false;
		} else if (hasFocusInside()) {
			newState = "visible";
			shouldHideButton = false;
		} else if (delta < 0) {
			newState = "visible";
			shouldHideButton = false;
		} else if (delta > 0 && y > hideThreshold) {
			newState = "hidden";
			shouldHideButton = true;
		} else {
			ticking = false;
			return;
		}

		batchUpdate(newState, shouldHideButton);
		lastScrollY = y;
		ticking = false;
	};

	const handleScroll = () => {
		if (!ticking) {
			ticking = true;
			scrollRafId = requestAnimationFrame(updateHeader);
		}
	};

	window.addEventListener("scroll", handleScroll, { passive: true });
	header.addEventListener("focusin", revealHeaderOnFocus);
	mobileMenuButtonBox?.addEventListener("focusin", revealHeaderOnFocus);
	updateHeader();
	(window as HeaderWindow)[CLEANUP_KEY] = () => {
		window.removeEventListener("scroll", handleScroll);
		header.removeEventListener("focusin", revealHeaderOnFocus);
		mobileMenuButtonBox?.removeEventListener("focusin", revealHeaderOnFocus);
		if (scrollRafId !== null) {
			cancelAnimationFrame(scrollRafId);
			scrollRafId = null;
		}
		if (batchRafId !== null) {
			cancelAnimationFrame(batchRafId);
			batchRafId = null;
		}
		if (animationRafId !== null) {
			cancelAnimationFrame(animationRafId);
			animationRafId = null;
		}
	};
};

if (typeof document !== "undefined") {
	document.addEventListener("astro:page-load", initializeHeaderScroll);
	document.addEventListener("astro:before-preparation", cleanupHeaderScroll);
}
