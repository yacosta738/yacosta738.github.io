import { describe, expect, it } from "vitest";
import {
	collectEntryReferences,
	findMissingReferences,
} from "../../../scripts/notion-content-validation.mjs";

describe("collectEntryReferences", () => {
	it("collects tag, category and author references", () => {
		const references = collectEntryReferences({
			id: "es/2026/04/28/kafka-claves-de-particion",
			data: {
				tags: [
					{ id: "es/kafka", collection: "tags" },
					{ id: "es/event-driven", collection: "tags" },
				],
				category: { id: "es/software-development", collection: "categories" },
				author: { id: "es/yuniel-acosta-perez", collection: "authors" },
			},
		});

		expect(references).toEqual([
			{ collection: "tags", id: "es/kafka" },
			{ collection: "tags", id: "es/event-driven" },
			{ collection: "categories", id: "es/software-development" },
			{ collection: "authors", id: "es/yuniel-acosta-perez" },
		]);
	});

	it("supports plain string references", () => {
		const references = collectEntryReferences({
			id: "es/2026/04/28/kafka-claves-de-particion",
			data: {
				tags: ["es/kafka"],
				category: "es/software-development",
				author: "es/yuniel-acosta-perez",
			},
		});

		expect(references).toEqual([
			{ collection: "tags", id: "es/kafka" },
			{ collection: "categories", id: "es/software-development" },
			{ collection: "authors", id: "es/yuniel-acosta-perez" },
		]);
	});

	it("ignores entries without taxonomy data", () => {
		expect(collectEntryReferences({ id: "es/2026/04/28/x" })).toEqual([]);
	});
});

describe("findMissingReferences", () => {
	it("reports references without a local file", () => {
		const missing = findMissingReferences(
			[
				{
					id: "es/2026/04/28/kafka-claves-de-particion",
					data: {
						tags: [{ id: "es/kafka", collection: "tags" }],
						category: {
							id: "es/software-development",
							collection: "categories",
						},
					},
				},
			],
			new Set(["tags/es/java", "categories/es/software-development"]),
		);

		expect(missing).toEqual([
			{
				entryId: "es/2026/04/28/kafka-claves-de-particion",
				collection: "tags",
				id: "es/kafka",
			},
		]);
	});

	it("reports nothing when every reference exists", () => {
		const missing = findMissingReferences(
			[
				{
					id: "es/2026/04/28/kafka-claves-de-particion",
					data: { tags: [{ id: "es/kafka", collection: "tags" }] },
				},
			],
			new Set(["tags/es/kafka"]),
		);

		expect(missing).toEqual([]);
	});
});
