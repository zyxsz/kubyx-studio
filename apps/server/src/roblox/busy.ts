/**
 * Studio isn't free for this agent yet. It doesn't sit and wait for it: it hears when its turn comes, and does something else
 * until then.
 */
export class StudioBusy extends Error {}

const times = {
	/** So long a call waits for another Thread to be done with a Studio. Most of what they do is over by then. */
	patience: 20_000,
	/** Opening a large place takes a while, and is worth waiting for a little longer. */
	opening: 100_000,
	look: 1000,
};

/** What an agent does with the time, instead of waiting. */
const describeBusy = (
	name: string,
	/** The Thread that uses it, or nothing while it opens. */
	by: { title: string } | undefined,
	/** What the app says about it, such as that it saves. */
	note: string | null,
) =>
	`${
		by
			? `“${name}” isn't free: the Thread “${by.title}” works in it right now.`
			: `“${name}” isn't ready yet${note ? ` (${note})` : ""}.`
	} Nothing ran. Your turn is saved, and you get a message as soon as it's yours, so don't call it again before that and don't wait for it.

Go on without Studio:
- What you wanted to know is often in the Project's files: scripts, settings, speeds, sizes and names. Read the code first.
- studio_look works anyway as soon as Studio is open, also while others use it.
- Do the next part of your work that doesn't need this place. When there's nothing left, end your turn: the message wakes you up.`;

const describeFree = (name: string) =>
	`“${name}” is free now, and yours for the next two minutes. If it was closed meanwhile, your next call opens it again. Do what you needed it for, in as few calls as you can. If you found it out another way meanwhile, go on without it.`;

/**
 * Runs something in a Studio once it's this agent's turn. When that takes too long, it throws, keeps the turn, and says
 * later that it has come. What was asked for doesn't run then: by that time the agent may know better.
 */
export async function takeTurn<Studio, Result>(
	run: (studio: Studio) => Promise<Result>,
	{
		key,
		name,
		coming,
		use,
		about,
		later,
		patience,
		opening,
		look,
	}: {
		/** The Thread and the place. */
		key: string;
		name: string;
		/** Turns that somebody already hears about. */
		coming: Set<string>;
		/** Waits as long as it takes. */
		use: (
			run: (studio: Studio) => Promise<Result>,
			/** Whether it's still for something once the turn comes. */
			isWanted: () => boolean,
		) => Promise<Result>;
		/** Who has it now, if that's another Thread. */
		about: () => { by: { title: string } | undefined; note: string | null };
		/** Tells the agent what comes back, whenever that is. */
		later: (run: () => Promise<string>) => void;
	} & Partial<typeof times>,
): Promise<Result> {
	const busy = () => {
		const { by, note } = about();
		return new StudioBusy(describeBusy(name, by, note));
	};
	if (coming.has(key)) throw busy();
	// An object, because what's in a variable would count as known.
	const turn = { is: "ahead" as "ahead" | "now" | "given up" };
	/** Somebody else had it. Then the news is that it's free, and not that it's open too, which can take much longer. */
	let wasTaken = false;
	const using = use(
		async (studio) => {
			if (turn.is === "given up") return undefined as never;
			turn.is = "now";
			return run(studio);
		},
		() => turn.is !== "given up" || !wasTaken,
	);
	const over = using.then(
		() => true,
		() => true,
	);
	const from = Date.now();
	for (;;) {
		const isOver = await Promise.race([
			over,
			new Promise<false>((resolve) =>
				setTimeout(resolve, look ?? times.look, false),
			),
		]);
		if (isOver || turn.is === "now") return using;
		const most = about().by
			? (patience ?? times.patience)
			: (opening ?? times.opening);
		if (Date.now() - from >= most) break;
	}
	turn.is = "given up";
	wasTaken = about().by !== undefined;
	const problem = busy();
	// Several calls at once only need one message.
	if (!coming.has(key)) {
		coming.add(key);
		later(() =>
			using
				.then(
					() => describeFree(name),
					(error) =>
						`“${name}” can't be used: ${error instanceof Error ? error.message : error}`,
				)
				.finally(() => coming.delete(key)),
		);
	}
	throw problem;
}
