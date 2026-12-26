/** Studio loads this many at the same time. With more, it soon refuses them for a while. */
const LANES = 16;
/** In one run, so no single one takes long. */
const CHUNK = 400;
const SECONDS = 170;

export type Sizes = Record<string, [number, number] | null>;

/**
 * Gives back "id width height" for each picture, and zeros for one that can't be loaded. Studio also refuses pictures when
 * it loaded many in a short time. That passes, so it waits and tries again. What it never got to is left out.
 */
const measuring = (ids: string[]) => `
local service = game:GetService("AssetService")
local ids, out, at, busy, from = { ${ids.join(", ")} }, {}, 0, 0, os.clock()
local function isOver() return os.clock() - from > ${SECONDS - 20} end
for _ = 1, ${LANES} do
	busy += 1
	task.spawn(function()
		while at < #ids and not isOver() do
			at += 1
			local id = ids[at]
			for try = 1, 10 do
				local ok, image = pcall(function()
					return service:CreateEditableImageAsync(Content.fromAssetId(id))
				end)
				if ok and image then
					table.insert(out, string.format("%.0f %d %d", id, image.Size.X, image.Size.Y))
					image:Destroy()
					break
				end
				local why = tostring(image)
				if string.find(why, "Failed to load") or string.find(why, "no permission") then
					table.insert(out, string.format("%.0f 0 0", id))
					break
				end
				if isOver() then break end
				task.wait(try / 2)
			end
		end
		busy -= 1
	end)
end
while busy > 0 and os.clock() - from < ${SECONDS - 5} do task.wait(0.05) end
return table.concat(out, "\\n")`;

const toSizes = (answer: string): Sizes =>
	Object.fromEntries(
		[...answer.matchAll(/^(\d+) (\d+) (\d+)$/gm)].map(([, id, w, h]) => [
			id,
			Number(w) > 0 ? [Number(w), Number(h)] : null,
		]),
	);

/**
 * Asks Studio for the real sizes of pictures. What's known is kept after each run, so nothing is lost when it's stopped.
 * One only counts as impossible when it failed twice, some time apart.
 */
export async function measurePictures(
	ids: string[],
	read: (code: string, seconds: number) => Promise<string>,
	keep: (sizes: Sizes) => Promise<void>,
) {
	let measured = 0;
	const run = async (some: string[], isLast: boolean) => {
		const failed: string[] = [];
		for (let index = 0; index < some.length; index += CHUNK) {
			const part = some.slice(index, index + CHUNK);
			const found = Object.entries(
				toSizes(await read(measuring(part), SECONDS)),
			);
			const good = found.filter(([, size]) => size);
			const bad = found.filter(([, size]) => !size);
			await keep(Object.fromEntries(isLast ? found : good));
			measured += good.length;
			failed.push(...bad.map(([id]) => id));
		}
		return failed;
	};
	const failed = await run(ids, false);
	// Without a sign-in or internet, nothing loads at all. That says nothing about the pictures.
	if (measured === 0 && ids.length >= 10) {
		throw new Error(
			"Studio couldn't load a single picture. Maybe nobody is signed in there, or Roblox can't be reached.",
		);
	}
	const impossible = await run(failed, true);
	return { measured, failed: impossible.length };
}
