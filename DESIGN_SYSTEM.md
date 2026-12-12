# Design system

## Brand
- The approved logo is used as supplied. Do not redraw it, add a tagline, or make a monogram.
- `icons/logo-full.webp`: full approved artwork, used on the loading screen.
- `icons/wordmark.png`: the wordmark lifted from the artwork on a transparent background, used in the header.
- App icons place the wordmark on plain black with no outline, because iOS and Android add their own rounded mask. This avoids a double border. Maskable icons keep the wordmark inside the central safe zone.
- Handwritten lettering is for the brand only. The interface uses the system font.

## Colour
| Name | Hex | Use |
| --- | --- | --- |
| Carbon black | #101210 | Background |
| Graphite | #222622 | Lines and dividers |
| Card | #1a1d1a | Raised surfaces |
| Electric lime | #B8F36D | Primary actions, highlights |
| Chalk white | #F5F5F5 | Text |
| Muted | #a3aaa3 | Secondary text |
| Amber | #ffb86b | Symptoms and cautions |

Lime on carbon and carbon on lime both pass WCAG AA for text.

## Components
- Primary button: lime, 50px tall minimum, 60px for the main action.
- Touch targets: 44px minimum.
- List items: card surface, 14px radius. Sheets slide up from the bottom for forms.
- Dark mode by default, with a light mode switch in the header. In light mode, green text uses #3C6500 for contrast and the wordmark sits on a black chip, because the logo is drawn for a dark background. Motion is short and respects reduced motion.

## Screen sizes
- 380px wide and under (iPhone Duo outer display at about 373px, small phones): tighter padding and smaller steppers. Touch targets stay at 44px.
- 381px to 599px: the standard single column iPhone layout.
- 600px and wider (iPhone Duo inner display, about 670px upright and 870px on its side, iPad, Mac): 2 equal columns with a 44px gap, so a centre fold falls in the gap and not through content.
- Breakpoints are based on width only, so the layout follows the device as it folds, unfolds or rotates.

## Charts and the body figure
- Charts are single series lines: 2px line, 8px markers, a recessive grid, no legend because the title names the series. Tap a point for its value. Every chart has a table view.
- Sequential colour only: muscle heat uses one green at rising strength, grey for none. Text never uses the series colour.
- The body figure is an original design made from simple shapes. It is not copied from any app.
- Status on the body map uses colour plus a label in the legend and in each spot's name.


## Design pass, 0.7

- **Display face:** Barlow Condensed 600 and 700, self hosted in `fonts/`. Used for screen titles, session names and numbers you train by. Body text stays the system font.
- **Labels:** sentence case, 14px semibold, muted. No all caps.
- **Lime:** actions, the current cycle segment, lifted days and completed sets only.
- **Lists:** one grouped container with hairline dividers; tappable rows get a chevron, the next session gets a lime edge.
- **Rest timer:** floating capsule, big condensed digits, a lime bar that drains to zero.
- **Motion:** only in reply to an action (set tick pop, rest bar). Respects reduced motion.
