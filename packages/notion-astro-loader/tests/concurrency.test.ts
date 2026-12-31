import { describe, expect, it } from "vitest";
import { createConcurrencyLimiter } from "../src/concurrency.js";

const delay = (ms: number) =>
	new Promise<void>((resolve) => {
		setTimeout(resolve, ms);
	});

describe("createConcurrencyLimiter", () => {
	it("rejects invalid concurrency limits", () => {
		expect(() => createConcurrencyLimiter(0)).toThrow(RangeError);
		expect(() => createConcurrencyLimiter(-2)).toThrow(RangeError);
		expect(() => createConcurrencyLimiter(1.5)).toThrow(RangeError);
		expect(() => createConcurrencyLimiter(Number.NaN)).toThrow(RangeError);
	});

	it("never exceeds the configured concurrency limit", async () => {
		const limit = 3;
		const run = createConcurrencyLimiter(limit);
		let active = 0;
		let maxActive = 0;

		const results = await Promise.all(
			Array.from({ length: 12 }, (_, index) =>
				run(async () => {
					active++;
					maxActive = Math.max(maxActive, active);
					await delay(5 + (index % 3) * 5);
					active--;
					return index;
				}),
			),
		);

		expect(maxActive).toBe(limit);
		expect(active).toBe(0);
		expect(results).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
	});

	it("releases slots when tasks reject and continues draining queued tasks", async () => {
		const run = createConcurrencyLimiter(2);
		const started: number[] = [];

		const settled = await Promise.allSettled([
			run(async () => {
				started.push(1);
				await delay(5);
				throw new Error("boom");
			}),
			run(async () => {
				started.push(2);
				await delay(10);
				return "ok-2";
			}),
			run(async () => {
				started.push(3);
				await delay(5);
				return "ok-3";
			}),
		]);

		expect(started).toEqual([1, 2, 3]);
		expect(settled[0]?.status).toBe("rejected");
		expect(settled[1]).toEqual({ status: "fulfilled", value: "ok-2" });
		expect(settled[2]).toEqual({ status: "fulfilled", value: "ok-3" });
	});
});
