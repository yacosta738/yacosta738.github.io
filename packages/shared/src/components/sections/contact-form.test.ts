import { Window } from "happy-dom";
import { afterEach, expect, test, vi } from "vitest";
import { initializeContactForm } from "./contact-form";

let testWindow: Window | undefined;

afterEach(() => {
	vi.unstubAllGlobals();
	testWindow?.close();
	testWindow = undefined;
});

test("exposes validation errors and clears them only after correction", () => {
	const dom = new Window();
	testWindow = dom;
	const document = dom.document;
	document.documentElement.lang = "en";
	document.body.innerHTML = `
		<form id="contact-form">
			<input id="name">
			<p id="name-error"></p>
			<input id="email">
			<p id="email-error"></p>
			<input id="subject">
			<p id="subject-error"></p>
			<textarea id="message"></textarea>
			<p id="message-error"></p>
			<input id="_gotcha">
			<button type="submit"></button>
			<div id="form-status"></div>
		</form>
	`;
	vi.stubGlobal("document", document);
	vi.stubGlobal("window", Object.assign(dom, { getCaptchaToken: () => null }));

	const form = document.querySelector<HTMLFormElement>("#contact-form");
	if (!form) throw new Error("Contact form fixture was not created");
	const fields = [
		["#name", "name-error"],
		["#email", "email-error"],
		["#subject", "subject-error"],
		["#message", "message-error"],
	] as const;
	const controls = fields.map(([selector]) => {
		const field = form.querySelector<HTMLInputElement | HTMLTextAreaElement>(
			selector,
		);
		if (!field) throw new Error(`Contact field ${selector} was not created`);
		return field;
	});
	const errors = fields.map(([, errorId]) => {
		const error = form.querySelector<HTMLElement>(`#${errorId}`);
		if (!error) throw new Error(`Contact error #${errorId} was not created`);
		return error;
	});

	const controller = new dom.AbortController();
	initializeContactForm(form, controller.signal);

	for (const control of controls) {
		expect(control.getAttribute("aria-invalid")).toBe("false");
		expect(control.getAttribute("aria-describedby")).toBeNull();
	}

	form.dispatchEvent(
		new dom.Event("submit", { bubbles: true, cancelable: true }),
	);

	for (const [index, control] of controls.entries()) {
		expect(control.getAttribute("aria-invalid")).toBe("true");
		expect(control.getAttribute("aria-describedby")).toBe(fields[index]?.[1]);
		expect(errors[index]?.textContent).not.toBe("");
	}
	expect(document.activeElement).toBe(controls[0]);

	const edits = ["Ada", "not-an-email", "   ", "Too short"];
	for (const [index, value] of edits.entries()) {
		const control = controls[index];
		if (!control)
			throw new Error(`Contact field at index ${index} was not created`);
		control.value = value;
		control.dispatchEvent(new dom.Event("input", { bubbles: true }));
	}

	expect(errors[1]?.textContent).toBe("Please enter a valid email address");
	expect(controls[1]?.getAttribute("aria-invalid")).toBe("true");
	expect(controls[1]?.getAttribute("aria-describedby")).toBe("email-error");
	expect(errors[3]?.textContent).toBe("Message must be at least 10 characters");
	expect(controls[3]?.getAttribute("aria-invalid")).toBe("true");
	expect(controls[3]?.getAttribute("aria-describedby")).toBe("message-error");
	expect(controls[0]?.getAttribute("aria-invalid")).toBe("false");
	expect(errors[0]?.textContent).toBe("");
	for (const index of [1, 2, 3]) {
		expect(controls[index]?.getAttribute("aria-invalid")).toBe("true");
		expect(errors[index]?.textContent).not.toBe("");
	}

	const validCorrections = [
		"ada@example.com",
		"Work",
		"A sufficiently long message",
	];
	for (const [offset, value] of validCorrections.entries()) {
		const index = offset + 1;
		const control = controls[index];
		if (!control)
			throw new Error(`Contact field at index ${index} was not created`);
		control.value = value;
		control.dispatchEvent(new dom.Event("input", { bubbles: true }));
		expect(control.getAttribute("aria-invalid")).toBe("false");
		expect(control.getAttribute("aria-describedby")).toBeNull();
		expect(errors[index]?.textContent).toBe("");
	}
});
