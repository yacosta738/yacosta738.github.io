import { contactService } from "@/services";

export function initializeContactForm(
	form: HTMLFormElement,
	signal: AbortSignal,
) {
	const formStatus = form.querySelector<HTMLDivElement>("#form-status");
	const submitButton = form.querySelector<HTMLButtonElement>(
		'button[type="submit"]',
	);
	const nameInput = form.querySelector<HTMLInputElement>("#name");
	const emailInput = form.querySelector<HTMLInputElement>("#email");
	const subjectInput = form.querySelector<HTMLInputElement>("#subject");
	const messageInput = form.querySelector<HTMLTextAreaElement>("#message");
	const honeypotInput = form.querySelector<HTMLInputElement>("#_gotcha");
	const nameError = form.querySelector<HTMLParagraphElement>("#name-error");
	const emailError = form.querySelector<HTMLParagraphElement>("#email-error");
	const subjectError =
		form.querySelector<HTMLParagraphElement>("#subject-error");
	const messageError =
		form.querySelector<HTMLParagraphElement>("#message-error");

	if (
		!formStatus ||
		!submitButton ||
		!nameInput ||
		!emailInput ||
		!subjectInput ||
		!messageInput ||
		!honeypotInput ||
		!nameError ||
		!emailError ||
		!subjectError ||
		!messageError
	) {
		return;
	}

	const translations = {
		en: {
			sending: "Sending...",
			success: "Message sent successfully!",
			error: "Failed to send message. Please try again.",
			nameRequired: "Name is required",
			emailRequired: "Email is required",
			emailInvalid: "Please enter a valid email address",
			subjectRequired: "Subject is required",
			messageRequired: "Message is required",
			messageTooShort: "Message must be at least 10 characters",
			captchaRequired: "Please complete the captcha verification",
		},
		es: {
			sending: "Enviando...",
			success: "¡Mensaje enviado exitosamente!",
			error: "No se pudo enviar el mensaje. Por favor, inténtalo de nuevo.",
			nameRequired: "El nombre es obligatorio",
			emailRequired: "El correo electrónico es obligatorio",
			emailInvalid: "Por favor, introduce un correo electrónico válido",
			subjectRequired: "El asunto es obligatorio",
			messageRequired: "El mensaje es obligatorio",
			messageTooShort: "El mensaje debe tener al menos 10 caracteres",
			captchaRequired: "Por favor completa la verificación del captcha",
		},
	};
	const messages =
		translations[document.documentElement.lang === "es" ? "es" : "en"];

	const validateEmail = (email: string): boolean =>
		/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
	const setErrorDescription = (
		errorElement: HTMLElement,
		inputElement: HTMLElement,
		shown: boolean,
	) => {
		const descriptions = new Set(
			(inputElement.getAttribute("aria-describedby") ?? "")
				.split(/\s+/)
				.filter(Boolean),
		);
		if (shown) descriptions.add(errorElement.id);
		else descriptions.delete(errorElement.id);

		if (descriptions.size) {
			inputElement.setAttribute(
				"aria-describedby",
				[...descriptions].join(" "),
			);
		} else {
			inputElement.removeAttribute("aria-describedby");
		}
	};
	const isNameValid = (): boolean => Boolean(nameInput.value.trim());
	const isEmailValid = (): boolean => validateEmail(emailInput.value.trim());
	const isSubjectValid = (): boolean => Boolean(subjectInput.value.trim());
	const isMessageValid = (): boolean => messageInput.value.trim().length >= 10;
	const getCaptchaToken = (): string | null =>
		window.getCaptchaToken?.("contact-captcha") ?? null;
	const clearError = (errorElement: HTMLElement, inputElement: HTMLElement) => {
		errorElement.textContent = "";
		inputElement.classList.remove("border-red-500");
		inputElement.setAttribute("aria-invalid", "false");
		setErrorDescription(errorElement, inputElement, false);
	};
	const showError = (
		errorElement: HTMLElement,
		inputElement: HTMLElement,
		message: string,
	) => {
		errorElement.textContent = message;
		inputElement.classList.add("border-red-500");
		inputElement.setAttribute("aria-invalid", "true");
		setErrorDescription(errorElement, inputElement, true);
	};
	const validateForm = (
		name: string,
		email: string,
		subject: string,
		message: string,
		hcaptchaToken: string | null,
	): boolean => {
		let hasErrors = false;

		if (!name) {
			showError(nameError, nameInput, messages.nameRequired);
			hasErrors = true;
		}

		if (!email) {
			showError(emailError, emailInput, messages.emailRequired);
			hasErrors = true;
		} else if (!validateEmail(email)) {
			showError(emailError, emailInput, messages.emailInvalid);
			hasErrors = true;
		}

		if (!subject) {
			showError(subjectError, subjectInput, messages.subjectRequired);
			hasErrors = true;
		}

		if (!message) {
			showError(messageError, messageInput, messages.messageRequired);
			hasErrors = true;
		} else if (message.length < 10) {
			showError(messageError, messageInput, messages.messageTooShort);
			hasErrors = true;
		}

		if (!hcaptchaToken) {
			formStatus.textContent = messages.captchaRequired;
			formStatus.className = "mt-4 text-center h-6 text-red-600 font-medium";
			hasErrors = true;
		}

		return !hasErrors;
	};

	for (const input of [nameInput, emailInput, subjectInput, messageInput]) {
		input.setAttribute("aria-invalid", "false");
	}

	let successTimer: number | undefined;
	signal.addEventListener(
		"abort",
		() => {
			if (successTimer !== undefined) window.clearTimeout(successTimer);
		},
		{ once: true },
	);

	nameInput.addEventListener(
		"input",
		() => {
			if (isNameValid()) clearError(nameError, nameInput);
		},
		{ signal },
	);
	emailInput.addEventListener(
		"input",
		() => {
			if (isEmailValid()) clearError(emailError, emailInput);
			else if (emailInput.getAttribute("aria-invalid") === "true") {
				showError(
					emailError,
					emailInput,
					emailInput.value.trim()
						? messages.emailInvalid
						: messages.emailRequired,
				);
			}
		},
		{ signal },
	);
	subjectInput.addEventListener(
		"input",
		() => {
			if (isSubjectValid()) clearError(subjectError, subjectInput);
		},
		{ signal },
	);
	messageInput.addEventListener(
		"input",
		() => {
			if (isMessageValid()) clearError(messageError, messageInput);
			else if (messageInput.getAttribute("aria-invalid") === "true") {
				showError(
					messageError,
					messageInput,
					messageInput.value.trim()
						? messages.messageTooShort
						: messages.messageRequired,
				);
			}
		},
		{ signal },
	);

	form.addEventListener(
		"submit",
		async (event) => {
			event.preventDefault();
			if (signal.aborted) return;

			clearError(nameError, nameInput);
			clearError(emailError, emailInput);
			clearError(subjectError, subjectInput);
			clearError(messageError, messageInput);

			const name = nameInput.value.trim();
			const email = emailInput.value.trim();
			const subject = subjectInput.value.trim();
			const message = messageInput.value.trim();
			const _gotcha = honeypotInput.value;
			const hcaptchaToken = getCaptchaToken();

			if (!validateForm(name, email, subject, message, hcaptchaToken)) {
				[nameInput, emailInput, subjectInput, messageInput]
					.find((input) => input.getAttribute("aria-invalid") === "true")
					?.focus();
				return;
			}

			submitButton.disabled = true;
			const originalButtonText = submitButton.innerHTML;
			const spinnerIcon = `<svg aria-hidden="true" class="animate-spin -ml-1 mr-3 h-5 w-5 text-current inline-block" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>`;
			submitButton.innerHTML = `${spinnerIcon}<span>${messages.sending}</span>`;
			formStatus.className = "mt-4 text-center h-6";
			formStatus.textContent = messages.sending;

			try {
				const result = await contactService.submitContact(
					{
						name,
						email,
						subject,
						message,
						_gotcha,
						hcaptchaToken: hcaptchaToken || undefined,
					},
					signal,
				);
				if (signal.aborted) return;

				if (result.success) {
					formStatus.textContent = result.message || messages.success;
					formStatus.className =
						"mt-4 text-center h-6 text-brand-accent font-medium";
					form.reset();
					window.resetCaptcha?.("contact-captcha");

					successTimer = window.setTimeout(() => {
						formStatus.textContent = "";
						formStatus.className = "mt-4 text-center h-6";
					}, 5000);
				} else {
					formStatus.textContent = result.message || messages.error;
					formStatus.className =
						"mt-4 text-center h-6 text-red-600 font-medium";
				}
			} catch (error) {
				if (signal.aborted) return;
				console.error("Contact form error:", error);
				formStatus.textContent = messages.error;
				formStatus.className = "mt-4 text-center h-6 text-red-600 font-medium";
			} finally {
				if (!signal.aborted && form.isConnected) {
					submitButton.disabled = false;
					submitButton.innerHTML = originalButtonText;
				}
			}
		},
		{ signal },
	);
}
