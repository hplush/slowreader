# Filters

A filter deletes posts or moves them to Fun or Useful. Add it in feed settings or for all feeds in **Settings → Filters**.

Filters of the feed are asked first, then filters for all feeds. Inside one list they go in the list order.

The first filter which matches decides.

## Examples

```filter
"erid" or "#ad"
```

Posts with the word “erid” or “#ad” anywhere.

```filter
is:repost and not "svelte"
```

Reposts without “svelte”.

```filter
(has:photo or has:video) and lang:es
```

Spanish posts with a photo or a video.

```filter
# Keep only frontend news
not ("svelte" or "react")
```

With the delete action, keeps only posts about Svelte or React.

## Words

```filter
"giveaway"
title:"weekly digest"
text:"giveaway"
author:"newsbot"
has:warning
```

A word anywhere, only in the title, only in the post’s own text, or from the original author of a repost. `has:warning` is a post behind a content warning.

## Reposts and Replies

```filter
is:repost
is:reply
is:quote
is:thread
```

## Photos, Videos, and Audio

```filter
has:photo
has:video
has:audio
has:media
media:>3
```

`has:media` is any file, `media:>3` is more than 3 files.

## Links

```filter
link:youtube.com
has:link
```

`link:` also matches subdomains, `link:youtube.com/shorts` checks the path. `has:link` ignores mentions and hashtags.

## Language and Length

```filter
lang:es
length:<300
```

`length` counts chars of the post’s text.

## Category and Source

```filter
category:"news"
via:telegram
```

`category` matches words in the feed’s category name. `via` is `telegram`, `mastodon`, `bluesky`, or `rss`, which includes Atom and JSON Feed.

## Rare

```filter
quote:"sponsored"
preview:"subscribe"
alt:"screenshot"
poll:"vote"
is:poll
is:paid
is:story
is:edited
has:gif
```

`quote` is the quoted post, `preview` the link card, `alt` image descriptions, `poll` poll options.

## Syntax

- Text in quotes matches whole words in any letter case: `"ad"` does not match “bread”. Without a field it searches the title, text, quoted post, link card, image descriptions, poll options, and content warning.
- A star is any part of a word: `"photo*"`, `"*coin*"`.
- Chinese, Japanese, Thai, and other scripts without spaces match inside words.
- Escape a quote, a backslash, or a star by a backslash: `"say \"hi\""`, `"a\\b"`, `"5\*"`.
- `not` binds stronger than `and`, `and` stronger than `or`.
- A query can take several lines. `#` starts a comment until the end of the line.

An invalid filter, or one with a term from a newer app, is skipped and turns off all delete filters after it. It may be an exception to them, and deleted posts can’t be returned.
