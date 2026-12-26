# Agents show pages of HTML in the conversation

An agent can put a page of HTML into its Thread. It draws the page in the hidden Edge first (`page_check`), gets a picture and the errors, and then shows it (`page_show`). A page with errors is never shown.

The app only sets the font and the colors, and tells agents nothing about style beyond that. T3 Code does the same, and it's the reason its pages all look different: the subject decides the form. So don't add styles for headings, tables or cards, and no templates.

## Consequences

- Pages are written by agents, so they're sealed off: a frame without the app's origin, and a policy that only lets out https. A page can only say how tall it is, which link was clicked, and what was chosen. The app checks each of those.
- A page is as tall as its content. Heights of the window (`vh`) are refused, because the page would grow forever.
- They're files in the user's data folder, and go when their Thread does.
