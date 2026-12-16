# The Night's Watch

Something has to guard the realm while everyone sleeps. That's the whole idea.

You point this at a code repository before you turn in. Overnight a small crew of agents reads the security findings sitting in that repo, works out which ones are actually real, fixes them, and proves the fix holds before anything touches your main branch. In the morning there's a report waiting that tells you what was broken, what got mended, and how it knows.

Nothing gets kept on trust. If the crew can't prove a fix, the report says so plainly instead of pretending everything is fine.

## The crew

Small on purpose. Five of them, one job each.

- **Lord Commander** runs the night. Hands out the work, keeps order, decides what ships.
- **The Ranger** scouts ahead and brings back the findings worth looking at.
- **The Blacksmith** does the mending. This is Tirion, writing the real code.
- **The Maester** is the one who checks. Reproduces the problem, confirms the fix, writes down the proof. Nothing is done until the Maester signs off.
- **The Raven** carries the word back, writing the morning report from everything the night recorded.

## How a night goes

1. Read the security findings on the repo you set it to watch.
2. For anything that looks real, confirm it inside a throwaway sandbox so nothing live is ever in the blast radius.
3. Hand the fix to the Blacksmith.
4. Check it two ways. The problem has to be gone, and the SonarQube quality gate has to go green. Both, or it doesn't ship.
5. Open the change, write it up, move on to the next one.

If a finding can't be settled either way, it still goes in the report, marked honestly as unconfirmed. Better that than a false all-clear.

## Built to survive the night

The Watch does not quit halfway. Every step is written to disk the moment it happens, so if the machine dies at three in the morning, you pull the plug, the power goes out, whatever happens, it picks up exactly where it left off when it comes back. Kill it mid-run and it keeps its place. That was the first thing built and the hardest thing tested.

## What it runs on

The agents run on Omega. The Blacksmith is Tirion. The gate is SonarQube. The models come from NVIDIA. Node and Docker do the rest.

## Running it

Setup steps land here once the build settles. You will need your model's API key in a local .env file, Docker for the sandbox, and a repository for the Watch to guard.

---

And now my watch begins. Built for WeMakeDevs Night Shift.
