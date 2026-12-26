import * as React from "react";

export const safeZone = `local SIZE = 48 -- studs across, was 36
local ring = Instance.new("Part")
ring.Shape = Enum.PartType.Cylinder
ring.Size = Vector3.new(0.4, SIZE, SIZE)
ring.CFrame = fountain.CFrame * CFrame.Angles(0, 0, math.pi / 2)
ring.Material = Enum.Material.Neon
ring.Transparency = 0.6
ring.Parent = workspace.Lobby

local function isInside(player)
	local root = player.Character.PrimaryPart
	return (root.Position - fountain.Position).Magnitude < SIZE / 2`;

export const spawnsBefore = `local lobby = workspace.Lobby
local pads = lobby.SpawnPads:GetChildren()

for index, pad in pads do
	pad.Anchored = true
	pad.CFrame = lobby.Spawn.CFrame
	pad.Transparency = 1
end

return pads
`;

export const spawnsAfter = `local lobby = workspace.Lobby
local fountain = lobby.Fountain
local pads = lobby.SpawnPads:GetChildren()
local offset = CFrame.new(0, 0, -18)

for index, pad in pads do
	local angle = index / #pads * math.pi * 2
	pad.Anchored = true
	pad.CFrame = fountain.CFrame * CFrame.Angles(0, angle, 0) * offset
	pad.Transparency = 1
end

return pads
`;

/** Hands out text bit by bit, the way an agent writes it. */
export function useArriving(text: string, pieces: RegExp, everyMs: number) {
	const parts = React.useMemo(() => text.match(pieces) ?? [], [text, pieces]);
	const [count, setCount] = React.useState(1);
	const isDone = count >= parts.length;
	React.useEffect(() => {
		if (isDone) return;
		const timer = setInterval(() => setCount((value) => value + 1), everyMs);
		return () => clearInterval(timer);
	}, [isDone, everyMs]);
	return { text: parts.slice(0, count).join(""), isDone };
}
