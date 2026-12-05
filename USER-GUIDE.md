# Jeopardy Studio user guide

## Start the app

1. Download **Jeopardy-Studio-Windows-x64.exe** from the GitHub release. If you downloaded the ZIP, extract it before running the launcher.
2. Double-click the launcher. It opens your default browser at `http://127.0.0.1:4176/`. Give it a few seconds on the first run.
3. Open the included **Friday Night Trivia** if you want to see a working game. To start fresh, choose **My games → New blank game**.

There is no account setup. You can use the editor and host with uploaded media offline. Web images and online video embeds depend on the internet and the provider.

## Build your board

1. Click the title to name the game. Use **+ Category** and **+ Point row** to change the board size. Edit category names and point values from the board and its settings.
2. In the board inspector, set the palette, board colors, category header and row colors, and height ratios. Select a specific tile to give it its own colors, point override, or Daily Double wager.
3. Select a tile to edit its **Question** and **Answer** slides. Use **Quick Fill** when you already have a list of questions and answers.
4. Add slides between the question and answer for instructions or extra reveals. Select the slide name to rename it and use its click action to choose whether it advances or returns to the board. The default sequence follows slide order and returns to the board after the last slide.
5. Add a text box, then drag it or use the arrow keys to move it. Drag its handles to resize it and select text to use the formatting toolbar. Press **Backspace** or **Delete** to remove selected text boxes or images. If you’re typing inside a box, press **Esc** first to select the box itself.
6. Use **Check game** before hosting to catch empty clues or missing uploads. Fix the listed items or skip blank clues for that run.

### Pictures, audio, and video

- Drop or paste an image onto a slide, or use the image tool to add a local file or link. If the origin blocks copying a web image, Studio can save the image link when the browser can display it.
- Open **Media library** to upload multiple files together, add answers and credits, insert media into an open slide, or send the selected files to Lightning.
- Use **Embed a video** on a slide for YouTube, Vimeo, or HTTPS MP4 URLs. Some providers or videos disable embedded playback. Test any linked media from the same browser and network you’ll use on game day.
- In **Media library → Import PowerPoint**, open a `.pptx` and map each slide to a question or answer slot. The importer brings supported pictures and editable text into Studio’s slide layout. PowerPoint animations, slide layouts, links, audio, and video need to be rebuilt in Studio.

## Set up extra rounds

| Feature | How to use it |
| --- | --- |
| Staged clue | Open a board tile and choose **Staged clue**. Add text, images, audio, or video to the sequence and set each reveal’s point value. You can save a sequence as a template and reuse it on a board or in Lightning. Uploaded and compatible direct clips support start and end times. |
| Daily Double | Enable **Daily Double wager** on the tile, then choose a team and enter the wager when you host. |
| Lightning | Use **Lightning round** on the board toolbar. Add image, audio, multiple-choice, or staged items. The host chooses who earned each award. |
| Pin the Answer | Open **Round lineup** and configure Pin the Answer. Add an image, mark the target, and set the tolerance and points. Enter each team’s guess before revealing and scoring them. |
| Draft | Open **Round lineup** and configure Draft. Add challenge cards with point awards or cards that double a team’s next positive Quick Score award. |
| Multiple boards and interludes | Enable **Round lineup**, add and arrange boards and other rounds, and edit each board separately. When a round is finished, select **Next round** or press **J**. Team scores carry across the lineup. |

To include **Final Jeopardy**, enable it in the main board’s settings and edit its clue. In a lineup, you can enable masked wager entry before showing the clue. You can also add a tiebreaker clue and answer for a tie at the top of the Final scores.

## Host and score

1. Select **Host game**. Add the contestant or team names and set their optional photos and colors on the setup screen.
2. Start hosting and enter fullscreen with the fullscreen button. Press **H** to show or hide the host controls, and **S** to show or hide the scores.
3. Click a point value to open its clue. Click the slide to follow its sequence. A completed clue’s tile is covered when you return to the board. If you opened the wrong clue, press **B** before using it.
4. To score one team, click that team under the board or slide. Use the point-value buttons for the last tile you opened, or enter a score manually. Use **Update scores** from the host controls to edit multiple teams together, or use **Q** for Quick Score and **U** to undo a score change.
5. Once regular play ends, open **Final Jeopardy** if enabled. Finish the clue to reach **Final scores**, then record wagers and mark answers correct or incorrect. This screen remains after scoring. If you scheduled a tiebreaker and there is a tie for first, use the tiebreaker to choose the winner.

### Hosting shortcuts

| Key | Action |
| --- | --- |
| **H** | Show or hide fullscreen host controls. |
| **S** | Show or hide scores. On Final scores, open wager editing. |
| **B** | Return to the board without using the open clue. |
| **Q** / **U** | Toggle Quick Score or undo the last score change. |
| **T** / **R** | Start or pause an enabled countdown, or reset it. |
| **L** | Open an enabled Lightning round from the board when available. |
| **J** | Advance to the next scheduled round when ready. |
| **←** / **→** | Page across a wide board. |
| **Enter** / **Space** | Open a focused clue or advance a focused slide. |
| **Esc** | Close a dialog or leave browser fullscreen. |

The Studio settings button also lists slide-editing shortcuts.

## Back up and share games

- Open **My games → Export current** to download a `.jeopardy.json` game file. The export includes your boards, clue content, round setup, and supported uploaded media. Linked media stays linked and live scores stay with the current host session.
- To load a copy on another computer, launch Studio and choose **My games → Import game**. Use **Duplicate current** if you want to change a copy before hosting.
- The release launcher stores its workspace under `%LOCALAPPDATA%\Jeopardy Studio\workspace`. Replacing the launcher with a new download keeps that folder. Export important games before moving to another computer.

## Troubleshooting

- **The browser did not open.** Wait a few seconds, then open `http://127.0.0.1:4176/` manually. If the address is already occupied by another program, run the launcher from PowerShell with `& '.\Jeopardy-Studio-Windows-x64.exe' --port 4180`.
- **Windows shows an unfamiliar-publisher message.** The launcher is unsigned. Make sure you got it from the repository’s release and check the SHA-256 file before deciding whether to run it. Some school or workplace computers require IT approval for unsigned programs.
- **An image or clip does not load.** Try the original link first, or upload a file you have permission to use. Use **Check game** to find missing uploads and test any online embeds before hosting.
- **A wide board appears to have missing categories.** Use **←** or **→** to move between pages.
