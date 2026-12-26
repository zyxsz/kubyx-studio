import { expect, test } from "bun:test";
import { isEverydayCloud } from "./tools";

const upload = (context: object) => ({
	method: "POST",
	endpoint: "/assets/v1/assets",
	body: JSON.stringify({
		request: {
			assetType: "Model",
			displayName: "cascatapa_skin",
			creationContext: { creator: { userId: "1" }, ...context },
		},
	}),
});

test("Auto reads and uploads by itself", () => {
	expect(isEverydayCloud(upload({}))).toBe(true);
	expect(isEverydayCloud(upload({ expectedPrice: 0 }))).toBe(true);
	expect(
		isEverydayCloud({
			method: "get",
			endpoint: "/assets/v1/operations/308ca901",
		}),
	).toBe(true);
	expect(
		isEverydayCloud({
			method: "PATCH",
			endpoint: "https://apis.roblox.com/assets/v1/assets/12?updateMask=x",
		}),
	).toBe(true);
});

test("it asks before anything that costs Robux, deletes, or changes the game", () => {
	expect(isEverydayCloud(upload({ expectedPrice: 100 }))).toBe(false);
	expect(isEverydayCloud({ ...upload({}), body: "{broken" })).toBe(false);
	for (const [method, endpoint] of [
		["POST", "/assets/v1/assets/12:archive"],
		["DELETE", "/assets/v1/assets/12"],
		["POST", "/universes/v1/1/places/2/versions"],
		["POST", "/game-passes/v1/universes/1/game-passes"],
		["PATCH", "/cloud/v2/universes/1"],
		["POST", "https://elsewhere.com/assets/v1/assets"],
		[undefined, "/assets/v1/assets"],
	]) {
		expect(isEverydayCloud({ method, endpoint })).toBe(false);
	}
});
