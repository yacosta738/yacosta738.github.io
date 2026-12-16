import { expect, test } from "@playwright/test";

test("newsletter requires a fresh captcha after a failed subscription", async ({
	page,
}) => {
	const submittedTokens: string[] = [];
	await page.addInitScript(() => {
		const fakeCaptcha = {
			render(
				container: HTMLElement,
				options: { callback: (token: string) => void },
			) {
				const button = document.createElement("button");
				button.type = "button";
				button.textContent = "Solve test captcha";
				let attempt = 0;
				button.addEventListener("click", () => {
					options.callback(`mock-token-${++attempt}`);
					button.disabled = true;
				});
				container.appendChild(button);
				return "newsletter-test";
			},
			reset() {
				const button = document.querySelector<HTMLButtonElement>(
					"#newsletter-captcha-placeholder button",
				);
				if (button) button.disabled = false;
			},
		};
		Object.assign(window, { hcaptcha: fakeCaptcha });
	});
	await page.route("**/api/newsletter", async (route) => {
		const request = route.request();
		const headers = {
			"access-control-allow-origin": "*",
			"access-control-allow-headers": "content-type",
			"access-control-allow-methods": "POST, OPTIONS",
		};
		if (request.method() === "OPTIONS") {
			await route.fulfill({ status: 204, headers });
			return;
		}
		submittedTokens.push(request.postDataJSON().hcaptchaToken);
		const success = submittedTokens.length === 2;
		await route.fulfill({
			status: success ? 200 : 502,
			headers,
			json: {
				success,
				message: success ? "Subscribed" : "Webhook unavailable",
			},
		});
	});

	await page.goto("/");
	const form = page.locator("#newsletter-form");
	await expect(form).toHaveAttribute("data-newsletter-bound", "true");
	await expect(page.locator("#newsletter-captcha-wrapper")).toHaveAttribute(
		"data-sitekey",
		/\S/,
	);
	const email = page.locator("#newsletter-email");
	const submit = form.locator('button[type="submit"]');
	const captcha = page.getByText("Solve test captcha", { exact: true });
	const status = page.locator("#newsletter-status");

	await email.fill("newsletter-test@example.com");
	await captcha.click();
	await submit.click();
	await expect(status).toHaveText("Webhook unavailable");
	await expect(email).toHaveValue("newsletter-test@example.com");
	await expect(captcha).toBeEnabled({ timeout: 2_000 });

	await submit.click();
	await expect(status).toHaveText(
		"Por favor, completa la verificación captcha",
	);
	expect(submittedTokens).toEqual(["mock-token-1"]);

	await captcha.click();
	await submit.click();
	await expect(status).toHaveText("Subscribed");
	expect(submittedTokens).toEqual(["mock-token-1", "mock-token-2"]);
	await expect(email).toHaveValue("");
});
