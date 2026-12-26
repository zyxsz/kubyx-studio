--!strict
-- Starts the services of one side, the server's or a player's. Every service is a module that may have `init` and
-- `start`. First `init` runs on each, one after the other. Then `start` runs on each in a thread of its own, so there
-- a service can use all the others. One that breaks says so, and doesn't stop the rest.
local Services = {}

export type Service = { [string]: any }

local function try(name: string, step: string, run: () -> ())
	local isDone, problem = xpcall(function()
		run()
		return nil
	end, debug.traceback)
	if not isDone then
		warn(`{name} broke in {step}: {problem}`)
	end
end

function Services.run(folders: { Instance })
	local found: { { name: string, service: Service } } = {}
	for _, folder in folders do
		local modules = folder:GetChildren()
		table.sort(modules, function(a: Instance, b: Instance)
			return a.Name < b.Name
		end)
		for _, module in modules do
			if not module:IsA("ModuleScript") then
				continue
			end
			try(module.Name, "its file", function()
				local service = (require :: any)(module)
				if type(service) == "table" then
					table.insert(found, { name = module.Name, service = service })
				end
			end)
		end
	end
	for _, one in found do
		if one.service.init then
			try(one.name, "init", function()
				(one.service :: any):init()
			end)
		end
	end
	for _, one in found do
		if one.service.start then
			task.spawn(try, one.name, "start", function()
				(one.service :: any):start()
			end)
		end
	end
end

return Services
