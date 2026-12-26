import type { RobloxGame } from "@kubyx-studio/api/contract";
import { Button } from "@kubyx-studio/ui/components/button";
import { Input } from "@kubyx-studio/ui/components/input";
import { ScrollArea } from "@kubyx-studio/ui/components/scroll-area";
import { Spinner } from "@kubyx-studio/ui/components/spinner";
import { locale, tr } from "@kubyx-studio/ui/lib/language";
import { focusRing } from "@kubyx-studio/ui/lib/styles";
import { cn } from "@kubyx-studio/ui/lib/utils";
import * as React from "react";
import { api, attempt } from "@/lib/api";
import { useStudios } from "@/lib/studios";

/** The user's games on Roblox. A hidden Studio looks them up, so it takes a moment the first time. */
export function GameList({
	onChoose,
	chosen,
	busy,
	className,
}: {
	onChoose: (game: RobloxGame) => void;
	/** The one that's shown as chosen. */
	chosen?: number;
	/** The one something happens with right now. */
	busy?: number;
	className?: string;
}) {
	const [games, setGames] = React.useState<RobloxGame[]>();
	const [problem, setProblem] = React.useState<string>();
	const [query, setQuery] = React.useState("");
	// Why it isn't going on yet, such as too little memory.
	const note = useStudios()?.studios.find(
		({ isManaged, state, note }) => isManaged && state === "waiting" && note,
	)?.note;
	const load = React.useCallback(() => {
		setProblem(undefined);
		api.place.games.query().then(setGames, (error) => {
			setProblem(error instanceof Error ? error.message : String(error));
		});
	}, []);
	React.useEffect(load, [load]);

	if (problem) {
		return (
			<div
				className={cn(
					"flex flex-col items-center justify-center gap-4 text-center",
					className,
				)}
			>
				<p className="text-muted-foreground max-w-80 text-pretty">
					{tr(problem)}
				</p>
				<Button variant="secondary" onClick={load}>
					Try again
				</Button>
			</div>
		);
	}
	if (!games) {
		return (
			<div
				className={cn(
					"text-muted-foreground flex flex-col items-center justify-center gap-3 text-center",
					className,
				)}
			>
				<Spinner />
				<p className="max-w-72 text-pretty">
					{note
						? tr(note)
						: "Asking Roblox through a hidden Studio. This takes about ten seconds."}
				</p>
			</div>
		);
	}
	const words = query.trim().toLowerCase();
	const found = games.filter(({ name, group }) =>
		`${name} ${group ?? ""}`.toLowerCase().includes(words),
	);
	return (
		<div className={cn("flex flex-col gap-3", className)}>
			<Input
				autoFocus
				className="shrink-0"
				aria-label="Search your games"
				placeholder="Search your games"
				value={query}
				onChange={(event) => setQuery(event.target.value)}
			/>
			<ScrollArea className="-mx-2 min-h-0 flex-1">
				<div className="flex flex-col px-2">
					{found.map((game) => {
						const { universeId, name, group, updatedAt } = game;
						return (
							<button
								key={universeId}
								type="button"
								disabled={busy !== undefined}
								aria-pressed={universeId === chosen}
								onClick={() => onChoose(game)}
								className={cn(
									"hover:bg-hover aria-pressed:bg-selected flex h-12 shrink-0 cursor-pointer items-center gap-3 rounded-xl px-3 text-left transition-colors duration-100",
									focusRing,
								)}
							>
								<span className="flex min-w-0 flex-1 flex-col">
									<span className="truncate text-sm">{name}</span>
									<span className="text-soft truncate text-xs">
										{group ?? "Yours"}
									</span>
								</span>
								{busy === universeId ? (
									<Spinner />
								) : (
									updatedAt && (
										<span className="text-soft shrink-0 text-xs tabular-nums">
											{new Date(updatedAt).toLocaleDateString(locale(), {
												day: "numeric",
												month: "short",
												year: "numeric",
											})}
										</span>
									)
								)}
							</button>
						);
					})}
					{found.length === 0 && (
						<p className="text-muted-foreground py-10 text-center">
							{games.length === 0
								? "This Roblox account has no games yet."
								: `No game matches “${query}”.`}
						</p>
					)}
				</div>
			</ScrollArea>
		</div>
	);
}

/** Adds the places of a game to a Project. */
export function ChooseGame({
	projectId,
	onDone,
}: {
	projectId: string;
	onDone: () => void;
}) {
	const [busy, setBusy] = React.useState<number>();
	return (
		<GameList
			className="h-80"
			busy={busy}
			onChoose={async ({ universeId }) => {
				setBusy(universeId);
				const isAdded = await attempt(
					api.place.add.mutate({ projectId, universeId }).then(() => true),
				);
				setBusy(undefined);
				if (isAdded) onDone();
			}}
		/>
	);
}
