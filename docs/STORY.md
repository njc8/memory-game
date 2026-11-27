# Story mode (draft for Nolan)

Status: proposal, nothing built yet.
Edit anything here; I will build from whatever this page says.

## The one-line version

You start the game as an adult at a desk with a to-do list that never ends.
You finish it by going outside and doing the things you used to do as a kid.

## Why this shape

You will not be standing next to the game explaining it, so the game has to say it on its own, fast, and without walls of text.
Gallery visitors play for 5 to 20 minutes, many are not gamers, and in multiplayer they will be busy with each other.
So the story is carried by two lists, the art style, and the clock, not by dialogue.

## The device: two lists

**The work list** is grey, typed, tidy, and it refills.
It sits in the corner like a notification panel: `Inbox (12)`, "Sort the stone by shade", "Re: Re: Fwd: quick sync", "Update the spreadsheet".
Every time you finish one, another arrives.
It is the only part of the game drawn in clean digital type.

**The play list** is a page torn from a kid's notebook: crayon doodles, wobbly checkboxes, no words needed.
Each doodle is something you used to do in this kind of game for no reason at all.
You find out what a doodle means by doing it; then it gets a crayon tick.

The contrast between the two pages is the whole story.
Nobody has to read a sentence to get it.

## The arc

### 1. Clocked in (the first minute)

- You wake at a desk inside the cabin. The world outside the window is a pencil sketch, flat grey light, and the sun does not move.
- The desk has a stack of paper blocks. The work list says to process them. Breaking one adds two more to the inbox.
- After a few tries (or 20 seconds), a sheep bleats outside the open door. One flower by the door is in colour.
- The moment you step outside, a pencil line strikes through the work list and the play list slides in.

### 2. The play list (the rest of the session)

Each item is a crayon doodle. Doing it ticks it, plays a small chime, and brings a little more colour back into how *you* see the world (your paint radius and saturation grow; at the start even your surroundings are sketch-grey).
The order is free; the first three are easy on purpose.

| Doodle | Do this | How the game knows |
|---|---|---|
| a fist and a tree | punch a tree | an oak, birch or pine log remembered |
| a lopsided little house | build a really bad first house | 15 blocks placed within 6 blocks of each other |
| a sheep with a heart | name a sheep | right click a sheep, type a name; it floats above it |
| a sun half under a line | watch a whole sunset | stand mostly still outside from golden hour to dusk |
| a moon over a tiny house | make it through the first night | be alive at dawn |
| an arrow going down | dig straight down | get 12 blocks under the surface by breaking blocks below you |
| a tall tower in a cloud | build a tower to the clouds | stand on a block you placed at y 60 or higher |
| a stick figure diving | jump off something high into water | land in water after falling 8 blocks |
| a question mark | get properly lost | be 80 blocks from the cabin |
| a diamond | find diamonds | diamond remembered |
| two stick figures with swords | play with someone | hit another player, or build within 4 blocks of them for a while |
| a rainbow of squares | make something just because it is pretty | place 4 different colours of wool or flowers side by side |

The sunset item is the quiet centre of the whole piece: the game only gives it to you if you stop and do nothing for a minute.

### 3. Time starts moving

The sun stays frozen in flat office light until you leave the cabin.
Once you are outside, the day and night cycle starts: golden hour, dusk, the first night, morning.
Work stops time; play gives it back.

### 4. Balance (the ending)

After enough ticks (say 8 of 12), the work list changes: it stops refilling.
If you walk back to the desk, the last few papers go quickly and the corner reads `Inbox (0)`.
No big cinematic: a card in the notebook style ("Day 3. Done for today.") and then the game keeps going, because the point is that both lists can live in one day.

## Multiplayer at the gallery

- Every visitor gets their own two lists, saved by the name they join with.
- Everyone's play paints the same shared island, so by the end of class the world shows where people played.
- "Play with someone" is the one item that needs another person, and PvP counts. That nudges the class toward fighting and building together without telling them to.

## What we avoid

- No narrator, no letters from your younger self, no glowing collectibles, no motivational lines.
- Hardly any words. The work list has a few dry, specific ones; the play list has none.
- Colour coming back is a familiar idea in games. Here it is a side effect of choosing to play, not the goal, and it can be cut if it feels like a trope.

## What I need from you

1. **Your real list.** The play list should be *your* childhood: the specific things you actually did in Minecraft as a kid. Give me 8 to 12 and I will turn them into doodles and triggers. The table above is a placeholder.
2. **Words or no words?** I lean almost wordless (doodles only, plus the dry work list).
3. **The desk start.** Is waking at a desk inside the cabin right, or should "work" look different?
4. **The ending.** `Inbox (0)` and the game carries on, or something else?

## Rough build plan (after we agree)

Four parallel lanes on top of the current game, about a day of work:

- **Story engine:** data-driven list items, triggers from game events, per-player progress and save.
- **Lists UI:** the two pages, crayon doodles, ticks, the strike-through, the ending card.
- **World and look:** the desk, paper blocks and the open door at the cabin; frozen office light; colour that grows with your ticks; naming sheep.
- **Multiplayer:** still needed for the class; it can run alongside this (see `docs/MULTIPLAYER.md`).
