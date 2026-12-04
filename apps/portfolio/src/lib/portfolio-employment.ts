import type Work from "@/core/resume/work/work.model";
import type { Lang } from "@/i18n";

/** Present the Deutsche Bank contract as a client engagement, not a second employer. */
export function portfolioEmployment(work: Work[], language: Lang): Work[] {
	const gft = work.find(({ name }) => name === "GFT Technologies");
	if (!gft) return work;
	return work.map((item) =>
		item.name === "Deutsche Bank"
			? {
					...item,
					name: gft.name,
					url: gft.url,
					location: gft.location,
					position:
						language === "es"
							? "Proyecto para Deutsche Bank (CLM)"
							: "Deutsche Bank client engagement (CLM)",
				}
			: item,
	);
}
