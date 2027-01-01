# Change Log

## 0.20270101.0

_2027-01-01 · +18640 −3921_

### Reading by Keyboard

You can now read everything without a mouse. You don’t need to learn the keys: when you use a keyboard, the app shows the next keys near the focus. <kbd>?</kbd> shows all of them.

To move around the app:

- Command palette by <kbd>Ctrl</kbd> + <kbd>K</kbd> (<kbd>⌘</kbd> + <kbd>K</kbd> on Mac) or the button at the bottom of the menu. Type a few letters to open any feed, category, or settings, or to run an action, like checking for new posts.
- <kbd>↓</kbd> goes to the first post of the opened feed, then <kbd>↑</kbd> and <kbd>↓</kbd> move between posts. <kbd>←</kbd> and <kbd>→</kbd> move between the menu, posts, and the opened post.
- <kbd>Alt</kbd> + <kbd>U</kbd> opens Useful, <kbd>Alt</kbd> + <kbd>N</kbd> opens Fun, <kbd>Alt</kbd> + <kbd>M</kbd> opens feeds and settings.
- <kbd>Alt</kbd> + <kbd>↑</kbd> and <kbd>Alt</kbd> + <kbd>↓</kbd> open the previous and next feed.

To read posts:

- <kbd>Enter</kbd> opens the post in focus, <kbd>P</kbd> opens its first photo or video, <kbd>O</kbd> opens the site.
- <kbd>=</kbd> likes the post, <kbd>-</kbd> dislikes, <kbd>R</kbd> marks as read, <kbd>L</kbd> saves to read later, <kbd>S</kbd> shares.
- Video autoplay follows the focus: the video starts when you move to its post and stops when you leave it.
- <kbd>Alt</kbd> + <kbd>Enter</kbd> marks the page as read and opens the next one.

To manage feeds:

- <kbd>Alt</kbd> + <kbd>F</kbd> opens details of the current feed, where you can unfollow it.
- <kbd>Alt</kbd> + <kbd>C</kbd> opens settings of the current feed or category, <kbd>Alt</kbd> + <kbd>I</kbd> opens stats of the feed.
- <kbd>-</kbd> and <kbd>=</kbd> hide and show feeds of the category in the menu. <kbd>E</kbd> edits the category on the Categories page.

Keys work the same way on all keyboard layouts. When you know them, you can hide the hints in Interface settings.

Screen readers tell the name of the opened feed or category, whether the post was liked, read, or saved, and keys of the post.

### Telegram Stories

Stories of your Telegram channels are now in Fun, next to other posts. They disappear after 48 hours, if the channel didn’t save them to its profile.

To hide stories, add a filter `is:story` with the delete action to one channel or to all feeds.

### Russian Translation

Slow Reader now supports different languages, and Russian is the first one. We translated the app, its Android and iOS versions, the browser extension, the website, docs, and release notes starting from this one. The demo in Russian has its own feeds.

The app and the website take the language from your browser or system. You can change it in Interface settings of the app or in the language menu of the website.

### New Menu for Phones and Tablets

The menu now floats above posts in Android style and has bigger buttons. Popups have the same panel.

If you want more space for posts, disable Floating menu in Interface settings: menu and popup buttons will be in a thin panel at the bottom of the screen.

On tablets, the menu and feed list moved to the left, and popup buttons moved to the bottom, closer to the thumb.

### Android Scroll Effect

Lists, posts, menu, and popups stretch at the end, like in other Android apps.

### Next Feed on Phones and Tablets

“Mark read” on the last page now opens the next unread feed, like on desktop, instead of the menu. The menu opens only when everything is read.

### Better Pull to Refresh

Pull to refresh works like in other Android apps: the icon moves further with your finger and stays for a moment after release. The Android app also gives a small vibration when you can let go.

### New Photo Switching Animation

On swipe, album photos are now in a stack instead of a row.

Arrow keys switch photos instantly.

### Fixes

- Fixed wrong syntax error and missing feed mark, when the site blocks feed readers by bot protection.
- Fixed Copy errors, which missed real errors and listed harmless browser warnings.
- Fixed error page being hidden under the opened popup on phones.
- Fixed link to the Firefox extension, which opened the Russian page for everyone.
- Fixed import of the backup, which did not restore Cursor effects, Animations, and Haptics settings.
- Fixed empty space on the side without a camera on Android phones in landscape.
- Fixed lost scroll position in the feed or post, when you open another popup from it and return back.

## 0.20261224.0

_2026-12-24 · +3483 −757_

### Shorter feed pages

Feed shows 15 posts per page instead of 20 to open pages faster and to make it easier to stop.

### Copy post link by long press

Hold the share button on the post card or in the post popup to copy the link to the post.

### Security & Privacy

