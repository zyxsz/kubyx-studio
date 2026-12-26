--!strict
-- Plays the movements of 3D models from Kubyx Studio. They're numbers in Luau files, so nothing has to be published.
-- Kubyx Studio wrote this file once and never changes it again. It's yours to change.
--
-- Once, in a LocalScript, so every model that Kubyx Studio put into the game moves:
--     require(path.to.ModelPlayer).start()
-- From then on any script, also on the server, says what a model plays:
--     model:SetAttribute("Playing", "Hero_Walk")
--     model:SetAttribute("PlayingSpeed", 1.5)
--
-- For more control, on the client and without start():
--     local player = ModelPlayer.new(model, require(path.to.HeroMotion))
--     player:play("Hero_Walk", { fade = 0.2, speed = 1 })
--     player.ended:Connect(function(name) end)   -- after a movement that doesn't loop
--     player:destroy()
local CollectionService = game:GetService("CollectionService")
local RunService = game:GetService("RunService")

local TAG = "KubyxModel"
-- Models further away than this from the camera hold still.
local FAR = 400

export type Clip = {
	seconds: number,
	loops: boolean,
	-- For a walk or a run: how fast it moves over the ground at normal speed, in studs a second.
	speed: number?,
	-- The joints it moves, each with its frames.
	tracks: { [string]: string },
}
export type Motion = { clips: { [string]: Clip } }
type Track = { motor: Motor6D, frames: { CFrame } }

local ModelPlayer = {}
ModelPlayer.__index = ModelPlayer

local unpacked: { [string]: { CFrame } } = setmetatable({}, { __mode = "v" }) :: any

