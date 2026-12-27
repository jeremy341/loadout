# Review site sign-in and changing your name

Owner request: sign in to the review site as Pixl does, and let builders change their name.

- `/login` on the review host, titled **LOADOUT Dashboard**: one centred card with the mark, the title, one line, the error if any and one button. Uses the desk's own classes.
  Signed-out visitors are sent there once `HCA_REVIEW_REDIRECT_URI` is set. Only staff get a session.
- Settings, Account: the read-only name row becomes a name field and a **Save name** button, with the field's own error line.
- Name rules follow Pixl: 2 to 24 characters, letters, numbers, spaces and `. _ ' -`, with Pixl's word filter.