- Updated `@logux/server` to 0.17.5 to fix [GHSA-3mw2-vc8w-vr93](https://github.com/logux/server/security/advisories/GHSA-3mw2-vc8w-vr93) and [GHSA-w34c-9h6g-gfqh](https://github.com/logux/server/security/advisories/GHSA-w34c-9h6g-gfqh).
- Removed ESLint and about 100 nested dependencies from our development tools to reduce the risk of supply chain attacks.

### Fixes

- Fixed post dislike swipe animation.
- Fixed adding to Read later from the clipboard when there is a text around the link.
- Fixed rare error in the middle of Telegram video.
- Fixed video autoplay sometimes not starting the next video after scroll.

## 0.20261223.0

_2026-12-23 · +2331 −674_

### Closed sign-up for self-hosted servers

Set `DISABLE_SIGN_UP=1` after creating your account, and nobody else will be able to create an account on your server. New visitors will see only the sign-in form.

### Full screen in image viewer

Press F in the image and video viewer to open it in full screen. F or Esc returns to the window.

### Security & Privacy

- Updated `@logux/server` to 0.17.3 to fix GHSA-cv63-v27j-fjm7.

### Fixes

- Fixed too small text on home page and page for RSS users on phones.

## 0.20261221.0

_2026-12-21 · +4168 −1151_

### Read button on post card

Post card in the feed reader has a button to mark the post as read or unread without opening it.

### Dislike marks post as read

Disliking a post by the button or a swipe on its card, or in the post popup, marks the post as read. Removing the dislike returns the post to unread, if the dislike was what made it read.

### Hotkeys to switch feeds

Alt+J or Alt+↓ opens the next item of the menu, Alt+K or Alt+↑ the previous one. On Mac, use ⌥ instead of Alt.

### Page for RSS Users

New [slowreader.app/rss](https://slowreader.app/rss) page explains Slow Reader to people who already use an RSS reader: what cloud readers know about you, how we protect the app, and how to run your own server. Docs and release pages got the footer with links from the home page.

### Telegram links in the app

Posts settings have a switch to open `t.me` links in the Telegram app on this device instead of the browser.

### Fixes

- Fixed photo gallery changing its layout on every open of a post without image sizes, like posts from RSS.
- Fixed Start demo button jumping on the home page when a phone browser hides or shows its address bar.
- Fixed first links of home page footer being unreachable on small screens.
- Fixed missing Markdown version of home page, docs, and releases: add `.md` to the URL or request the page with `Accept: text/markdown`.
- Fixed OPML export: Mastodon and Bluesky feeds now have RSS links, which other readers can open, and Telegram channels are no longer exported as broken links.
- Fixed slow feed opening: feeds with many images took longer to show, and images of already seen posts appeared with a delay.
- Fixed autoplayed video pausing on a small mouse wheel scroll.

## 0.20261219.0

_2026-12-19 · +2109 −689_

### New Home Page

The old home page of [slowreader.app](https://slowreader.app/) was a list of plans marked “Under construction”. Most of them now work, so the new page shows the real app with screenshots from a phone and a laptop.

We also added a new plan to the page: summaries of Telegram group chats in 2027.

### Security & Privacy

- Updated `glibc-2.44-locale-posix`, `glibc-2.44`, `ld-linux-2.44`, `libcrypt1-2.44` to 2.44-r35 to fix CVE-2026-136270, CVE-2026-146838.

### Fixes

- Fixed feeds sometimes appearing under the wrong category in the menu after syncing.
- Fixed video opening zoomed in on mobile.
- Fixed post moved to Read later staying unread in Telegram.
- Fixed a repost from a Slow feed going to Fast when the same refresh also got the original post from a Fast feed.
- Fixed vertical videos being taller than the screen.
- Fixed autoplayed video pausing on a small scroll.

## 0.20261217.0

_2026-12-17 · +1330 −465_

### Sign-in reminders

Menu marks Accounts when Bluesky sign-in expired or Telegram is not signed in on this device. A Telegram feed without sign-in on this device says why images and video do not load. On app start and after Slow Reader sign-in, the app opens Telegram sign-in with the reason, instead of the account popup.

### Better Video Autoplay

Videos start faster: the app loads the first seconds of videos near the screen in advance. It works only with video autoplay and without Save Data mode.

Autoplay waits until the whole video is on the screen. In an album, videos start by themselves only on a phone and only if every video takes at least half of the album.

A video waiting for a tap starts on a tap anywhere on it.

### Security & Privacy

- Stopped accepting the old Ed25519 key for new releases and server access, because NSA considers Ed25519 weakened.

### Fixes

- Fixed Bluesky “Sign in expired” with two devices: the app now always syncs with the cloud before checking for new posts.
- Fixed “Sign in expired” on a device where you just signed in again to Bluesky, after an old device marked the sign in as expired.
- Fixed Mark read showing the old read posts instead of new posts, which came to the same feed during the reading.
- Fixed Telegram videos stopping for a few seconds right after the start.

## 0.20261214.2

_2026-12-15 · +22 −11_

### Fixes

- Fixed release signing by RSA-4096 key, which fell back to Ed25519 because GitHub cut the long signature.

## 0.20261214.1

_2026-12-14 · +4 −2_

### Fixes

- Fixed release signing by the old Ed25519 key instead of RSA-4096 key, because NSA considers Ed25519 weakened.

## 0.20261214.0

_2026-12-14 · +632 −313_

### Theme warmth setting

Choose warm or neutral colors for all pages in Coach settings. Auto keeps warmth for Useful, so Fun is easier to leave.

### Security & Privacy

- Moved verifier result signatures to P-384 key, because NSA considers P-256 weakened.
- Moved release signing and server access to RSA-4096 key inside YubiKey PIV, because NSA considers Ed25519 weakened.
- Our deploy and admin scripts now check slowreader.app server by its RSA host key instead of Ed25519, because NSA considers Ed25519 weakened.

### Fixes

- Fixed losing generated password after clicking “Email password to myself” without a mail app.
- Added loader to Follow button while your account subscribes on the service.
- Fixed post disappearing from the feed after adding it to Read later.
- Fixed self-hosted server start after 0.20261212.0: the server converts its pglite database from PostgreSQL 18 to 19 on the first start, which can need more than 1 GB of memory, and keeps old files in `pg18-backup` inside the database folder.

## 0.20261212.0

_2026-12-12 · +11070 −2279_

### All Feeds

New **All feeds** page in the Feeds menu. Type a part of a feed’s title, URL, or `@handle` to find it fast.

**Sort & Filter** helps to clean up your feeds: find noisy or silent ones by category, source, account, how many posts you liked, opened, disliked or saw for the last 90 days, and when the feed posted last. The **Show feeds** button of a category or an account opens this page with only their feeds.

### Coach Feed

Once a month Slow Reader tells you which feeds need your decision: broken or silent feeds, and feeds to unfollow, move, or filter. The message comes to the new **Slow Reader Coach** feed in Useful, and you act right in it with **Unfollow**, **Keep**, **Move**, or **Add filter**.

Turn off each kind of message in the feed’s popup.

### Touch Gestures

Swipe a post card to the right to like the post or to the left to dislike it. The same swipe again takes the reaction back.

Pull the feed or the feeds menu down to check for new posts.

### Suggestions

New **Suggestions** page in the Feeds menu. It looks at how often you like, open, or dislike posts of every feed for the last 90 days and how much time you read, and suggests to unfollow a feed, add a filter to it, or move it between Useful and Fun.

Open a feed from the list to follow the suggestion, or press **Keep as is** to hide the feed from suggestions for 6 months.

### Closed Categories in Useful Menu

Closed category in Useful menu shows how many unread posts it has. After reading a feed, Slow Reader opens the next closed category as a whole instead of a feed inside it.

### Filter Order

We added arrows to the filter window to move the filter up or down. The first filter that matches a post decides what happens to it, so the order chooses which filter wins.

### Setting for latest posts of new feeds

New “Add latest posts of new feeds” switch in Posts settings. Turn it off to see only new posts of web feeds and Telegram channels after following them.

### OPML import without old posts

Feeds imported from OPML file start empty and show only new posts, instead of the last 10 posts of every feed.

### Read Later from the Feed

Press the bookmark button on a post card to move the post to Read later. The card turns into a “Moved to Read later” mark with Undo, so you see where the post was and can take it back.

Saving and unsaving a post now use one Read later switch in the post window, so the same action looks the same everywhere.

### Reset Feed Stats

We added a button to the feed statistics window to reset the feed’s statistics, likes, and dislikes and start counting from zero.

### System Text Size

Slow Reader and the website follow the text size from your phone or OS settings in browsers that support it, instead of zooming the whole page.

### Security & Privacy

- Sign-out deletes the local database before the sign-in page and tells when another tab blocked it.
- Updated `nginx-mainline` to 1.31.11-r0 to fix CVE-2026-137663, CVE-2026-141128, CVE-2026-141132, CVE-2026-141133, CVE-2026-141135, CVE-2026-141138.
- Updated Node.js to 26.15.0 to fix CVE-2026-123873, CVE-2026-143884, CVE-2026-143936, CVE-2026-143937, CVE-2026-143938, CVE-2026-143940, CVE-2026-143941, CVE-2026-143942, CVE-2026-143943, CVE-2026-143946, CVE-2026-143947, CVE-2026-143948, CVE-2026-143949, CVE-2026-144275, CVE-2026-144276, CVE-2026-144277, CVE-2026-144283.

### Fixes

- Fixed photo viewer freezing for a second after a touchpad swipe past the first or last photo in Firefox.
- Faster daily loading of your follows from Telegram and Mastodon.
- Fixed broken images and links in full text of posts in Chrome.
- Fast opening of a feed, page, or popup and fast button actions like marking posts as read no longer flash the loader.
- Fixed refresh error when Mastodon account follows authors from Pixelfed, Lemmy, and other non-Mastodon servers.
- Categories page on phones no longer shows reading time of categories and stats of feeds, the Stats button and feed popup still show them.
- Fixed two devices loading the same new posts after the phone app was in background during a refresh.
- Fixed broken images, podcast covers, and videos from feeds with relative media URLs.
- Fixed Telegram round video sometimes playing with sound before the click.
- Fixed broken Telegram GIF in the viewer and post after it played in the feed.
- Telegram video is downloaded ahead of the player and before media for offline reading, so it stops less often during playback.
- Fixed loader position and extra empty space in the viewer while a photo loads.
- Fixed swiping a video in the photo viewer with a mouse.
- Fixed closing photo viewer by tap on video on Android.
- Fixed accidental zoom staying in the installed app after returning to it.

## 0.20261203.0

_2026-12-03 · +15249 −3270_

### Post Date Link

Date in post card opens the post on its website in a new tab.

### Reading Time by Category

Reading time by category moved from the Coach page to its own popup. Open it by the Reading time by category button on the Coach page or by the new Stats button on the Categories page.

### Copy Errors

If the app hit errors, About page shows `Copy errors` button. It copies the last errors with debug details, so you can send them to developers from a phone, which has no browser console.

### Simpler Feed Popup

Feed popup now shows only follow settings and recent posts. Click on statistics in the feed header or in the feed popup to see liked, opened, and disliked posts of the feed. Feed name, account, view, and full posts download moved to the Settings button next to the feed name in the feed header and in the feed popup.

### Filters

Filters delete posts or move them between Fun and Useful. Add them in feed settings or for all feeds in **Settings → Filters**. Feed filters are asked first, so a feed can keep posts which a filter for all feeds deletes.

Before saving, the popup shows what the filter does with your liked, disliked, and opened posts, and how many unread posts it will delete or move. A new filter applies to saved unread posts too.

Old filters from backups use another syntax and do nothing. Rewrite them in the new one.

### Forgot Password Page

Sign in form has `Forgot password?` link. The page explains why we can’t restore a password, what to search in your mail to find the email with it, and how to start again with a new account.

### Image viewer

Tap any photo, image or video of a post to see it over the whole screen: zoom photos, watch videos with sound, swipe or drag by mouse to other photos and videos of the post, share or download them. Tap the counter to see all of them as small previews. Swipe or drag by mouse up or down, Back or Esc closes it.

Videos in the feed play silently without player buttons, so they look clean even in a small collage. In the opened post, videos wait for your tap and keep player buttons.

### Add to Read later by link

Open `/later?add=URL` to save a page to Read later, for example from a bookmarklet or another app.

Link to a Bluesky or Mastodon post saves its whole thread.

### Mark as read setting

Fun posts are now marked as read on open, like Useful posts. To keep posts unread on open, set **Mark as read on** to **None** in Posts settings.

### Media collage

Posts with several photos or videos show them as a compact collage in the feed list, like Telegram albums. Tap a photo to see it in full size.

### Migration progress

The local database update after the app’s update shows a progress bar, so you can see how long to wait.

### Read Feeds and Categories

Posts settings have `Show read feeds and categories` switch. It keeps all Useful feeds and Fun categories in the menu, not only ones with unread posts, so you can go back to a feed you already read.

### Security & Privacy

- Updated `glibc-2.44-locale-posix`, `glibc-2.44`, `ld-linux-2.44`, `libcrypt1-2.44` to 2.44-r31 to fix CVE-2026-124024.
- Updated `openssl-4.0-libcrypto`, `openssl-4.0-libssl` to 4.0.4-r0 to fix CVE-2026-107493, CVE-2026-107494, CVE-2026-107496, CVE-2026-121481, CVE-2026-121482, CVE-2026-124709, CVE-2026-35190, CVE-2026-84786, CVE-2026-88822, CVE-2026-88823, CVE-2026-95690, CVE-2026-95691, CVE-2026-95692.

### Fixes

- Categories page has button to create a new empty category.
- Add page now mentions Telegram and links to accounts and RSS import.
- Balance smile near Useful and Fun menu is now hidden by default, you can enable it on Coach page.
- Post card in the feed shows the full post’s photos right after you download it, without reopening the feed.
- Post card now shows … when long text is cut right at the end of a paragraph.
- Categories page shows feed URL or account handle under the feed name.
- Categories page uses smaller category names to fit more on the screen.
- Added Copy button to the paper with user ID and password after sign up or password change.
- Feed popup of a feed with long posts opens faster.
- Feed header and Categories page now show liked or opened posts and disliked posts in percents of seen posts.
- Like and dislike buttons on posts of followed feed in feed popup and in post opened by link.
- Downloading the full post from the site no longer shows the same photo twice.
- Photos of a downloaded full article and the feed’s photo on the post card are now saved for offline reading.
- Fun menu used to list all categories, even already read ones; now it shows only categories with unread posts, and the `Show read feeds and categories` switch brings back the full list.
- Hashtags in Telegram, Mastodon, and Bluesky posts are grey to not distract from the text.
- Post popup in Read later shows loader on Delete until the post is deleted.
- Fixed loss of changes, made while another tab was open, on devices signed in later.
- Sign in page no longer shows “The app crashed” right after opening when the browser can’t use passkeys on this domain.
- Screen readers now say when a link or button opens a popup.
- Back button no longer opens a popup again after you closed it.
- Link preview in opened post takes the full width.
- Private windows and blocked cookies explain right on opening that feeds can not be saved there, instead of a crash after a long loading.
- Podcast episode covers and RSS post pictures given only as a thumbnail are shown with the post.
- RSS posts from blogs like WordPress and Squarespace show the whole post from the feed, not only its summary.
- Self-hosted servers no longer suggest the browser extension, which works only on `slowreader.app`.
- Sped up the upload of local data after sign up.
- App with cloud sync opens faster, because it no longer reads all saved changes on every start.
- Fixed slow sync after another device changed many posts.
- Fixed Telegram action links, like direct messages or boost, opening in Slow Reader instead of Telegram.
- Post popup of Telegram post with several photos shows all of them.
- New Telegram posts keep coming at once after you switch to another tab, instead of waiting for the next refresh.
- Public Telegram channels show `@channel` handle instead of `t.me` address.
- After sign in on a new device, the app opens your Telegram account to sign in to it on this device too.
- Photos in feed posts are saved for offline reading in the biggest size the site offers, not the smallest one.

## 0.20261126.0

_2026-11-26 · +15391 −1859_

### Category Popup and Feed View

Title in the header of opened feed or category opens its popup. Category got own popup to rename or delete it, or to show its feeds on Categories page.

Switch between post titles and post cards moved from the header to these popups as “Feed view”. Feed or category now has one view for both Fun and Useful. The previous choice is reset to cards.

### Full Posts From the Site

Web feed with only a part of the post can download the full text from the post’s page. Turn on “Download full posts” in the feed popup for unread and new posts.

Slow Reader follows the site’s `robots.txt`: it does not turn on for a site, which asks robots not to download its pages, and turns off, if the site starts to ask it later.

To download only one post, use “Download full post” in the post popup.

### Experiments

About page has an Experiments list with feature previews and debug data collectors, which you turn on or off for this device only. “Send error counts” switch moved there from the Cloud page.

### Media Loading Reworked

Telegram photos and videos load in seconds instead of minutes. For this, Telegram shows you online while the app is on the screen. Premium accounts download more files at once.

When you scroll a feed, images load from the place you look at. Telegram, Bluesky, and Mastodon photos show a smaller copy until the full one is saved for offline. When you open the post, its image is not downloaded again. A failed image is tried once more.

After refresh, saving for offline takes images first and videos after them. It skips posts you read during the download, Telegram media you already saw on the page, and files bigger than 100 MB. Instead of failing with “Too many requests”, it waits.

### Sync Status on Phones

Phones and tablets show sync status in the top corner of the Useful and Fun feeds list and of the menu.

### Files in Posts

Music, voice messages, and documents from Telegram channels are shown by name and size with a link to the post in Telegram instead of “Unsupported”. Files attached to posts of RSS, Atom, and JSON Feed are shown as links too.

### Likes and Feed Statistics

Posts of your feeds have like and dislike buttons in the feed reader and in the post popup.

Feed popup, feeds list, and the page of a feed show how many posts of the feed you saw during the last 90 days and how many of them you liked, opened, or disliked, compared with your most read feed. Feed popup also lists all liked and disliked posts of the feed and posts you opened during the last 90 days.

Likes and statistics are synced between your devices with the same encryption as other data and are saved to the backup file.

### Read Later

Keep a post or any article from the web for the time you can read it carefully. Read later sits at the top of Useful.

The post stays there until you delete it, even after you open it, so you can return to a long read many times. A post from a feed can go back to its feed if you change your mind.

Add a link to any page, and you read its article like other posts, without the site’s menus and ads around it. In Chrome-based browsers “Paste” adds a copied link in one tap.

### Reading History

Manage feeds → Reading history shows posts you read in the last day. To get a post back, open it and switch on “Mark post as unread”. “Clear history” deletes all read posts at once.

Read posts are now deleted a day after reading. Their images and videos are still deleted when you leave the feed.

### Reading Time by Category

Coach page shows the average reading time per day for each category during the last 7 days. For this, the app now keeps reading sessions with their categories for 7 days instead of 24 hours.

Time on a page opened by a link from a post is counted as reading, if you return to the app in less than 5 minutes. Reading sessions from 3 seconds are counted too.

### Telegram Posts Without Waiting

While the app is on the screen, it stays connected to Telegram, and a new post of your channel appears in seconds instead of waiting for the next refresh. It works only when auto-refresh is allowed right now. With auto-refresh off, on a network you excluded from it, or during the night lock the post comes with the next refresh.

### Telegram Stickers

Stickers and posts of one emoji from Telegram channels are shown instead of “Unsupported”. Animated stickers are shown as a static picture.

### Update Follows Button

Account popup got “Update follows” button. It loads the list of authors or channels, which the account follows on Mastodon, Bluesky, or Telegram, right now instead of waiting for the daily check. Use it after following somebody or moving a Telegram channel out of the Archive.

### Security & Privacy

- Updated `nginx-mainline` to 1.31.10-r1 to fix CVE-2026-132779.

### Fixes

- Fixed empty feeds for up to 15 minutes after adding Mastodon, Bluesky, or Telegram account.
- Fixed app updates in a browser tab, which is open all day, like a pinned tab: the hidden tab now checks for a new version every 15 minutes and reloads itself.
- Buttons hide the icon on a narrow screen to keep the text in one line.
- Post preview in the feed is no longer cut in the middle of a code block.
- Fixed working feeds shown as errors on Dead feeds page.
- Fixed posts of a feed deleted during refresh staying in the app and failing image downloads.
- Fixed “This User ID is already taken” error on creating a cloud account after the demo.
- Fixed useless page scroll while posts are loading.
- Long post summary in the feed is now cut too, and summary of a longer post ends with “…”.
- Fixed on-screen keyboard hiding forms on phones: page content now moves above the keyboard.
- “Mark as read” on the last page opens the next unread feed of the current category instead of the first feed in the menu, and moves to the next category only after the current one is read.
- Fixed keyboard access to the buttons in the post popup header.
- Posts older than yesterday show the date instead of “12 days ago”.
- Post popup has no big “Open post link” button for Mastodon, Bluesky, and Telegram, where the whole post is already shown; the link stays in the popup header.
- Link preview in posts now has a pressed state.
- Reading statistics does not count the time when the device was asleep with Useful or Fun on the screen.
- Fixed Home indicator covering the bottom menu in the app installed on iPhone and iPad.
- Self-repost from account’s timeline now shows the author’s avatar.
- Useful posts have the same big “Mark read” button as Fun posts.
- Spoilers now have the same color as the thread part marker.
- Forwards from Telegram channels blocked in your country no longer try to load the channel’s avatar.
- Saved Telegram images are named by the post date in Firefox instead of “No name”.
- Fixed Telegram channels missing in the app after joining them or moving them out of the Archive.
- Video menu no longer shows Download for Telegram videos, because it could not work.
- Post preview in the feed no longer shows only the title and `…` when the first paragraph is long.
- Disabled browser’s Translate popup, which appeared over the app on posts in another language.
- Reading statistics counts Useful time only when posts are on the screen, not on the menu or the empty page after all posts were read.

## 0.20261119.1

_2026-11-20 · +12 −1_

### Fixes

- Fixed “This User ID is already taken” error on creating a cloud account after the demo.

## 0.20261119.0

_2026-11-19 · +7181 −1346_

### Categories page

_By category_ page is now _Categories_. It shows only the list of categories with the number of feeds in each, and a click on a category opens its feeds.

### Copy post URL

Browsers without the share menu show a button to copy the post’s URL instead of the Share button.

### Dead feeds

New _Dead feeds_ page in the feeds menu lists feeds, which were deleted from their sites, and feeds without posts for 1 or 2 years, so you can clean up your subscriptions. The refresh popup suggests opening it when many feeds became dead since your last visit.

### Reading colors in feed lists

Feeds in _Categories_ and _Dead feeds_ lists show their reading by color: Useful feeds are yellow, Fun feeds are neutral.

### Back button on mobile

On phones and tablets, the navbar shows the Back button instead of Refresh in feed’s posts and on settings pages.

### Refresh every 15 minutes

Auto-refresh now checks feeds for new posts every 15 minutes while the app is open, even in the background, so you will see new posts when you come back. It follows the same Network setting as auto-refresh on start and is skipped in Save Data mode.

### Stop video loading

Telegram video shows a stop button while it is loading. Video, which was loaded after scrolling, does not play out of the screen.

### Category feed in Useful

Click on a category in the Useful menu opens all its posts as one feed. The arrow near the category name hides and shows its feeds.

### Video autoplay

Video starts without sound when you scroll to it. Nothing covers it: buttons appear when you move the mouse over the video, and a tap pauses it. If a few videos are on the screen, only the upper one plays, and the next one starts when it ends. Any video, started by you too, stops when you scroll it away or start another one. In Posts settings you can allow it only on Wi-Fi or turn it off. Save Data mode turns it off too.

### Telegram video streaming

Telegram video starts right after the click instead of waiting for the whole file, and only the watched part is downloaded. Autoplay works for big videos too.

### Security & Privacy

- CI checks nginx and system libraries of the image for vulnerabilities every day, and SBOM lists them and the health check tool.
- Updated nginx to 1.31.9 to fix CVE-2026-113425, CVE-2026-118899, CVE-2026-120967, CVE-2026-120993, CVE-2026-121810, CVE-2026-123007, CVE-2026-123633, CVE-2026-123634, CVE-2026-123640, CVE-2026-125283.
- System libraries for Node.js in the image are updated together with base images.

### Fixes

- Feed preview shows last post date instead of posts frequency for feeds without posts for 6 months, warns about feeds without posts for a year, and marks it red after 2 years.
- Showed feed type for every result in Add feed.
- Bluesky account no longer asks to sign in again after the daily check of your follows.
- Fixed “Delete local data” on the error page: it now also downloads the app files again, in case they were the reason of the error.
- Fixed “Download new posts” button not reacting to the click for a few seconds.
- Renamed feed popup buttons to “Follow” and “Unfollow”.
- Thread marker like `1/3` is shown right after the post text, and `…` of the cut post looks the same as the marker.
- Fixed the app crash on every start after the app was closed during an update.
- Fixed error text in refresh for feeds, whose domain does not exist anymore.
- Explained on Network settings why mobile app uses only proxy.
- Fixed empty error for Telegram channels in refresh after the app release: now it asks to update the app.
- Link preview card of a Telegram, Bluesky, or Mastodon post now opens it in the app, like a link from the text.
- Fixed broken feed type field on narrow screens with bigger font.
- Fixed “You read all” message staying after refresh downloaded new posts.
- Fixed loader disappearing before the feed is closed after “Mark as read”.
- Fixed refresh stopping without new posts, freezing, or showing another device’s refresh forever after the connection to the cloud was lost, like on return to the app on a phone.
- Fixed auto-refresh on app start being skipped or freezing at “Asking other devices to wait…”.
- Fixed media saving progress appearing in the refresh popup only after the posts check.
- Fixed “Check for new posts” button opening a popup instead of just checking for new posts.
- Refresh popup shows what the app is waiting for before checking feeds instead of 0/0.
- Reposts show the original author’s avatar instead of the reposter’s one and do not repeat the reposter’s name.
- Fixed empty posts list in the popup of a saved feed: Telegram channel is found after its username change, and a broken feed shows the error.
- Opened spoiler keeps its background, hides again by click, and is opened from the start with “Open content warnings” setting.
- Fixed sync status hiding the last feed in a long menu.
- Media of posts, refreshed on another device, is now saved for offline too.
- Fixed loading order of Telegram images: images on the screen are loaded first, and images of a closed page do not delay the next one.
- Fixed `Chat not found` error on refresh after leaving Telegram channel in Telegram app.
- Fixed paid Telegram posts shown as unsupported: now they have a link to open them in the app.
- Fixed slow Telegram feed popup and images during the refresh.
- Fixed “Request aborted” errors in refresh, when Telegram answers longer than a minute.
- Telegram round videos are shown as circles, like in Telegram.
- Text size setting maximum is now 150% on desktop too.
- Render Useful feeds as feed of posts instead of list of title since list can confuse new user
- Fixed blurred preview under the play button of Telegram video.
- Fixed missing buttons to add feeds on the welcome page after removing the demo.
- Fixed missing hint on how to reset the app on the welcome page.
- Fixed adding WordPress authors by fediverse handle as Mastodon feed.

## 0.20261114.0

_2026-11-14 · +21186 −3235_

### Accounts Useful by default

Now you can choose account to mark its authors as Useful by default and render them as separated feeds in Useful menu.

Every Mastodon hashtag you follow will be rendered as feed too in menu.

Also Feeds by Category now will contain accounts's feeds for both Useful and Fun accounts.

### Moved Feeds

Feed keeps its posts and settings when the author moves it:

- Bluesky: new handle.
- Mastodon: move to another server.
- RSS, Atom, and JSON Feed: permanent redirect to the new URL for 3 days.

### Blurred Media Preview

Mastodon & Telegram images and videos show a blurred preview while they load, and behind the load button in Save Data mode. The preview anyway comes with the post, so it needs no extra request.

### Metrics

Self-hosters can read usage metrics in Prometheus format by `GET /metrics` with `ANALYTICS_TOKEN`. It replaces `GET /analytics`, and `ANALYTICS_IPS` was removed. Old daily statistics are removed from the database.

### Multi-Tab Support

The app now works in several browser tabs at once in every browser, including Safari, which showed the “No multi-tab” error before. Tabs share one database, so they no longer crash or show “database is locked” errors.

### Posts settings

New Posts page in settings with content warnings, sensitive media, and a new option to keep trackers in RSS and Atom posts.

### One Device Checks for New Posts

Only one device or tab checks for new posts at a time. Others show that another device is checking.

### Save Data mode

In this mode, images load only when you click them. Feeds don't refresh on start, media isn't saved for offline, feed icons don't update, and the app doesn't check for updates on start: use Check updates on the About page.

New Save Data setting on the Network page. It follows the system setting by default, or you can turn it on only for cellular networks.

### Feed view for social feeds

Telegram, Mastodon, and Bluesky feeds in Useful now open in feed view by default, since their posts have no titles for the list. You can still switch a feed back to the list. Opening a post from feed view in Useful marks it as read, like in the list.

### Telegram Channels

Add your Telegram account on the Accounts page to read its channels here:

- Every channel you follow becomes a feed. Subscribing to a `t.me` link joins the channel, deleting the feed leaves it.
- Posts keep formatting, photos, videos, polls, forwards, replies, and link previews.
- Posts with rich formatting keep headings, lists, quotes, tables, and photos between paragraphs.
- Hidden text (spoiler) stays covered until you click it.
- Read posts are synced with Telegram both ways.
- You sign in on every device, since the sign-in key never leaves the device. Refresh shows an error on a device without the sign-in.
- On a computer you sign in by scanning a QR code in Telegram’s app, without a phone number and a code.
- Posts of channels, which forbid copying, can’t be copied, saved, or exported.
- Sponsored messages are shown under a channel, as Telegram requires.
- Add page asks to add the account, if you open a `t.me` link without it.
- Welcome page has buttons to add Bluesky, Telegram, or Mastodon account right away.
- Link to a user, bot, or group tells that only channels are supported, and offers to open it in the browser.

Self-hosters need their own app ID in `TELEGRAM_API_ID` and `TELEGRAM_API_HASH`.

### Reading Time

App now tracks locally how much time you spent in Useful and Fun during the last 24 hours and render this data for user on Coach page.

A small slider under Useful/Fun switcher shows the balance between them. You can hide it on Coach page.

The “Enough scrolling” button in Fun is shown only if you spent less than 75% of your reading time in Useful during the last 24 hours. It is also hidden if you read Useful for more than 5 minutes during the last 10 minutes.

You can disable reading time tracking on all your devices on Coach page.

Coach page explains how each feature helps you.

The “Enough scrolling” button in Fun can be disabled on Coach page.

### Security & Privacy

- Link to the app itself in post’s text can’t open app’s popups with post’s own data.
- Benchmark mode starts only on local and staging servers, so a link can’t replace user’s account with the test one.
- Production server deploys only images, which our verifier checked.
- DNS records of `slowreader.app` are signed by DNSSEC.
- Production server reboots at night after a security update, since Livepatch doesn’t fix every kernel vulnerability.
- CI checks Node.js for security releases by our own script instead of a third-party npm package with many nested dependencies.
- Telegram’s library is our own build from pinned sources and runs in a separate worker, which can connect only to our domain and Telegram’s servers.
- Updated Node.js to 26.13.1 to fix CVE-2026-123828, CVE-2026-123829, CVE-2026-123862, CVE-2026-123863, CVE-2026-123864, CVE-2026-123865, CVE-2026-123866, CVE-2026-123867, CVE-2026-123868, CVE-2026-123871, CVE-2026-123872, CVE-2026-123873, CVE-2026-123874, CVE-2026-123875, CVE-2026-123877, CVE-2026-126051.

### Fixes

- Fixed deleted account staying in the list for seconds without any loader while its posts are deleted.
- New feed, which you follow by an account, now uses the account’s category and Useful or Fun type instead of General and Useful.
- Accounts page shows handle and service name instead of display name.
- Fixed Add page crash on a feed address, which redirects to another one.
- Fixed missing profile handle of Mastodon and Bluesky authors in account’s timeline, reposts, and quotes, and for authors from any Mastodon server.
- Fixed loader jump inside a pressed button.
- Feeds from OPML import and the demo get their icons right away.
- Fixed feed/list switch in General category.
- Fixed server restarting every 10 minutes and dropping connections.
- Fixed menu scroll position on mobile after returning from a feed.
- Show “Migrating local database” instead of “Loading local data” after the app update.
- Fixed scroll jump on clicking More posts in feed popup.
- Night lock unlocks as soon as you type the right answer, without pressing Enter.
- Fixed error in Pleroma and Akkoma feeds with reposts, where the server hides the author.
- Fixed opening replies, quotes, and links to Pleroma and Akkoma posts inside the app.
- Fixed feed added without posts after closing the feed popup before subscribing finished.
- Fixed tapping a handle in a post in the installed app on Android opening the browser together with the feed.
- Fixed slow switch between feed and list views, especially in Firefox.
- Fixed already read posts appearing again in feeds.
- Fixed feeds being checked twice, when refresh was stopped and started again.
- Fixed too frequent refresh: the app refreshes feeds on return only after 30 minutes away, not 5.
- Fixed too sharp corners of slider line in Chrome.
- Fixed endless loading on the app update button.
- Fixed content warning button jumping to the next line with bigger text size.

## 0.20261105.0

_2026-11-05 · +1430 −432_

### Auto-Refresh

Network settings has an option to refresh feeds on app start and on return to the app after 5 minutes.

### Feed Posts Frequency

Feed popup shows how often the feed posts and warns about too frequent feeds. Refresh loads frequent feeds first.

### Metrics

Self-hosters can read usage metrics in Prometheus format by `GET /metrics` with `ANALYTICS_TOKEN`. It replaces `GET /analytics`, and `ANALYTICS_IPS` was removed. Old daily statistics are removed from the database.

### Fixes

- Improved contrast of red text in dark theme.
- Fixed feed support with future dates, like in events feeds.
- Fix inline code backgrounds merging between lines in posts.
- Fix long category name overflowing the feeds by category page.
- Hide text sizes above 150% on mobile since they break UI.
- Make headings inside posts smaller than the post title.
- Fixed focus outline on select after tapping it on Android.
- Center titles on About, Import, and error pages.

## 0.20261102.1

_2026-11-02 · +35 −13_

### Security & Privacy

- Fixed sign-in being blocked for everyone after other people mistyped their password.

## 0.20261102.0

_2026-11-02 · +5997 −787_

### Anonymous Statistics

Server shows users count, DAU/MAU, browsers, passkeys, and events statistics by `GET /analytics` (self-hosters can set `ANALYTICS_TOKEN` to enable it).

Apps with a cloud account send anonymous counters of error pages to fix common problems. You can turn it off on the Cloud page. See the [list of events](https://slowreader.app/docs/experiments).

### Post date and feed URL in feed

Add post date and author's handle/URL to post cards in feed.

### Font settings

Change text size, post font, and line spacing on Interface settings page.

Fonts include Literata, Merriweather, Source Serif 4, Bitter, Inter, Atkinson Hyperlegible, Lexend, OpenDyslexic, system font, or any font installed on your device.

### Open feed’s website

Feed popup has a button to open the author’s profile or the feed’s website.

### Extension suggestion

Refresh popup suggests installing the browser extension when sites fail to load through the proxy. Network page tells Safari users there is no extension for their browser.

### Release Notes Feed

New users get Slow Reader release notes in Slow to learn about new features. Delete the feed if you don’t need it.

### Reposted and quoted thread parts

Repost or quote of a post from the middle of a thread shows its position, like `5/30`. Opening the repost shows the whole thread from the start.

### Share posts

Post popup and post cards in feed have a “Share with” button to send the post link to another app.

### Fonts for more languages

Arabic, Hebrew, Indian, Southeast Asian, African, Native American and other writing systems now use Noto Sans, even with a custom post font. The app downloads a font only when a page has text in its writing system.

### Security & Privacy

- OPML import uses HTTPS for feeds with `http://` links when the site supports it.
- Another website opened in your browser can no longer connect to Slow Reader server with your login and read or change your feeds.

### Fixes

- About page now prefills debug info in “Report an issue”.
- Fixed UX of Add Feed page by move focus to URL to save one click.
- Error pages now offer an update if a new version is out, a reload, or a “Report an issue” button with the error, browser, and app version prefilled.
- Delete feed button shows a loader while unfollowing on the service.
- Disabled buttons look faded.
- Changed Fun post life duration default options. Also settings allows any custom value.
- Long category names no longer break feed type switch and category list layout.
- Fixed refresh error “too many SQL variables” on feeds with many new posts.
- Slightly smaller text on big phones.
- Fixed monospace font not being applied to code.
- Night lock now ends at 4:00 by default.
- Show app crash page instead of “Browser can not save the data” when the database failed because of the app’s bug.
- Fixed support for Pleroma and Akkoma servers in Mastodon.
- Fixed closing popup on click on its post or item in the list.
- Fixed post from the list opening over old popups instead of replacing them.
- Hide proxy file size limit errors from refresh popup.
- Speed up post refreshing by processing images in parallel.
- Navbar refresh progress now shows posts and images downloading in different colors.
- Feed with server error is retried after all other feeds, giving server time to recover.
- Show loader on “Update app” button while the new version is starting.
- Hide “Enough scrolling” button when Useful has no unread posts.
- Pause video when you scroll it out of the screen.

## 0.20261027.1

_2026-10-27 · +4 −3_

### Fixes

- Fixed the release build broken by the changed lines counter in release notes.

## 0.20261027.0

_2026-10-27 · +6627 −1786_

### Account re-sign-in

When the sign in to a social account expires, Accounts page marks this account, and its popup has a button to sign in again. The refresh error opens this popup.

### Hint to Useful in Fast

Promote Useful when you read 2+ Fun pages.

### Website Visit Counter

Home, docs, and release notes pages count visits with own Plausible without cookies. The app still has no analytics.

### Night Fun Lock

New Coach settings page can lock Fun at night to read more slow useful content instead of scrolling before going to bed.

Solve a math task to open each Fun page or to change the lock.

### Mastodon Polls

Posts show poll options and a link to vote on your Mastodon server.

### Post language

Posts get language from Mastodon, Bluesky, RSS, Atom, and JSON Feed, so browser picks the right fonts, hyphenation, and screen reader voice.

### Pagination by Reading

Useful shows page numbers in both list and feed UIs. Fun shows back and next buttons in both UIs.

### RSS 1.0 Support

Slow Reader now can subscribe to RSS 1.0 (RDF) feeds, which are still popular on Japanese and academic websites.

### Install suggestion

Safari deletes feeds and posts after 7 days without visits. We warn about it on Welcome screen and suggest installing the app or created cloud account.

### Settings Sync

Fun posts lifetime, night lock, content warnings and sensitive media settings are now the same on all your devices.

### Security & Privacy

- Server and proxy run with Node.js permissions, so a malicious dependency can’t read other files, write files, or start processes.
- Releases now have SBOM with all packages, and release notes list CVEs fixed by dependency updates.
- Client database runs on our own small driver instead of SQLocal: 2 fewer dependencies and no code which could start workers from `data:` URLs.

### Fixes

- Added changelog section and a link with latest changes to About page.
- Added feed avatars to Add page.
- Made text a little thinner in dark theme, because light text on dark background looks bolder.
- Fixed refresh error on cloud sync when feed has the same post twice.
- Fixed Mastodon and Bluesky accounts with the browser extension.
- Fixed highlighted post in the recent posts of the feed popup.
- Fixed useless Anonymous account in feed popup for RSS, Atom, and JSON Feed, and added feed type to Feed URL label.
- Added a placeholder for avatars and images while they are loading, and an icon for images which failed to load.
- Fixed Mastodon post links to open the post on your own server, where you can reply, repost or like.
- Open `@user` links from Bluesky and Mastodon posts in the feed popup instead of a new browser tab.
- Add more docs to website: Releases and Branding.
- Fixed losing changes from a newer app version on devices, which were not updated yet.
- Fixed Update button on outdated client page reloading the same old version.
- Removed “Open post link” from quotes.
- Fixed duplicate posts after refresh on another device with cloud sync.
- Fixed Mastodon and Bluesky avatars to be round like in social networks.
- Fixed RSS posts with empty `<guid>` being skipped.
- Added fire animation on touching slow mode button on phones and tablets.
- Fixed broken images, which were not saved for offline.
- Fixed empty feed title in the feed popup after unsubscribing.
- Removed second click on blurred media after showing post with content warning.

## 0.20261022.3

_2026-10-22 · +35 −32_

### Fixes

- Fixed checking the service worker file in the browser version of the verifier.

## 0.20261022.2

_2026-10-22 · +108 −62_

### Fixes

- Fixed ARM64 Docker image build.

## 0.20261022.1

_2026-10-22 · +11 −8_

### Fixes

- Use less memory when building Docker images.

## 0.20261022.0

_2026-10-22 · +20075 −2446_

### Accounts

Sign in to Mastodon or Bluesky account on the new Accounts page in settings. Tokens stay only on your devices.

Refresh loads home timeline of the account into Fun posts of account’s category. Click on author to change its feed type, category, or name. The new Account field follows and unfollows authors on the service.

### ARM64 Image Support

Self-hosters can now build and run the Docker image on ARM64 devices, like Raspberry Pi.

### Bluesky

Add Bluesky profile by its URL, custom domain like `user.com`, or `@user.bsky.social` handle to read its posts with reposts, quotes, threads, link previews, GIFs, videos, and hidden sensitive media.

### Fast posts cleaning

Old fast posts are deleted before the refresh. Choose to keep them for 1 week, 1 month, or forever in Storage settings.

### Feed icons

Feeds now have icons, so it’s easier to find them in the menu and in the preview before subscribing.

### Feed preview cards

Feed preview before subscribing now shows posts as cards with text and images, like the feed reader.

### Mastodon

Add Mastodon profile by its URL or `@user@server` handle to read its posts with reposts, threads, quotes, link previews, custom emoji, content warnings, and hidden sensitive media.

Interface settings can open warnings and show sensitive media by default.

### Offline Media

Refresh saves images and videos of unread posts, so you can read them without network. In _Network_ settings on every device, choose posts to save media of (_All_, _Useful_, or _None_) and _Always_, _Wi-Fi_, or _Never_ for images and videos. _Storage_ settings show the size of saved media and can clear it.

### Offline start

The app starts without network. You can read downloaded posts offline.

### Update check

About page now checks for a new app version and shows `Update app` button only when an update is available. It works in a browser tab too, not only in the installed app.

### Fixes

- Android navigation bar in installed app now follows dark mode.
- Fixed importing backups from other app versions, which could break the data: now the import shows an error.
- Link to an opened post keeps working after Slow Reader deleted the read post: it loads the post from the network.
- Fixed leave page warning on opening a link in system browser from PWA.
- Better “More posts” loading UX in the feed preview.
- Fixed low contrast of links and wrong text color in popups in light theme, especially in Firefox with dark system theme.
- Fixed a feed moved to another category disappearing from the menu after an app update.
- Fixed the error page with “No Slow Reader database” on opening a link to categories, storage settings, a post, or a feed preview.
- Fixed closed popups behaviour on Add feed page.
- Fixed post truncat in the list view gluing paragraphs together and cutting text inside links.
- Better proxy processing when a client cancels the response body.
- Prevented the server process from replacing its own code in the Docker image.
- Fixed missing images in posts with summary.
- Fixed posts without a date in the feed showing a date far in the future and staying at the top of the reader.

## 0.20261013.3

_2026-10-13 · +1242 −6_

### Fixes

- Added server verification status link to About page and landing.
- Allowed status pages on other websites to check `slowreader.app` files from the browser.

## 0.20261013.2

_2026-10-13 · +119 −62_

### Fixes

- Fixed missing app icon in browser tab.
- Added link to Docker image to every GitHub Release.

## 0.20261013.1

_2026-10-13 · +206 −52_

### Fixes

- Fix release script.

## 0.20261013.0

_2026-10-13_

Initial release.
