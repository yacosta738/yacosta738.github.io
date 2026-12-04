import { describe, expect, it } from "vitest";
import { portfolioEmployment } from "../../../src/lib/portfolio-employment";

describe("portfolio employment presentation", () => {
	const startDate = new Date("2023-04-01");
	const endDate = new Date("2025-12-01");
	const employer = {
		name: "GFT Technologies",
		position: "Senior Software Engineer",
		startDate: new Date("2023-03-01"),
		url: "https://www.gft.com/",
	};
	const client = {
		name: "Deutsche Bank",
		position: "Senior Software Engineer",
		startDate,
		endDate,
		highlights: ["Built an event-driven integration"],
	};

	it("shows the client engagement under GFT without changing its dates or evidence", () => {
		const other = { name: "Scanntech", position: "Engineer", startDate };
		expect(portfolioEmployment([employer, client, other], "en")).toEqual([
			employer,
			{
				...client,
				name: employer.name,
				url: employer.url,
				position: "Deutsche Bank client engagement (CLM)",
			},
			other,
		]);
		expect(client.name).toBe("Deutsche Bank");
	});

	it("localizes the client relationship and does not invent an absent employer", () => {
		expect(portfolioEmployment([employer, client], "es")[1]?.position).toBe(
			"Proyecto para Deutsche Bank (CLM)",
		);
		expect(portfolioEmployment([client], "es")).toEqual([client]);
	});
});
