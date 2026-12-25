# YesterYAY!

Drop in a trip's photos, type what happened, and get the ones worth posting. Leave out the ones you don't like, swap or add others, and save the rest to your camera roll as a post or a story.

Everything runs in the browser. Photos are never uploaded.

## How it picks
`picker.js` groups photos into moments, finds the best match for each thing you typed, then fills the rest with a mix of people, food, views and details. It skips blurry shots when a sharper one of the same moment exists. Anything you typed that it isn't sure about is listed at the top, so you can choose from the nine closest photos. `worker.js` runs a small image model (TinyCLIP) on the device.

## Run it
`python3 -m http.server 8123` in this folder, then open http://localhost:8123.
