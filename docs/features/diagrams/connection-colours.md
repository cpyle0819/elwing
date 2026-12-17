# Connection colours

Every connection is drawn in grey unless you give it a colour. Colour connections to make one flow
stand out from the rest, for example the path a request takes or the work that happens in the
background.

## Ask for a colour

Starting from the [photo upload diagram](architecture-diagrams.md):

> In my "Photo uploads" diagram, colour the thumbnail path orange: the arrows to the queue, to the
> thumbnail function and back to the bucket.

## What you get

![Photo uploads with the thumbnail path in orange](images/connection-colours-photo-uploads.png)

The line, its arrowhead and its label all take the colour, in SVG, PNG and Excalidraw exports.
Nothing else about the connection changes: its endpoints, relationship, label and route stay as
they were.

## Choosing colours

- **Colours** can be named in plain language, such as "orange", or given as a hex code such as
  `#c2410c`. When you change an existing diagram, the short form `#c41` works too. A diagram file
  you import needs six-digit codes. Elwing stores every colour as a six-digit lower-case code.
- **Removing** a colour puts the connection back to the default grey (`#718894`): "Make the
  thumbnail arrows grey again."
- **Contrast** is not checked. Pick a colour that stands out against the
  [export background](../sharing/backgrounds.md) you use.
- **Paired arrows.** A "reads from" and "writes to" pair between the same two resources is drawn as
  one two-way connector. It stays one connector only while both arrows have the same colour.

## When the agent adds colours on its own

The agent colours connections only when you ask, or when you want separate flows told apart.
Colour is never the only way a diagram shows meaning; labels still say what each connection does.

## Good to know

Any existing connection can be recoloured, including older connections that Elwing keeps for
review because its catalog no longer documents them. Recolouring one doesn't change or re-check its
relationship.

## Related

- [Edit an existing diagram](editing-diagrams.md)
- [Badges](badges.md)
