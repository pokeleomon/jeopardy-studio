# Jeopardy Studio

Build a Jeopardy-style trivia game in a slide editor, then host it on one screen. Used tiles cover themselves, and the scores stay visible below the board.

## Download for Windows

[Download the Windows x64 launcher](https://github.com/pokeleomon/jeopardy-studio/releases/latest/download/Jeopardy-Studio-Windows-x64.exe) · [All release files](https://github.com/pokeleomon/jeopardy-studio/releases/latest) · [User guide](USER-GUIDE.md)

1. Download and open **Jeopardy-Studio-Windows-x64.exe**. If you download the ZIP with the offline manual, extract it first.
2. The launcher opens Jeopardy Studio in your default browser at `http://127.0.0.1:4176/`. It includes its own runtime and works without a sign-in.
3. Try **Friday Night Trivia**, or select **My games → New blank game**. Select **Host game** when your board is ready.

Games and uploaded files are saved on your computer. Use **My games → Export current** to back up a game or send a copy to another host. Linked media and embeds need internet access during play.

## What you can build

- Custom category and point rows, board colors and proportions, team photos and colors, and optional Final Jeopardy.
- Clues with multiple slides, editable text boxes, images, video, and configurable click actions.
- Staged clues with points per reveal, Daily Doubles, Lightning, Pin the Answer, Draft cards, and a round lineup that carries scores forward.
- Masked Final wager entry, a dedicated Final scores screen, and an optional tiebreaker.
- Batch media uploads and guided PowerPoint import for editable text and supported embedded pictures.

## Run from source

With Node.js 24, run these commands from the repository root:

```sh
npm test
npm run dev
```

The preview prints its local address and saves its workspace under `.preview-data/first-draft/`. Set `JEOPARDY_PREVIEW_PORT` or `JEOPARDY_PREVIEW_PROFILE` to use a different port or workspace.

On Windows x64, `npm run build:windows -- --portable` builds the standalone launcher in `dist/release/`. This uses the Windows .NET Framework C# compiler and the official Node.js distribution, including the `LICENSE` file next to `node.exe`.
