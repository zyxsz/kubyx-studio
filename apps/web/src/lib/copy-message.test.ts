import { expect, test } from "bun:test";
import { toTagged, toWords } from "./copy-message";

test("a copied message has the names of its tags, and the message box finds them again", () => {
	const text = "Put ![Dog](model:dog) <here>\nwith ![craft](skill:craft)";
	expect(toWords(text)).toBe("Put Dog <here>\nwith $craft");
	expect(toTagged(text)).toBe(
		'<p>Put <span data-tag-reference="model:dog">Dog</span> &lt;here&gt;</p><p>with <span data-skill-reference="craft">$craft</span></p>',
	);
});
