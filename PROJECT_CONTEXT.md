# AFLIX Project Context

## Brand identity

- **Brand:** AFLIX
- **Tagline:** Every Story. One Destination.
- **Primary colour:** `#E50914`
- **Background:** `#090909`

## Playback provider behaviour

When a user clicks Play on a movie or TV episode, the streaming provider may open an advertisement in a separate browser tab or window. The user returns to the original AFLIX tab and clicks Play a second time before the actual movie or episode starts.

This is existing provider behaviour, not necessarily a bug in AFLIX.

Do not automatically attempt to fix, remove, or change this behaviour when working on unrelated features. Preserve the existing playback integration unless the user explicitly requests playback changes.
