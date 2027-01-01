export type ConcurrencyLimiter = <T>(task: () => Promise<T>) => Promise<T>;

export const DEFAULT_NOTION_CONCURRENCY = 3;
export const DEFAULT_IMAGE_CONCURRENCY = 6;

/**
 * Creates a lightweight, zero-dependency FIFO concurrency limiter.
 * Guarantees that at most `limit` tasks are in flight simultaneously.
 */
export function createConcurrencyLimiter(limit: number): ConcurrencyLimiter {
	if (!Number.isInteger(limit) || limit < 1) {
		throw new RangeError(
			`Concurrency limit must be a positive integer, received ${limit}`,
		);
	}

	let active = 0;
	const queue: Array<() => void> = [];

	const release = () => {
		const next = queue.shift();
		if (next) {
			next();
		} else {
			active--;
		}
	};

	return async <T>(task: () => Promise<T>): Promise<T> => {
		if (active >= limit) {
			await new Promise<void>((resolve) => {
				queue.push(resolve);
			});
		} else {
			active++;
		}

		try {
			return await task();
		} finally {
			release();
		}
	};
}
