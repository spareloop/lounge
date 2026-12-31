# What hardware do I need?

**Lounge** runs in the browser and needs nothing beyond Stash. So do intro skipping and the After dark look.

Only **Lounge Tidy's AI features** need more, and the AI can run on a *different* computer from Stash, such as
a gaming PC or a Mac on your network. Stash stays where it is.

## At a glance

| Feature | Works with | Comfortable with |
|---|---|---|
| Better titles (text model) | Any computer with 8 GB of memory and no graphics card, using a small (3–4B) model. Slow: leave it overnight. | A graphics card with 8 GB and a 7–12B model: a few seconds per batch of ten titles. |
| Titles for untitled scenes, After dark pictures (vision model) | A graphics card with 6 GB and a small (4B) vision model. On the CPU alone, minutes per scene. | 8–12 GB and a 12B vision model: about 10 seconds a scene. |
| After dark titles (text model) | Same as better titles. | 12–16 GB for a 27–31B model: the best writing. |
| Voice companion (later release) | 6–8 GB with a small model; a CPU-only mode is planned. | 12–16 GB: replies in about 4 seconds. |

**For reference**, on a mid-range graphics card with 16 GB: the After dark scan of about 500 scenes took around
90 minutes for scene pictures (12B vision model), 15 minutes for about 150 performer pictures, and a few hours
for titles with a 31B model.

Rough memory each model needs (4-bit versions, which are the usual download):

| Model size | Memory | Examples |
|---|---|---|
| 3–4B | 3–4 GB | Gemma 3 4B (sees images), Qwen 3 4B |
| 7–12B | 6–9 GB | Gemma 3/4 12B (sees images), Qwen 2.5 VL 7B (sees images), Mistral Nemo |
| 24–31B | 14–20 GB | Gemma 3 27B, Gemma 4 31B, Mistral Small 24B |

The model has to fit in the graphics card's memory to be fast. If it doesn't, Ollama splits it between card and
CPU, and it gets many times slower.

## No graphics card, or not enough?

- **Use another computer.** Install Ollama or LM Studio on a gaming PC or Mac on your network and enter its
  address in Lounge's settings (Tidy up). See [AI-SERVERS.md](AI-SERVERS.md#another-computer).
- **Go small and slow.** A 3–4B model runs on an ordinary CPU. Fine for titles; leave picture scans running
  overnight, or use them on a few scenes at a time.
- **Apple Silicon Macs** are good at this: a Mac with 16 GB runs the 12B models comfortably, 32 GB or more the
  27–31B ones.
- **Skip it.** Everything else in Lounge works without AI.

## Which models?

- **Less restricted models work best.** Ordinary models may refuse to help with an adult library, or write bland
  titles. Look for "uncensored", "abliterated" or "heretic" in the model name; Tidy prefers these when it picks
  automatically.
- **For pictures, the model must see images:** Gemma 3 or 4, Qwen 2.5 VL / Qwen 3 VL, MiniCPM-V, LLaVA.
- **Leave the model on Automatic** and Tidy picks the best one installed: a known-good model first, then any
  uncensored one, then any that sees images.