-- Seven whole numbers for each frame: the place in thousandths of a stud, and the turn as a quaternion in ten-thousandths.
local function unpackFrames(text: string): { CFrame }
	local known = unpacked[text]
	if known then
		return known
	end
	local numbers = string.split(text, " ")
	local frames = table.create(#numbers // 7)
	for at = 1, #numbers - 6, 7 do
		local function read(by: number): number
			return tonumber(numbers[at + by]) or 0
		end
		table.insert(
			frames,
			CFrame.new(read(0) / 1000, read(1) / 1000, read(2) / 1000, read(3), read(4), read(5), read(6))
		)
	end
	unpacked[text] = frames
	return frames
end

function ModelPlayer.new(model: Model, motion: Motion)
	local motors: { [string]: Motor6D } = {}
	for _, one in model:GetDescendants() do
		if one:IsA("Motor6D") then
			motors[one.Name] = one
		end
	end
	local ended = Instance.new("BindableEvent")
	local self = setmetatable({
		model = model,
		motion = motion,
		motors = motors,
		ended = ended.Event,
		speed = 1,
		_ended = ended,
		_clip = nil :: Clip?,
		_name = nil :: string?,
		_time = 0,
		_isOver = false,
		_tracks = {} :: { [string]: Track },
		_from = {} :: { [Motor6D]: CFrame },
		_fade = 0,
		_faded = 0,
		_connection = nil :: RBXScriptConnection?,
	}, ModelPlayer)
	self._connection = RunService.PreAnimation:Connect(function(seconds)
		self:step(seconds)
	end)
	return self
end

export type Player = typeof(ModelPlayer.new((nil :: any) :: Model, (nil :: any) :: Motion))

-- Goes over to a movement. `fade` is how long that takes, in seconds. The same one again starts it from the beginning.
function ModelPlayer.play(self: Player, name: string, options: { fade: number?, speed: number? }?)
	local clip = self.motion.clips[name]
	if not clip then
		local names = {}
		for one in self.motion.clips do
			table.insert(names, one)
		end
		error(`{self.model.Name} has no movement “{name}”. It has: {table.concat(names, ", ")}.`, 2)
	end
	local tracks: { [string]: Track } = {}
	for joint, text in clip.tracks do
		local motor = self.motors[joint]
		if motor then
			tracks[joint] = { motor = motor, frames = unpackFrames(text) }
		end
	end
	for _, motor in self.motors do
		self._from[motor] = motor.Transform
	end
	self._clip, self._name, self._tracks = clip, name, tracks
	self._time, self._isOver, self._faded = 0, false, 0
	self._fade = if options and options.fade then options.fade else 0.2
	self.speed = if options and options.speed then options.speed else 1
end

-- Goes back to how the model stands at rest.
function ModelPlayer.stop(self: Player, fade: number?)
	for _, motor in self.motors do
		self._from[motor] = motor.Transform
	end
	self._clip, self._name, self._tracks = nil, nil, {}
	self._fade, self._faded = fade or 0.2, 0
end

function ModelPlayer.step(self: Player, seconds: number)
	local clip = self._clip
	if clip then
		local before = self._time
		self._time += seconds * self.speed
		if clip.loops then
			self._time %= clip.seconds
		else
			self._time = math.clamp(self._time, 0, clip.seconds)
			if self._time >= clip.seconds and before == self._time and self._faded >= self._fade then
				return
			end
		end
	elseif self._faded > self._fade then
		return
	end
	self._faded += seconds
	local weight = if self._fade > 0 then math.min(1, self._faded / self._fade) else 1
	local camera = workspace.CurrentCamera
	local isFar = camera and (camera.CFrame.Position - self.model:GetPivot().Position).Magnitude > FAR
	if not isFar then
		for joint, motor in self.motors do
			local track = self._tracks[joint]
			local target = CFrame.identity
			if clip and track then
				local frames = track.frames
				local at = self._time / clip.seconds * (#frames - 1)
				local index = math.min(math.floor(at), #frames - 2)
				target = if #frames < 2 then frames[1] else frames[index + 1]:Lerp(frames[index + 2], at - index)
			end
			motor.Transform = if weight < 1 then (self._from[motor] or CFrame.identity):Lerp(target, weight) else target
		end
	end
	if clip and not clip.loops and not self._isOver and self._time >= clip.seconds then
		self._isOver = true
		self._ended:Fire(self._name)
	end
end

function ModelPlayer.destroy(self: Player)
	if self._connection then
		self._connection:Disconnect()
		self._connection = nil
	end
	self._ended:Destroy()
end

local isStarted = false

-- Moves every model that Kubyx Studio put into the game, by its attribute “Playing”. Its movements lie beside this script.
function ModelPlayer.start()
	assert(RunService:IsClient(), "ModelPlayer.start() belongs in a LocalScript, so it looks smooth for each player.")
	if isStarted then
		return
	end
	isStarted = true
	local players: { [Instance]: Player } = {}
	local function add(model: Instance)
		local name = model:GetAttribute("Motion")
		if not model:IsA("Model") or type(name) ~= "string" or players[model] or not model:IsDescendantOf(workspace) then
			return
		end
		local file = script.Parent and script.Parent:WaitForChild(name, 10)
		if not file then
			warn(`ModelPlayer: the movements {name} of {model:GetFullName()} aren't beside this script.`)
			return
		end
		if players[model] or not model:IsDescendantOf(workspace) then
			return
		end
		local player = ModelPlayer.new(model, (require :: any)(file))
		players[model] = player
		local function follow()
			local wanted = model:GetAttribute("Playing")
			if type(wanted) == "string" and player.motion.clips[wanted] then
				player:play(wanted, { speed = player.speed })
			else
				player:stop()
			end
		end
		local function pace()
			local speed = model:GetAttribute("PlayingSpeed")
			player.speed = if type(speed) == "number" then speed else 1
		end
		pace()
		follow()
		model:GetAttributeChangedSignal("Playing"):Connect(function()
			if players[model] == player then
				follow()
			end
		end)
		model:GetAttributeChangedSignal("PlayingSpeed"):Connect(pace)
	end
	local function remove(model: Instance)
		local player = players[model]
		if player then
			players[model] = nil
			player:destroy()
		end
	end
	CollectionService:GetInstanceAddedSignal(TAG):Connect(add)
	CollectionService:GetInstanceRemovedSignal(TAG):Connect(remove)
	for _, model in CollectionService:GetTagged(TAG) do
		task.spawn(add, model)
	end
end

return ModelPlayer
