# YesterYAY!

**Your whole trip in. The photos worth posting out.**

[**Try it**](https://mintymento456.github.io/yesteryay/) (made for Safari on an iPhone)

<img src="docs/screen.jpg" width="280" alt="The first screen: trip name, dates, and a box to describe what happened">

After a trip you have hundreds of photos and want to post about ten. YesterYAY! gets you from one to the other: describe the trip in your own words, add the photos, and it picks a set. Drop, swap or reorder them, then save them to your camera roll sized for a post or a story.

## What's interesting about it

- **Photos never leave your phone.** There is no server. A small image model (TinyCLIP) runs in the browser, and saved copies have their location removed.
- **You can ramble.** It pulls the moments out of messy notes ("we had this amazing pizza lunch, then...") and looks for a photo of each one.
- **It says when it isn't sure.** Moments it can't match are listed, and you choose from the closest photos.
- **Few steps to post.** Saved photos become the newest ones in your camera roll, in order.

## How it picks

1. `photos.js` reads each photo's date, sharpness and brightness.
2. `worker.js` turns photos and notes into numbers that can be compared, off the main thread.
3. `picker.js` groups photos into moments, matches your notes, then fills the rest with a mix of people, food, views and details, avoiding near-duplicates.

It is plain JavaScript with no framework and no build step.

## Limits

- Taste is hard. I compared an early version with two trips I had picked by hand. It matched 7 of 13 moments on one and 3 of 16 on the other, where random picks get 3 to 4. That is why changing the picks is so quick.
- It doesn't know who people are, so describe what you would see in the photo.
- Hundreds of photos can take a few minutes on a phone.

## Run it

`python3 -m http.server 8123` in this folder, then open http://localhost:8123.

Licenses for the model, runtime and font are in [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt).
