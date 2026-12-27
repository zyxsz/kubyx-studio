/** What a picture is, from how its Base64 begins. */
export const mediaTypeOf = (data: string) =>
	data.startsWith("/9j/")
		? "image/jpeg"
		: data.startsWith("UklGR")
			? "image/webp"
			: data.startsWith("R0lGOD")
				? "image/gif"
				: "image/png";

export const endingOf = (mediaType: string) =>
	(mediaType.split("/")[1] ?? "png").replace("jpeg", "jpg");
