# Admin markers on Team & roles

Scope: one card on the reviewer desk's Team & roles page (`/reviewer/admins`). No other layout changes.

- Purpose: an owner can see who holds the admin marker (the right to act as a builder) and remove it.
- Placement: after the desk role cards, in the same two-column grid. Hidden when nobody holds the marker.
- Components: the page's existing Card, CardHeader, Table and ghost Remove button with a confirm step.
- Copy: one line saying what the marker allows and that removing a reviewer removes it too.
- Not included: granting the marker. That stays with the superadmin bootstrap page.
